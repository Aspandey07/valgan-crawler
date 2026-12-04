<?php

namespace App\Jobs;

use App\Models\Tender;
use App\Services\AIService;
use App\Services\OcrService;
use App\Events\TenderProcessingUpdated;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Smalot\PdfParser\Parser;

class TenderCategoryDetectorJob implements ShouldQueue
{
    use Queueable;

    public $timeout = 180;
    public $tries = 3;

    protected $tender;

    public function __construct(Tender $tender)
    {
        $this->tender = $tender;
    }

    public function handle(AIService $aiService, OcrService $ocrService): void
    {
        Log::info("Job started: TenderCategoryDetectorJob for Tender {$this->tender->id}");

        event(new TenderProcessingUpdated(
            $this->tender->id,
            'classifying',
            "Detecting tender category...",
            ['stage' => 'classifying']
        ));

        try {
            // Share text extraction with FastTrackSummaryJob using Cache
            $cacheKey = "tender_first_pages_data_" . $this->tender->id;
            
            $firstPagesData = Cache::remember($cacheKey, 600, function () use ($ocrService) {
                Log::info("TenderCategoryDetectorJob: Extracting first 3 pages for classification.");
                $absolutePath = Storage::path($this->tender->file_path);
                
                $parser = new Parser();
                $pdf = $parser->parseFile($absolutePath);
                $pages = $pdf->getPages();
                
                $totalPages = count($pages);
                
                $text = '';
                $pageCount = min($totalPages, 3);
                
                for ($i = 0; $i < $pageCount; $i++) {
                    $text .= preg_replace('/\s+/', ' ', trim($pages[$i]->getText())) . " \n";
                }

                // If digital extraction failed (less than 50 chars), fallback to OCR for these 3 pages
                if (strlen(trim($text)) < 50) {
                    Log::info("TenderCategoryDetectorJob: First 3 pages unreadable locally. Falling back to Google Document AI OCR.");
                    $ocrResults = $ocrService->extractTextPerPage($this->tender->file_path, 3);
                    $text = '';
                    foreach ($ocrResults as $p) {
                        $text .= $p['text'] . " \n";
                    }
                }

                return [
                    'text' => $text,
                    'total_pages' => $totalPages
                ];
            });

            // Also update total pages if not already set or mismatched
            if ($firstPagesData['total_pages'] > 0 && $this->tender->total_pages == 0) {
                $this->tender->update([
                    'total_pages' => $firstPagesData['total_pages']
                ]);
            }

            $text = $firstPagesData['text'] ?? '';
            $categoryData = null;

            if (strlen(trim($text)) > 50) {
                $categoryData = $aiService->classifyTenderCategory($text, $this->tender->tender_name);
            } else {
                Log::warning("TenderCategoryDetectorJob: Insufficient text extracted. Classification may be less accurate.");
                // Try classifying using just the tender name
                $categoryData = $aiService->classifyTenderCategory("", $this->tender->tender_name);
            }

            if ($categoryData && isset($categoryData['category'])) {
                $this->tender->update([
                    'tender_category' => $categoryData['category'],
                    'confidence_score' => $categoryData['confidence'] ?? 0.0
                ]);
                Log::info("TenderCategoryDetectorJob: Classification completed", [
                    'tender_id' => $this->tender->id,
                    'category' => $categoryData['category'],
                    'confidence' => $categoryData['confidence'] ?? 0.0,
                    'reason' => $categoryData['reason'] ?? ''
                ]);
            } else {
                // Fallback to Miscellaneous
                $this->tender->update([
                    'tender_category' => 'Miscellaneous',
                    'confidence_score' => 0.1
                ]);
                Log::warning("TenderCategoryDetectorJob: AI returned invalid response format or failed. Defaulted to Miscellaneous.");
            }

        } catch (\Throwable $e) {
            Log::error('TenderCategoryDetectorJob failed', ['tender_id' => $this->tender->id, 'error' => $e->getMessage()]);
            // Fallback to Miscellaneous
            $this->tender->update([
                'tender_category' => 'Miscellaneous',
                'confidence_score' => 0.0
            ]);
        }
    }
}
