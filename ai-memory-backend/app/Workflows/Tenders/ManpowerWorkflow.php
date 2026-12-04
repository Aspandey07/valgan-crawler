<?php

namespace App\Workflows\Tenders;

use App\Models\Tender;
use App\Services\AIService;
use App\Services\DocumentPipelineService;

class ManpowerWorkflow extends AbstractTenderWorkflow
{
    public function summarizeChunkForEmbedding(AIService $aiService, string $text): string
    {
        $focus = "Focus on security personnel, housekeeping staff, skilled/unskilled labor, shift deployments, minimum wage rates, and PF/ESI compliance.";
        return $aiService->summarizeChunkForEmbedding($text, $focus);
    }

    public function runRagPipeline(DocumentPipelineService $pipelineService, Tender $tender): void
    {
        $embeddingService = app(\App\Services\EmbeddingService::class);

        $queries = [
            'boq' => 'wages schedule, manpower rate, guard category, skilled labor, semi-skilled, unskilled, supervisor rate, wage burden calculation',
            'risk' => 'labor laws compliance, minimum wages act, PF, ESI contributions, wage revision, indemnity bond for labor accidents',
            'summary' => 'deployment location, number of shifts, contract duration, service charge percentage, security deposit',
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
Focus heavily on the following manpower and staffing elements:
- Staff categories, Required manpower count, and Shift requirements.
- PF/ESI obligations, Labour compliance laws, and Deployment risks.
- Wage estimates, Operational complexity, and Estimated staffing cost.

Include these analyses in the "tender_summary" returned. In addition to the standard overview, add the following sections in clear Markdown:
- ###  Staff Categories & Required Manpower
  (Write 2-3 sentences detailing the staff categories, shift deployment requirements, and total manpower strength required.)
- ###  PF/ESI & Labour Compliance Obligations
  (Write 2-3 sentences detailing PF/ESI contributions, statutory labour compliance audits, and wage escalation clauses.)
- ###  Wage Estimates & Staffing Costs
  (Write 2-3 sentences detailing shift wages estimates, operational deployment complexity, deployment risks, and overall estimated staffing cost.)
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
        return 'Skilled / Unskilled Manpower';
    }
}
