<?php

namespace App\Workflows\Tenders;

use App\Models\Tender;
use App\Services\AIService;
use App\Services\DocumentPipelineService;

class ProcurementMaterialWorkflow extends AbstractTenderWorkflow
{
    public function summarizeChunkForEmbedding(AIService $aiService, string $text): string
    {
        $focus = "Focus on raw materials, steel plates, piping materials, bulk supply, grades, pricing variation clauses, and RFQ details.";
        return $aiService->summarizeChunkForEmbedding($text, $focus);
    }

    public function runRagPipeline(DocumentPipelineService $pipelineService, Tender $tender): void
    {
        $embeddingService = app(\App\Services\EmbeddingService::class);

        $queries = [
            'boq' => 'raw materials, steel plates, piping materials, bulk supply, electrical equipment, grade specification, quantity, unit rate',
            'risk' => 'price escalation clause, raw material cost variation, delivery schedule, quality inspection, testing standards',
            'summary' => 'material delivery timeline, payment terms, EMD, RFQ details, supplier qualification criteria',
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
Focus heavily on the following procurement and material supply elements:
- Material intelligence, Item categorization, OEM mapping, and Alternative products.
- Supplier discovery, Price intelligence, and RFQ generation guidelines.
- Procurement risks and Delivery/transit risks.

Include these analyses in the "tender_summary" returned. In addition to the standard overview, add the following sections in clear Markdown:
- ###  Material Intelligence & Item Categorization
  (Write 2-3 sentences detailing material grades, bulk quantities, item categories, and OEM manufacturer mapping.)
- ###  Alternative Products & Sourcing Strategies
  (Write 2-3 sentences detailing alternative material substitutions, supplier discovery rules, and RFQ generation guidelines.)
- ###  Price Intelligence & Delivery Risks
  (Write 2-3 sentences detailing price variation clauses, raw material inflation risks, delivery timelines, and transit risks.)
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
        return 'Procurement / Material Supply';
    }
}
