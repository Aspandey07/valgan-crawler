<?php

namespace App\Jobs;

use App\Models\Tender;
use App\Services\AIService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Smalot\PdfParser\Parser;

class FastTrackSummaryJob implements ShouldQueue
{
    use Queueable;

    public $timeout = 120;
    public $tries = 3;

    protected $tender;

    public function __construct(Tender $tender)
    {
        $this->tender = $tender;
    }

    public function handle(AIService $aiService, \App\Services\OcrService $ocrService): void
    {
        Log::info("Job started: FastTrackSummaryJob for Tender {$this->tender->id}");

        try {
            $cacheKey = "tender_first_pages_data_" . $this->tender->id;
            
            $firstPagesData = Cache::remember($cacheKey, 600, function () use ($ocrService) {
                Log::info("FastTrackSummaryJob: Cache miss. Extracting first 3 pages.");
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
                    Log::info("FastTrackSummaryJob: First 3 pages unreadable locally. Falling back to Google Document AI OCR for Fast Track.");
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

            // Update total pages if not already set or mismatched
            if ($firstPagesData['total_pages'] > 0 && $this->tender->total_pages == 0) {
                $this->tender->update([
                    'total_pages' => $firstPagesData['total_pages']
                ]);
            }

            $text = $firstPagesData['text'] ?? '';

            if (strlen(trim($text)) > 50) {
                // We got some readable text (either digital or OCR), pass to AI
                $summary = $aiService->generateFastTrackSummary($text);
                
                $this->tender->update([
                    'tender_summary' => $summary,
                    'pipeline_status' => 'processing_boq'
                ]);
                Log::info("FastTrackSummaryJob completed successfully for Tender {$this->tender->id}");
            } else {
                Log::info("FastTrackSummaryJob: First 3 pages unreadable even after OCR. Skipping fast-track.");
                // We still move status so UI knows it's doing BOQ
                $this->tender->update([
                    'pipeline_status' => 'processing_boq'
                ]);
            }
            
        } catch (\Throwable $e) {
            Log::error('FastTrackSummaryJob failed', ['tender_id' => $this->tender->id, 'error' => $e->getMessage()]);
            $this->tender->update([
                'pipeline_status' => 'processing_boq'
            ]);
        }
    }
}
