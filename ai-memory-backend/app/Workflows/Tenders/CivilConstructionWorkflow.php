<?php

namespace App\Workflows\Tenders;

use App\Models\Tender;
use App\Services\AIService;
use App\Services\DocumentPipelineService;

class CivilConstructionWorkflow extends AbstractTenderWorkflow
{
    public function summarizeChunkForEmbedding(AIService $aiService, string $text): string
    {
        $focus = "Focus heavily on Civil BOQs, building and road construction details, materials like concrete, cement, steel reinforcement, and masonry.";
        return $aiService->summarizeChunkForEmbedding($text, $focus);
    }

    public function runRagPipeline(DocumentPipelineService $pipelineService, Tender $tender): void
    {
        $embeddingService = app(\App\Services\EmbeddingService::class);

        $queries = [
            'boq' => 'Bill of Quantities table, BOQ schedule, civil works, rate, unit, item quantity, concrete, cement, brickwork, excavation, steel reinforcement, plastering, masonry',
            'risk' => 'liquidated damages, performance security, construction delays, penalty clauses, structural safety, site handover, force majeure',
            'summary' => 'tender title, name of work, estimated cost, contract duration, bid submit date, eligibility, contractor classification, registration requirements',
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
Focus heavily on the following civil construction elements:
- BOQ extraction (excavation, concrete, reinforcement steel, masonry, plastering).
- Material, Equipment, and Labour requirements.
- Execution complexity and Construction risks (topography, site access, soil, delay factors).
- Procurement requirements and Supplier discovery strategies.
- Estimated project cost and budget guidelines.

Include these analyses in the "tender_summary" returned. In addition to the standard overview, add the following sections in clear Markdown:
- ###  Civil Execution Complexity & Construction Risks
  (Write 2-3 sentences outlining topography, site access, structural/construction risks, and labor/equipment mobilization challenges.)
- ###  Civil Procurement & Resource Requirements
  (Write 2-3 sentences outlining the main material requirements, equipment requirements, procurement timelines, and contractor class registration rules.)
- ###  Civil Project Costing & Supplier Strategy
  (Write 2-3 sentences outlining the estimated project cost, budget breakdown, and recommended local supplier discovery guidelines.)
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
        return 'Civil Construction';
    }
}
