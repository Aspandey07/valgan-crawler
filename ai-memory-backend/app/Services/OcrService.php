<?php

namespace App\Services;

use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Smalot\PdfParser\Parser;

// Document AI
use Google\Cloud\DocumentAI\V1\Client\DocumentProcessorServiceClient;
use Google\Cloud\DocumentAI\V1\ProcessRequest;
use Google\Cloud\DocumentAI\V1\BatchProcessRequest;
use Google\Cloud\DocumentAI\V1\BatchProcessMetadata;
use Google\Cloud\DocumentAI\V1\RawDocument;
use Google\Cloud\DocumentAI\V1\GcsDocument;
use Google\Cloud\DocumentAI\V1\GcsDocuments;
use Google\Cloud\DocumentAI\V1\BatchDocumentsInputConfig;
use Google\Cloud\DocumentAI\V1\DocumentOutputConfig;
use Google\Cloud\DocumentAI\V1\DocumentOutputConfig\GcsOutputConfig;
use Google\Cloud\Storage\StorageClient;

// PDF Chunking
use setasign\Fpdi\Fpdi;

class OcrService
{
    /**
     * Extracts formatted text from a PDF file using Google Document AI.
     *
     * @param string $filePath The path to the PDF file (e.g., in storage).
     * @return array|null The extracted result [text, extraction_source, extraction_warnings], or null on failure.
     */
    public function extractFormattedText($filePath): ?array
    {
        Log::info('Initiating Document AI extraction', ['file_path' => $filePath]);

        if (!Storage::exists($filePath)) {
            Log::error('OCR Service: File does not exist', ['file_path' => $filePath]);
            return null;
        }

        $absolutePath = Storage::path($filePath);
        $fileSize     = filesize($absolutePath);
        $pageCount    = 0;

        // Step 1: Quick local parse to detect page quality and decide extraction_source
        $extractionSource   = 'direct_pdf';
        $extractionWarnings = [];
        try {
            $parser = new Parser();
            $pdf    = $parser->parseFile($absolutePath);
            $pages  = $pdf->getPages();
            $pageCount = count($pages);
            Log::info("Parsed expected PDF pages", ['expected_pages' => $pageCount]);

            foreach ($pages as $page) {
                if (strlen(trim($page->getText())) < 30) {
                    $extractionSource = 'ocr_google_doc_ai';
                    break;
                }
            }
        } catch (\Throwable $e) {
            Log::warning('Could not determine page quality, defaulting to OCR source', ['error' => $e->getMessage()]);
            $pageCount        = 999;
            $extractionSource = 'ocr_google_doc_ai';
        }

        if ($extractionSource === 'ocr_google_doc_ai') {
            $extractionWarnings[] = 'OCR was used for one or more pages — some values may be misread';
        }

        $projectId   = env('GOOGLE_CLOUD_PROJECT_ID');
        $location    = env('GOOGLE_DOCUMENT_AI_LOCATION', 'us');
        $processorId = env('GOOGLE_DOCUMENT_AI_PROCESSOR_ID');
        Log::info("Project ID", ["project_id" => $projectId]);
        Log::info("Location",   ["location"   => $location]);

        $clientOptions = [];
        $base64Creds   = env('GOOGLE_CREDENTIALS_BASE64');
        if ($base64Creds) {
            $clientOptions['credentials'] = json_decode(base64_decode($base64Creds), true);
        }

        // For non-US locations the Document AI API requires a regional endpoint
        if (strtolower($location) !== 'us') {
            $clientOptions['apiEndpoint'] = "{$location}-documentai.googleapis.com";
        }

        $client        = new DocumentProcessorServiceClient($clientOptions);
        $processorName = $client->processorName($projectId, $location, $processorId);
        Log::info("Processor Name", ["processor_name" => $processorName]);

        try {
            // Sync API limit: 15 pages OR 20MB per request.
            // For larger docs we chunk the PDF into 14-page slices and call sync on each.
            // This avoids GCS/batch entirely and is much faster.
            $syncPageLimit = 14;
            $syncSizeLimit = 19 * 1024 * 1024; // 19MB

            if ($pageCount <= $syncPageLimit && $fileSize <= $syncSizeLimit) {
                // Small file: single sync call
                Log::info("Using single Sync call", ['pages' => $pageCount, 'size_mb' => round($fileSize / 1024 / 1024, 2)]);
                $text = $this->processSyncDocument($client, $processorName, $absolutePath, $pageCount);
            } else {
                // Large file: split into chunks and call sync on each chunk
                Log::info("Large file detected — using PDF Chunking strategy (no GCS/batch needed)", [
                    'pages'        => $pageCount,
                    'size_mb'      => round($fileSize / 1024 / 1024, 2),
                    'chunk_size'   => $syncPageLimit,
                    'total_chunks' => ceil($pageCount / $syncPageLimit),
                ]);
                $text = $this->processChunkedDocument($client, $processorName, $absolutePath, $pageCount, $syncPageLimit);
            }

            return [
                'text'                => $text,
                'extraction_source'   => $extractionSource,
                'extraction_warnings' => $extractionWarnings,
            ];
        } catch (\Throwable $e) {
            Log::error('Google Document AI extraction failed', [
                'error_message' => $e->getMessage(),
                'trace'         => $e->getTraceAsString()
            ]);
            return null;
        } finally {
            $client->close();
        }
    }

    /**
     * Process a single small PDF (≤14 pages, ≤19MB) via the sync Document AI API.
     */
    private function processSyncDocument(DocumentProcessorServiceClient $client, string $processorName, string $absolutePath, int $expectedPages): string
    {
        $fileBytes = file_get_contents($absolutePath);

        $rawDocument = new RawDocument();
        $rawDocument->setContent($fileBytes);
        $rawDocument->setMimeType('application/pdf');

        $request = new ProcessRequest();
        $request->setName($processorName);
        $request->setRawDocument($rawDocument);

        $response = $client->processDocument($request);
        $document = $response->getDocument();
        $text     = $document->getText();

        $extractedPages = count($document->getPages());
        Log::info("Sync Extraction Complete", [
            'expected_pages'  => $expectedPages,
            'extracted_pages' => $extractedPages,
            'text_length'     => strlen($text)
        ]);

        return $text;
    }

    /**
     * Split a large PDF into 14-page chunks using FPDI,
     * process each chunk via the sync API, and merge the text.
     * No GCS required — works entirely in local temp storage.
     */
    private function processChunkedDocument(DocumentProcessorServiceClient $client, string $processorName, string $absolutePath, int $totalPages, int $chunkSize = 14): string
    {
        $finalText    = '';
        $totalChunks  = (int) ceil($totalPages / $chunkSize);
        $processStart = time();
        $tempFiles    = [];

        Log::info("Starting PDF Chunk Processing", [
            'total_pages'  => $totalPages,
            'chunk_size'   => $chunkSize,
            'total_chunks' => $totalChunks,
        ]);

        for ($chunkIndex = 0; $chunkIndex < $totalChunks; $chunkIndex++) {
            $startPage    = ($chunkIndex * $chunkSize) + 1;
            $endPage      = min($startPage + $chunkSize - 1, $totalPages);
            $chunkTempPath = sys_get_temp_dir() . '/docai_chunk_' . uniqid() . '.pdf';
            $tempFiles[]  = $chunkTempPath;

            Log::info("Processing chunk", [
                'chunk'       => $chunkIndex + 1,
                'of'          => $totalChunks,
                'pages'       => "{$startPage}–{$endPage}",
                'elapsed'     => gmdate('i\m s\s', time() - $processStart),
            ]);

            try {
                // Extract page range using FPDI
                $fpdi = new Fpdi();
                $fpdi->setSourceFile($absolutePath);

                for ($page = $startPage; $page <= $endPage; $page++) {
                    $tplIdx = $fpdi->importPage($page);
                    $size   = $fpdi->getTemplateSize($tplIdx);
                    $fpdi->addPage($size['orientation'] ?? 'P', [$size['width'], $size['height']]);
                    $fpdi->useTemplate($tplIdx);
                }

                // Write chunk PDF to temp file
                $pdfString = $fpdi->Output('S'); // 'S' returns as string
                file_put_contents($chunkTempPath, $pdfString);
                $chunkBytes = $pdfString;

                // Send chunk to Document AI sync API
                $rawDoc = new RawDocument();
                $rawDoc->setContent($chunkBytes);
                $rawDoc->setMimeType('application/pdf');

                $req = new ProcessRequest();
                $req->setName($processorName);
                $req->setRawDocument($rawDoc);

                $response       = $client->processDocument($req);
                $document       = $response->getDocument();
                $chunkText      = $document->getText();
                $chunkPageCount = count($document->getPages());

                Log::info("Chunk extracted", [
                    'chunk'         => $chunkIndex + 1,
                    'pages_sent'    => $endPage - $startPage + 1,
                    'pages_got'     => $chunkPageCount,
                    'text_length'   => strlen($chunkText),
                    'has_text'      => strlen($chunkText) > 0,
                    'text_preview'  => mb_substr($chunkText, 0, 100),
                ]);

                $finalText .= $chunkText . "\n";

            } catch (\Throwable $e) {
                Log::error("Chunk failed", [
                    'chunk'   => $chunkIndex + 1,
                    'pages'   => "{$startPage}–{$endPage}",
                    'error'   => $e->getMessage(),
                ]);
                // Continue with remaining chunks despite one failing
            } finally {
                // Clean up chunk temp file immediately
                if (file_exists($chunkTempPath)) {
                    @unlink($chunkTempPath);
                }
            }
        }

        $totalElapsed = time() - $processStart;
        Log::info("Chunked Extraction Complete", [
            'total_pages'    => $totalPages,
            'total_chunks'   => $totalChunks,
            'total_elapsed'  => gmdate('i\m s\s', $totalElapsed),
            'text_length'    => strlen($finalText),
            'extraction_ok'  => strlen($finalText) > 0,
        ]);

        return $finalText;
    }

    private function processBatchDocument(DocumentProcessorServiceClient $client, string $processorName, string $absolutePath, int $expectedPages)
    {
        set_time_limit(0); // Allow long execution

        $gcsBucketName = env('GOOGLE_CLOUD_STORAGE_BUCKET');

        $storageOptions = [
            'projectId' => env('GOOGLE_CLOUD_PROJECT_ID')
        ];

        $base64Creds = env('GOOGLE_CREDENTIALS_BASE64');
        if ($base64Creds) {
            $storageOptions['keyFile'] = json_decode(base64_decode($base64Creds), true);
        }

        $storage = new StorageClient($storageOptions);
        $bucket = $storage->bucket($gcsBucketName);

        $baseName = basename($absolutePath);
        $uniqueId = uniqid();
        $gcsInputUri = "gs://$gcsBucketName/uploads/$uniqueId-$baseName";
        $gcsOutputPrefix = "gs://$gcsBucketName/outputs/$uniqueId-$baseName";
        Log::info("bucket name", ['bucket_name' => $gcsBucketName]);
        Log::info("absolutePath", ['absolutePath' => $absolutePath]);
        Log::info("uniqueId", ['uniqueId' => $uniqueId]);
        Log::info("gcsInputUri", ['gcsInputUri' => $gcsInputUri]);
        Log::info("gcsOutputPrefix", ['gcsOutputPrefix' => $gcsOutputPrefix]);
        // 1. Upload to GCS
        Log::info("Uploading PDF to GCS for Batch Process", ['uri' => $gcsInputUri]);
        $bucket->upload(
            fopen($absolutePath, 'r'),
            ['name' => "uploads/$uniqueId-$baseName"]
        );

        // 2. Configure Batch Request
        $gcsDocument = new GcsDocument();
        $gcsDocument->setGcsUri($gcsInputUri);
        $gcsDocument->setMimeType('application/pdf');

        $gcsDocuments = new GcsDocuments();
        $gcsDocuments->setDocuments([$gcsDocument]);

        $inputConfig = new BatchDocumentsInputConfig();
        $inputConfig->setGcsDocuments($gcsDocuments);

        $gcsOutputConfig = new GcsOutputConfig();
        $gcsOutputConfig->setGcsUri($gcsOutputPrefix);

        $outputConfig = new DocumentOutputConfig();
        $outputConfig->setGcsOutputConfig($gcsOutputConfig);

        $request = new BatchProcessRequest();
        $request->setName($processorName);
        $request->setInputDocuments($inputConfig);
        $request->setDocumentOutputConfig($outputConfig);

        // 3. Trigger & Poll
        Log::info("Triggering batchProcess...", [
            'input_uri' => $gcsInputUri,
            'output_prefix' => $gcsOutputPrefix,
            'expected_pages' => $expectedPages,
            'file_size_mb' => round(filesize($absolutePath) / 1024 / 1024, 2),
        ]);
        $operationResponse = $client->batchProcessDocuments($request);

        // Log the operation name/ID — useful to track in Google Cloud Console
        try {
            $opName = $operationResponse->getName();
            Log::info("Batch operation submitted", [
                'operation_name' => $opName,
                'track_url'      => 'https://console.cloud.google.com/ai/document-ai/operations',
            ]);
        } catch (\Throwable $e) {
            Log::info("Could not get operation name", ['error' => $e->getMessage()]);
        }

        // 20 minutes timeout (240 × 5s) — safe for 100-200 page documents
        $maxRetries  = 240;
        $attempts    = 0;
        $pollStarted = time();

        Log::info("Batch poll started — max wait: 20 minutes (240 attempts × 5s)");

        while (!$operationResponse->isDone()) {
            if ($attempts >= $maxRetries) {
                throw new \Exception("Batch process timed out after 20 minutes.");
            }

            $elapsedSec   = time() - $pollStarted;
            $remainingSec = ($maxRetries - $attempts) * 5;

            // Try to extract operation state from metadata
            $opState       = 'UNKNOWN';
            $opStateMsg    = '';
            $opPagesProcessed = 0;
            try {
                $rawMeta = $operationResponse->getMetadata();
                if ($rawMeta) {
                    $batchMeta = new BatchProcessMetadata();
                    $batchMeta->mergeFromString($rawMeta->getValue());
                    $opState    = $batchMeta->getState();
                    $opStateMsg = $batchMeta->getStateMessage();
                    // Count pages processed from individual statuses
                    foreach ($batchMeta->getIndividualProcessStatuses() as $status) {
                        $opPagesProcessed += $status->getHumanReviewStatus() ? 1 : 0;
                    }
                }
            } catch (\Throwable $e) {
                // Metadata not always available in every poll cycle — that's normal
            }

            Log::info("Batch Processing — in progress", [
                'attempt'          => $attempts + 1,
                'of'               => $maxRetries,
                'elapsed'          => gmdate('i\m s\s', $elapsedSec),
                'remaining'        => gmdate('i\m s\s', $remainingSec),
                'pct_time_used'    => round(($attempts / $maxRetries) * 100, 1) . '%',
                'operation_state'  => $opState,
                'state_message'    => $opStateMsg ?: '(none)',
            ]);

            sleep(5);
            $operationResponse->reload();
            $attempts++;
        }

        $totalElapsed = time() - $pollStarted;

        $error = $operationResponse->getError();
        if ($error !== null) {
            Log::info("Batch process error", ['error' => $error->getMessage()]);
            throw new \Exception("Batch process error: " . $error->getMessage());
        }

        Log::info("Batch Processing Complete — operation finished", [
            'total_attempts' => $attempts,
            'total_elapsed_s' => $totalElapsed,
            'total_elapsed' => gmdate('i\m s\s', $totalElapsed),
        ]);
        Log::info("Reading sharded JSON outputs from GCS...");

        // 4. Scan GCS output prefix for JSON shards
        $prefixToScan = "outputs/$uniqueId-$baseName/";
        $objects = $bucket->objects(['prefix' => $prefixToScan]);

        $finalText = '';
        $extractedPagesCount = 0;
        $shards = [];

        foreach ($objects as $object) {
            if (str_ends_with($object->name(), '.json')) {
                $shards[] = $object;
            }
        }

        Log::info("GCS output scan complete", [
            'prefix' => $prefixToScan,
            'shards_found' => count($shards),
        ]);

        if (empty($shards)) {
            Log::warning("No JSON shards found in GCS output. Extraction may have failed silently.", [
                'prefix' => $prefixToScan,
            ]);
        }

        // Sort by shard path to merge text in correct page order
        usort($shards, function ($a, $b) {
            return strcmp($a->name(), $b->name());
        });

        foreach ($shards as $index => $object) {
            $jsonString = $object->downloadAsString();
            $data = json_decode($jsonString, true);

            $shardText = $data['text'] ?? '';
            $shardPageCount = isset($data['pages']) ? count($data['pages']) : 0;
            $shardTextLen = strlen($shardText);

            // Log per-shard extraction health
            Log::info("Shard processed", [
                'shard_index' => $index + 1,
                'shard_name' => $object->name(),
                'pages_in_shard' => $shardPageCount,
                'text_length' => $shardTextLen,
                'has_text' => $shardTextLen > 0,
                'text_preview' => $shardTextLen > 0 ? mb_substr($shardText, 0, 120) : '(empty)',
            ]);

            if ($shardTextLen === 0) {
                Log::warning("Shard returned EMPTY text — possible OCR failure on this page range", [
                    'shard_index' => $index + 1,
                    'shard_name' => $object->name(),
                    'pages' => $shardPageCount,
                ]);
            }

            $finalText .= $shardText;
            $extractedPagesCount += $shardPageCount;
        }

        // Final extraction health summary
        $coveragePct = $expectedPages > 0 ? round(($extractedPagesCount / $expectedPages) * 100, 1) : 0;
        $healthOk = $extractedPagesCount >= $expectedPages && strlen($finalText) > 0;

        Log::info("Async Batch Extraction Complete", [
            'expected_pages' => $expectedPages,
            'extracted_pages' => $extractedPagesCount,
            'coverage' => "{$coveragePct}%",
            'text_length' => strlen($finalText),
            'shards_processed' => count($shards),
            'extraction_ok' => $healthOk,
            'text_preview' => strlen($finalText) > 0 ? mb_substr($finalText, 0, 200) : '(empty — extraction failed)',
        ]);

        if (!$healthOk) {
            Log::error("Extraction health check FAILED", [
                'reason' => strlen($finalText) === 0
                    ? 'Final text is empty — no content extracted from any shard'
                    : "Only {$extractedPagesCount} of {$expectedPages} pages were extracted ({$coveragePct}% coverage)",
            ]);
        }

        // Cleanup GCS temporary files
        Log::info("Cleaning up GCS temporary files...");
        try {
            $bucket->object("uploads/$uniqueId-$baseName")->delete();
            foreach ($objects as $object) {
                $object->delete();
            }
        } catch (\Throwable $e) {
            Log::warning("Failed to clean up GCS", ['error' => $e->getMessage()]);
        }

        return $finalText;
    }

    /**
     * Extracts text from a PDF file using the Smalot PDF Parser.
     *
     * @param string $filePath The path to the PDF file (e.g., in storage).
     * @return array Contains 'text' (string|null) and 'has_unreadable_pages' (bool)
     */
    public function extractTextLocally($filePath)
    {
        // Increase memory limit to avoid fatal memory errors with large PDFs
        ini_set('memory_limit', '512M');
        Log::info('Initiating OCR Service extraction via local Parser', ['file_path' => $filePath]);
        if (!Storage::exists($filePath)) {
            Log::error('OCR Service: File does not exist via Storage facade', ['file_path' => $filePath]);
            return ['text' => null, 'has_unreadable_pages' => true];
        }

        try {
            $parser = new Parser();
            $absolutePath = Storage::path($filePath);
            $pdf = $parser->parseFile($absolutePath);

            $text = '';
            $hasUnreadablePages = false;

            $pages = $pdf->getPages();
            if (count($pages) === 0) {
                $hasUnreadablePages = true;
            }

            foreach ($pages as $page) {
                $pageText = preg_replace('/\s+/', ' ', trim($page->getText()));
                if (strlen($pageText) < 30) {
                    $hasUnreadablePages = true; // Likely a scanned or image-based page
                }
                $text .= $pageText . "\n";
            }

            $cleanText = trim($text);

            Log::info('Local OCR check complete', ['length' => strlen($cleanText), 'has_unreadable_pages' => $hasUnreadablePages]);
            return [
                'text' => $cleanText,
                'has_unreadable_pages' => $hasUnreadablePages
            ];

        } catch (\Throwable $e) {
            Log::error('Local OCR text extraction failed', [
                'error_message' => $e->getMessage(),
            ]);

            return ['text' => null, 'has_unreadable_pages' => true];
        }
    }

    /**
     * Extracts text from a PDF file page by page.
     * Uses Smalot parser first. If a page is unreadable (scanned), uses Document AI via FPDI chunking.
     *
     * @param string $filePath
     * @return array Array of associative arrays: [['page_number' => 1, 'text' => '...', 'source' => 'direct_pdf'], ...]
     */
    public function extractTextPerPage($filePath, $maxPages = null): array
    {
        $originalAbsolutePath = Storage::path($filePath);
        $absolutePath = $this->getStandardizedPdfPath($originalAbsolutePath);
        $pagesText = [];

        try {
            $parser = new Parser();
            $pdf = $parser->parseFile($absolutePath);
            $pages = $pdf->getPages();

            $projectId   = env('GOOGLE_CLOUD_PROJECT_ID');
            $location    = env('GOOGLE_DOCUMENT_AI_LOCATION', 'us');
            $processorId = env('GOOGLE_DOCUMENT_AI_PROCESSOR_ID');

            $clientOptions = [];
            $base64Creds   = env('GOOGLE_CREDENTIALS_BASE64');
            if ($base64Creds) {
                $clientOptions['credentials'] = json_decode(base64_decode($base64Creds), true);
            }
            if (strtolower($location) !== 'us') {
                $clientOptions['apiEndpoint'] = "{$location}-documentai.googleapis.com";
            }

            $client = null;
            $processorName = null;

            $pageNumber = 1;
            foreach ($pages as $page) {
                if ($maxPages && $pageNumber > $maxPages) {
                    break;
                }
                $pageText = preg_replace('/\s+/', ' ', trim($page->getText()));
                $source = 'direct_pdf';

                if (strlen($pageText) < 30) {
                    // Page might be a scanned image, fallback to Document AI for this specific page
                    if (!$client) {
                        $client = new DocumentProcessorServiceClient($clientOptions);
                        $processorName = $client->processorName($projectId, $location, $processorId);
                    }

                    // Extract single page with FPDI
                    $fpdi = new Fpdi();
                    $fpdi->setSourceFile($absolutePath);
                    $tplIdx = $fpdi->importPage($pageNumber);
                    $size   = $fpdi->getTemplateSize($tplIdx);
                    $fpdi->addPage($size['orientation'] ?? 'P', [$size['width'], $size['height']]);
                    $fpdi->useTemplate($tplIdx);

                    $pdfString = $fpdi->Output('S');
                    
                    $rawDoc = new RawDocument();
                    $rawDoc->setContent($pdfString);
                    $rawDoc->setMimeType('application/pdf');

                    $req = new ProcessRequest();
                    $req->setName($processorName);
                    $req->setRawDocument($rawDoc);

                    try {
                        $response = $client->processDocument($req);
                        $pageText = $response->getDocument()->getText();
                        $source = 'ocr_google_doc_ai';
                    } catch (\Throwable $e) {
                        Log::error("Document AI failed for page {$pageNumber}", ['error' => $e->getMessage()]);
                    }
                }

                $pagesText[] = [
                    'page_number' => $pageNumber,
                    'text' => trim((string)$pageText),
                    'source' => $source
                ];

                $pageNumber++;
            }

            if ($client) {
                $client->close();
            }

            return $pagesText;

        } catch (\Throwable $e) {
            Log::error('Local OCR per-page extraction failed', [
                'error_message' => $e->getMessage(),
            ]);

            return [];
        } finally {
            if ($absolutePath !== $originalAbsolutePath) {
                @unlink($absolutePath);
            }
        }
    }

    /**
     * Extracts text from a PDF in highly efficient chunks of 5 pages.
     * Checks page readability locally; if any page is unreadable (scanned),
     * FPDI is used to extract those 5 pages and process them with ONE Document AI call.
     *
     * @param string $filePath
     * @return array Array of chunks: [['chunk_index' => 1, 'start_page' => 1, 'end_page' => 5, 'text' => '...', 'source' => 'direct_pdf|ocr_google_doc_ai'], ...]
     */
    public function extractTextIn5PageChunks(string $filePath): array
    {
        $originalAbsolutePath = Storage::path($filePath);
        $absolutePath = $this->getStandardizedPdfPath($originalAbsolutePath);
        $chunksResult = [];

        try {
            $parser = new Parser();
            $pdf = $parser->parseFile($absolutePath);
            $pages = $pdf->getPages();
            $totalPages = count($pages);

            $projectId   = env('GOOGLE_CLOUD_PROJECT_ID');
            $location    = env('GOOGLE_DOCUMENT_AI_LOCATION', 'us');
            $processorId = env('GOOGLE_DOCUMENT_AI_PROCESSOR_ID');

            $clientOptions = [];
            $base64Creds   = env('GOOGLE_CREDENTIALS_BASE64');
            if ($base64Creds) {
                $clientOptions['credentials'] = json_decode(base64_decode($base64Creds), true);
            }
            if (strtolower($location) !== 'us') {
                $clientOptions['apiEndpoint'] = "{$location}-documentai.googleapis.com";
            }

            $client = null;
            $processorName = null;

            $chunkSize = 5;
            $chunkIndex = 1;

            for ($startPage = 1; $startPage <= $totalPages; $startPage += $chunkSize) {
                $endPage = min($startPage + $chunkSize - 1, $totalPages);
                
                // 1. Analyze page texts locally first to see if any page is scanned/empty
                $isScanned = false;
                $chunkLocalText = '';

                for ($pNum = $startPage; $pNum <= $endPage; $pNum++) {
                    $pageText = preg_replace('/\s+/', ' ', trim($pages[$pNum - 1]->getText()));
                    if (strlen($pageText) < 30) {
                        $isScanned = true;
                    }
                    $chunkLocalText .= $pageText . "\n\n";
                }

                $chunkText = '';
                $source = 'direct_pdf';

                if ($isScanned) {
                    Log::info("scanned page detected in chunk {$startPage}-{$endPage}. Using Document AI for 5-page chunk.");
                    
                    if (!$client) {
                        $client = new DocumentProcessorServiceClient($clientOptions);
                        $processorName = $client->processorName($projectId, $location, $processorId);
                    }

                    // Extract the 5-page range to a temp PDF file
                    $fpdi = new Fpdi();
                    $fpdi->setSourceFile($absolutePath);

                    for ($pNum = $startPage; $pNum <= $endPage; $pNum++) {
                        $tplIdx = $fpdi->importPage($pNum);
                        $size   = $fpdi->getTemplateSize($tplIdx);
                        $fpdi->addPage($size['orientation'] ?? 'P', [$size['width'], $size['height']]);
                        $fpdi->useTemplate($tplIdx);
                    }

                    $pdfString = $fpdi->Output('S');
                    
                    $rawDoc = new RawDocument();
                    $rawDoc->setContent($pdfString);
                    $rawDoc->setMimeType('application/pdf');

                    $req = new ProcessRequest();
                    $req->setName($processorName);
                    $req->setRawDocument($rawDoc);

                    try {
                        $response = $client->processDocument($req);
                        $chunkText = $response->getDocument()->getText();
                        $source = 'ocr_google_doc_ai';
                    } catch (\Throwable $e) {
                        Log::error("Document AI failed for 5-page chunk {$startPage}-{$endPage}", ['error' => $e->getMessage()]);
                        // Fall back to local text even if degraded
                        $chunkText = $chunkLocalText;
                    }
                } else {
                    $chunkText = $chunkLocalText;
                }

                $chunksResult[] = [
                    'chunk_index' => $chunkIndex,
                    'start_page'  => $startPage,
                    'end_page'    => $endPage,
                    'text'        => trim((string)$chunkText),
                    'source'      => $source
                ];

                $chunkIndex++;
            }

            if ($client) {
                $client->close();
            }

            return $chunksResult;

        } catch (\Throwable $e) {
            Log::error('Local OCR 5-page chunk extraction failed', [
                'error_message' => $e->getMessage(),
            ]);
            return [];
        } finally {
            if ($absolutePath !== $originalAbsolutePath) {
                @unlink($absolutePath);
            }
        }
    }

    /**
     * Standardizes a PDF file using Ghostscript if FPDI cannot read it
     * due to unsupported PDF versions or compression techniques.
     *
     * @param string $absolutePath
     * @return string The standardized PDF file path (original if no modification needed or fails).
     */
    private function getStandardizedPdfPath(string $absolutePath): string
    {
        try {
            // Check if FPDI can open it natively
            $fpdi = new Fpdi();
            $fpdi->setSourceFile($absolutePath);
            return $absolutePath;
        } catch (\Throwable $e) {
            Log::info("PDF incompatible with FPDI. Standardizing with Ghostscript...", [
                'file' => basename($absolutePath),
                'reason' => $e->getMessage()
            ]);

            $standardizedPath = sys_get_temp_dir() . '/standardized_' . uniqid() . '.pdf';
            
            // Ghostscript command to rebuild PDF to v1.4 compatible format
            $cmd = sprintf(
                'gs -sDEVICE=pdfwrite -dCompatibilityLevel=1.4 -dNOPAUSE -dQUIET -dBATCH -sOutputFile=%s %s 2>&1',
                escapeshellarg($standardizedPath),
                escapeshellarg($absolutePath)
            );

            $output = [];
            $resultCode = null;
            exec($cmd, $output, $resultCode);

            if ($resultCode === 0 && file_exists($standardizedPath) && filesize($standardizedPath) > 0) {
                Log::info("PDF successfully standardized using Ghostscript", [
                    'original_size' => filesize($absolutePath),
                    'standardized_size' => filesize($standardizedPath)
                ]);
                return $standardizedPath;
            }

            Log::error("Ghostscript standardizing failed or output file empty", [
                'result_code' => $resultCode,
                'output' => implode("\n", $output)
            ]);

            if (file_exists($standardizedPath)) {
                @unlink($standardizedPath);
            }
        }

        return $absolutePath;
    }
}
