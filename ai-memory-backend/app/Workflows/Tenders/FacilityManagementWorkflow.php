<?php

namespace App\Workflows\Tenders;

use App\Models\Tender;
use App\Services\AIService;
use App\Services\DocumentPipelineService;

class FacilityManagementWorkflow extends AbstractTenderWorkflow
{
    public function summarizeChunkForEmbedding(AIService $aiService, string $text): string
    {
        $focus = "Focus on housekeeping service, cleaning consumables, cleaning equipment, garden maintenance, and office support staff shifts.";
        return $aiService->summarizeChunkForEmbedding($text, $focus);
    }

    public function runRagPipeline(DocumentPipelineService $pipelineService, Tender $tender): void
    {
        $embeddingService = app(\App\Services\EmbeddingService::class);

        $queries = [
            'boq' => 'housekeeping service, horticulture consumables, cleaning equipment, garden maintenance, office support staff',
            'risk' => 'cleaning standards penalty, staff absenteeism, uniform and safety gear compliance, damage to property',
            'summary' => 'facility area sq ft, contract duration, payment terms, supervisor requirements',
        ];

        $boqVector = $embeddingService->getQueryEmbedding($queries['boq']);
        $riskVector = $embeddingService->getQueryEmbedding($queries['risk']);
        $summaryVector = $embeddingService->getQueryEmbedding($queries['summary']);

        $boqChunks = $embeddingService->findSimilarSemanticChunks($tender->id, $boqVector);
        $riskChunks = $embeddingService->findSimilarSemanticChunks($tender->id, $riskVector);
        $summaryChunks = $embeddingService->findSimilarSemanticChunks($tender->id, $summaryVector);

        $allChunks = collect()
            ->concat($boqChunks)
            ->concat($riskChunks)
            ->concat($summaryChunks)
            ->unique('id')
            ->sortBy('id');

        $ragText = $allChunks->pluck('content')->implode("\n\n");
        $validMaterialsStr = implode(', ', \App\Models\MaterialPrice::pluck('material_name')->toArray());

        $categoryInstructions = <<<GUIDELINES
Focus heavily on:
- Facility upkeep obligations: Detail scope of service for office cleaning, waste management, garden/horticulture maintenance, and pest control.
- Cleaning/horticulture staffing requirements: Extract required headcount of cleaners, supervisors, gardeners, and shift schedules.
- Equipment & Consumables list: Identify machinery to deploy (scrubbers, vacuums) and standard consumables to supply monthly.

Include these analyses in the "tender_summary" returned. In addition to the standard overview, add the following sections in clear Markdown:
- ### Facility Upkeep Obligations
- ### Staffing Requirements
- ### Equipment & Consumables List
GUIDELINES;

        $details = $pipelineService->aiService->extractTenderDetails(
            $ragText,
            $validMaterialsStr,
            $tender->extraction_source ?? 'direct_pdf',
            $categoryInstructions
        );

        $pipelineService->saveStandardExtraction($tender, $details);
    }

    public function getCategoryName(): string
    {
        return 'Facility Management';
    }
}
