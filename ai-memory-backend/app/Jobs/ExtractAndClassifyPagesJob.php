<?php

namespace App\Jobs;

use App\Models\Tender;
use App\Models\TenderPage;
use App\Services\OcrService;
use App\Services\AIService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;

class ExtractAndClassifyPagesJob implements ShouldQueue
{
    use Queueable;

    public $timeout = 3600;
    public $tries = 3;

    protected $tender;

    public function __construct(Tender $tender)
    {
        $this->tender = $tender;
    }

    public function handle(OcrService $ocrService, AIService $aiService): void
    {
        Log::info("Job started: ExtractAndClassifyPagesJob for Tender {$this->tender->id}");

        $pages = $ocrService->extractTextPerPage($this->tender->file_path);
        
        // Determine overall extraction source: if any page used OCR, the whole document is flagged
        $hasOcr = collect($pages)->contains('source', 'ocr_google_doc_ai');
        $overallSource = $hasOcr ? 'ocr_google_doc_ai' : 'direct_pdf';

        $this->tender->update([
            'total_pages' => count($pages),
            'processed_pages' => 0,
            'extraction_source' => $overallSource
        ]);

        foreach ($pages as $pageData) {
            try {
                $text = $pageData['text'];
                
                // Call AI classification
                $classification = $aiService->classifyPage($text);

                TenderPage::create([
                    'tender_id' => $this->tender->id,
                    'page_number' => $pageData['page_number'],
                    'page_type' => $classification['type'] ?? 'unknown',
                    'contains_table' => $classification['contains_table'] ?? false,
                    'contains_materials' => $classification['contains_materials'] ?? false,
                    'contains_risk_clause' => $classification['contains_risk_clause'] ?? false,
                    'text_content' => mb_convert_encoding($text, 'UTF-8', 'UTF-8'),
                ]);

                $this->tender->increment('processed_pages');
                
                event(new \App\Events\TenderProcessingUpdated(
                    $this->tender->id, 
                    'extracting', 
                    "Text extraction and OCR in progress: Page {$pageData['page_number']} of " . count($pages),
                    [
                        'stage' => 'extracting',
                        'processed_pages' => $this->tender->processed_pages,
                        'total_pages' => count($pages)
                    ]
                ));
            } catch (\Exception $e) {
                Log::error("Failed to process Page {$pageData['page_number']} for Tender {$this->tender->id}: " . $e->getMessage());
                $this->tender->increment('processed_pages');
            }
        }

        Log::info("Job completed: ExtractAndClassifyPagesJob for Tender {$this->tender->id}");
    }
}
