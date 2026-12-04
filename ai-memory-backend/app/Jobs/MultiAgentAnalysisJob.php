<?php

namespace App\Jobs;

use App\Models\Tender;
use App\Services\DocumentPipelineService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;

class MultiAgentAnalysisJob implements ShouldQueue
{
    use Queueable;
    
    public $timeout = 3600;
    public $tries = 3;

    protected $tender;

    public function __construct(Tender $tender)
    {
        $this->tender = $tender;
    }

    public function handle(DocumentPipelineService $pipelineService): void
    {
        Log::info("Job started: MultiAgentAnalysisJob for Tender {$this->tender->id}");
        
        event(new \App\Events\TenderProcessingUpdated(
            $this->tender->id, 
            'analyzing', 
            "Running multi-agent analysis: Extracting BOQ & evaluating risks...",
            ['stage' => 'analyzing']
        ));

        // Let the DocumentPipelineService orchestrate the Agents
        $pipelineService->runFullPipeline($this->tender);

        $this->tender->update([
            'pipeline_status' => 'completed',
            'processing_status' => 'completed'
        ]);

        // Dispatch background analysis indexing
        dispatch(new \App\Jobs\IndexTenderAnalysisJob($this->tender));

        event(new \App\Events\TenderProcessingUpdated(
            $this->tender->id, 
            'completed', 
            "Deep extraction and cost estimation complete! Final output ready.",
            ['stage' => 'completed']
        ));

        Log::info("Job completed: MultiAgentAnalysisJob for Tender {$this->tender->id}");
    }
}
