<?php

namespace App\Jobs;

use App\Models\Tender;
use App\Models\SemanticChunk;
use App\Services\AIService;
use App\Services\EmbeddingService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;

class SemanticChunkingJob implements ShouldQueue
{
    use Queueable;

    public $timeout = 3600;
    public $tries = 3;

    protected $tender;

    public function __construct(Tender $tender)
    {
        $this->tender = $tender;
    }

    public function handle(AIService $aiService, EmbeddingService $embeddingService): void
    {
        Log::info("Job started: SemanticChunkingJob for Tender {$this->tender->id}");
        
        event(new \App\Events\TenderProcessingUpdated(
            $this->tender->id, 
            'chunking', 
            "Structuring document content for deep analysis...",
            ['stage' => 'chunking']
        ));

        $pages = $this->tender->tenderPages()->get();

        foreach ($pages as $page) {
            try {
                if ($page->page_type === 'empty') continue;

                $chunks = $aiService->extractSemanticChunks($page->text_content);
                $chunkModels = [];

                foreach ($chunks as $chunkData) {
                    $content = $chunkData['content'] ?? '';
                    if (is_array($content)) {
                        $content = json_encode($content);
                    }

                    $semanticChunk = SemanticChunk::create([
                        'tender_id' => $this->tender->id,
                        'tender_page_id' => $page->id,
                        'chunk_type' => $chunkData['chunk_type'] ?? 'general',
                        'content' => $content,
                    ]);
                    $chunkModels[] = $semanticChunk;
                }

                if (!empty($chunkModels)) {
                    $embeddingService->generateBatchSemanticChunkEmbeddings($chunkModels);
                }
            } catch (\Exception $e) {
                Log::error("Failed to process semantic chunks for Page {$page->id}: " . $e->getMessage());
            }
        }

        Log::info("Job completed: SemanticChunkingJob for Tender {$this->tender->id}");
    }
}
