<?php

namespace App\Workflows\Tenders;

use App\Models\Tender;
use App\Services\AIService;
use App\Services\DocumentPipelineService;

class EPCInfrastructureWorkflow extends AbstractTenderWorkflow
{
    public function summarizeChunkForEmbedding(AIService $aiService, string $text): string
    {
        $focus = "Focus on design-build engineering, multi-discipline civil/electrical scopes, project schedule, milestones, JV rules, and commercial risk clauses.";
        return $aiService->summarizeChunkForEmbedding($text, $focus);
    }

    public function runRagPipeline(DocumentPipelineService $pipelineService, Tender $tender): void
    {
        $embeddingService = app(\App\Services\EmbeddingService::class);

        $queries = [
            'boq' => 'engineering scope, procurement, civil structure, electrical system, commissioning, project schedule, milestones',
            'risk' => 'design liability, delay damages, milestone delays, project commissioning delay, cost overruns, environment clearance',
            'summary' => 'consortium guidelines, joint venture rules, multi-discipline eligibility, project milestone timeline, contract price type',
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
Focus heavily on the following EPC and infrastructure elements:
- Project phases, Engineering scope, Procurement scope, and Construction scope.
- Resource requirements, Execution complexity, and Capital requirements.
- EPC Risk profile and Subcontract/consortium opportunities.

Include these analyses in the "tender_summary" returned. In addition to the standard overview, add the following sections in clear Markdown:
- ###  Project Phases & Engineering Scope
  (Write 2-3 sentences detailing the engineering/procurement/construction scopes, resource requirements, and project execution phases.)
- ###  Execution Complexity & Capital Requirements
  (Write 2-3 sentences detailing the project execution complexity, capital requirements, and construction scope limits.)
- ###  EPC Risk Profile & Subcontract Opportunities
  (Write 2-3 sentences detailing design liability risks, cost overrun caps, subcontracting/consortium rules, and joint venture requirements.)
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
        return 'EPC / Infrastructure';
    }
}
