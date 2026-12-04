<?php

namespace App\Workflows\Tenders;

use App\Models\Tender;
use App\Services\AIService;
use App\Services\DocumentPipelineService;

abstract class AbstractTenderWorkflow
{
    /**
     * Summarize a text chunk specifically for this workflow's search indexing needs.
     *
     * @param AIService $aiService
     * @param string $text
     * @return string
     */
    abstract public function summarizeChunkForEmbedding(AIService $aiService, string $text): string;

    /**
     * Run the category-specific RAG search and deep extraction pipeline.
     *
     * @param DocumentPipelineService $pipelineService
     * @param Tender $tender
     * @return void
     */
    abstract public function runRagPipeline(DocumentPipelineService $pipelineService, Tender $tender): void;

    /**
     * Get the category name this workflow handles.
     *
     * @return string
     */
    abstract public function getCategoryName(): string;
}
