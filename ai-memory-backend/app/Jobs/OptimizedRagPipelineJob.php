<?php

namespace App\Jobs;

use App\Models\Tender;
use App\Models\TenderPage;
use App\Models\SemanticChunk;
use App\Services\OcrService;
use App\Services\AIService;
use App\Services\EmbeddingService;
use App\Services\DocumentPipelineService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;

class OptimizedRagPipelineJob implements ShouldQueue
{
    use Queueable;

    public $timeout = 3600;
    public $tries = 3;

    protected $tender;

    public function __construct(Tender $tender)
    {
        $this->tender = $tender;
    }

    public function handle(
        OcrService $ocrService,
        AIService $aiService,
        EmbeddingService $embeddingService,
        DocumentPipelineService $pipelineService
    ): void {
        Log::info("Job started: OptimizedRagPipelineJob for Tender {$this->tender->id}");

        // ───────────────────────────────────────────────────────────────────
        // PHASE 1: 5-PAGE CHUNK EXTRACTION & DIGITAL/OCR CLASSIFICATION
        // ───────────────────────────────────────────────────────────────────
        event(new \App\Events\TenderProcessingUpdated(
            $this->tender->id,
            'extracting',
            "Extracting document text in optimized 5-page blocks...",
            ['stage' => 'extracting']
        ));

        $chunks = $ocrService->extractTextIn5PageChunks($this->tender->file_path);

        if (empty($chunks)) {
            throw new \Exception("Extraction failed: No text was extracted from the document.");
        }

        // Sanitize extracted text to prevent UTF-8 database encoding issues
        foreach ($chunks as &$chunk) {
            $chunk['text'] = $this->sanitizeUtf8($chunk['text'] ?? '');
        }
        unset($chunk);

        // Determine total pages and overall source label
        $totalPages = 0;
        $hasOcr = false;
        foreach ($chunks as $chunk) {
            $totalPages = max($totalPages, $chunk['end_page']);
            if ($chunk['source'] === 'ocr_google_doc_ai') {
                $hasOcr = true;
            }
        }

        $overallSource = $hasOcr ? 'ocr_google_doc_ai' : 'direct_pdf';

        $this->tender->update([
            'total_pages'       => $totalPages,
            'processed_pages'   => $totalPages,
            'extraction_source' => $overallSource,
        ]);

        event(new \App\Events\TenderProcessingUpdated(
            $this->tender->id,
            'extracting',
            "Text extraction complete. Processing pages...",
            [
                'stage' => 'extracting',
                'total_pages' => $totalPages
            ]
        ));

        // Insert placeholder/chunk pages in tender_pages to support existing UI views
        // This is done very fast in a single loop
        foreach ($chunks as $chunk) {
            TenderPage::create([
                'tender_id'            => $this->tender->id,
                'page_number'          => $chunk['start_page'],
                'page_type'            => 'content_block',
                'contains_table'       => true,
                'contains_materials'   => true,
                'contains_risk_clause' => true,
                'text_content'         => $chunk['text'],
            ]);
        }

        // ───────────────────────────────────────────────────────────────────
        // PHASE 2: GENERATE DENSE INDEX KEYWORDS & SAVE CHUNKS
        // ───────────────────────────────────────────────────────────────────
        event(new \App\Events\TenderProcessingUpdated(
            $this->tender->id,
            'chunking',
            "Generating ultra-dense search index keywords for accurate vector lookup...",
            ['stage' => 'chunking']
        ));

        $semanticChunksToInsert = [];
        $chunkModels = [];

        $workflow = \App\Services\TenderWorkflowResolver::resolve($this->tender->tender_category);

        foreach ($chunks as $chunk) {
            try {
                Log::info("Generating dense index summary for chunk {$chunk['start_page']}-{$chunk['end_page']}...");
                
                // Delegate summarization of the 5-page chunk to the category workflow
                $denseSummary = $workflow->summarizeChunkForEmbedding($aiService, $chunk['text']);

                $semanticChunk = SemanticChunk::create([
                    'tender_id'  => $this->tender->id,
                    'chunk_type' => 'five_page_chunk',
                    'content'    => $chunk['text'],
                    'ai_summary' => $denseSummary,
                ]);

                $chunkModels[] = $semanticChunk;
            } catch (\Exception $e) {
                Log::error("Failed to generate semantic summary for chunk {$chunk['start_page']}-{$chunk['end_page']}: " . $e->getMessage());
            }
        }

        // ───────────────────────────────────────────────────────────────────
        // PHASE 3: BATCH VECTOR GENERATION FOR SUMMARIES
        // ───────────────────────────────────────────────────────────────────
        event(new \App\Events\TenderProcessingUpdated(
            $this->tender->id,
            'chunking',
            "Generating high-precision vector embeddings of index summaries...",
            ['stage' => 'chunking']
        ));

        if (!empty($chunkModels)) {
            $embeddingService->generateBatchSemanticChunkEmbeddings($chunkModels);
        }

        // ───────────────────────────────────────────────────────────────────
        // PHASE 4: TARGETED VECTOR RETRIEVAL & DEEP EXTRACTION
        // ───────────────────────────────────────────────────────────────────
        Log::info("Executing category-specific workflow: " . $workflow->getCategoryName() . " for Tender {$this->tender->id}");
        $workflow->runRagPipeline($pipelineService, $this->tender);

        // ───────────────────────────────────────────────────────────────────
        // PHASE 5: UNIVERSAL INTELLIGENCE LAYER
        // ───────────────────────────────────────────────────────────────────
        event(new \App\Events\TenderProcessingUpdated(
            $this->tender->id,
            'analyzing',
            "Executing Universal Intelligence analysis (Eligibility, Compliance, Commercial, and Bid)...",
            ['stage' => 'analyzing']
        ));

        try {
            $universalService = app(\App\Services\UniversalIntelligenceService::class);
            $universalService->runUniversalAnalysis($this->tender);
        } catch (\Exception $e) {
            Log::error("Universal Intelligence analysis failed for Tender {$this->tender->id}: " . $e->getMessage());
        }

        // ───────────────────────────────────────────────────────────────────
        // PHASE 6: COMPLETE
        // ───────────────────────────────────────────────────────────────────
        $this->tender->update([
            'pipeline_status'   => 'completed',
            'processing_status' => 'completed',
        ]);

        // Dispatch background analysis indexing
        dispatch(new \App\Jobs\IndexTenderAnalysisJob($this->tender));

        event(new \App\Events\TenderProcessingUpdated(
            $this->tender->id,
            'completed',
            "Deep extraction and cost estimation complete! Final output ready.",
            ['stage' => 'completed']
        ));

        Log::info("Job completed: OptimizedRagPipelineJob for Tender {$this->tender->id}");
    }

    /**
     * Sanitizes text content to make it strictly valid UTF-8 and strip database-breaking control characters.
     */
    private function sanitizeUtf8($text): string
    {
        if (empty($text)) {
            return '';
        }
        // Force valid UTF-8 sequence
        $text = mb_convert_encoding($text, 'UTF-8', 'UTF-8');
        // Clean out control characters except line feeds and carriage returns
        return preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', '', $text);
    }
}
