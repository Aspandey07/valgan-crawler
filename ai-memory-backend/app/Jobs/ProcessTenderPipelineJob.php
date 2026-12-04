<?php

namespace App\Jobs;

use App\Models\Tender;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Log;

class ProcessTenderPipelineJob implements ShouldQueue
{
    use Queueable;

    public $timeout = 3600;
    public $tries = 3;

    protected $tender;

    public function __construct(Tender $tender)
    {
        $this->tender = $tender;
    }

    public function handle(): void
    {
        Log::info("Starting Full Document Understanding Pipeline for Tender: {$this->tender->id}");

        $this->tender->update(['pipeline_status' => 'processing']);

        $tender = $this->tender;

        if (strtolower((string)env('PIPELINE_ARCHITECTURE')) === 'rag') {
            Log::info("Executing High-Performance RAG Architecture for Tender: {$tender->id}");
            Bus::chain([
                new OptimizedRagPipelineJob($tender),
            ])->catch(function (\Throwable $e) use ($tender) {
                Log::error("RAG Pipeline failed for Tender {$tender->id}: " . $e->getMessage());
                $tender->update([
                    'pipeline_status' => 'failed',
                    'processing_status' => 'failed'
                ]);
            })->dispatch();
        } else {
            Log::info("Executing Legacy Slow Page-by-Page Chain for Tender: {$tender->id}");
            Bus::chain([
                new ExtractAndClassifyPagesJob($tender),
                new SemanticChunkingJob($tender),
                new MultiAgentAnalysisJob($tender),
            ])->catch(function (\Throwable $e) use ($tender) {
                Log::error("Pipeline failed for Tender {$tender->id}: " . $e->getMessage());
                $tender->update([
                    'pipeline_status' => 'failed',
                    'processing_status' => 'failed'
                ]);
            })->dispatch();
        }
    }
}
