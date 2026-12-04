<?php

namespace App\Workflows\Tenders;

use App\Models\Tender;
use App\Services\AIService;
use App\Services\DocumentPipelineService;

class ElectricalWorksWorkflow extends AbstractTenderWorkflow
{
    public function summarizeChunkForEmbedding(AIService $aiService, string $text): string
    {
        $focus = "Focus on electrical cabling, transformer rating, panel wiring, switchgear, earthing, installation charges, and licensing requirements.";
        return $aiService->summarizeChunkForEmbedding($text, $focus);
    }

    public function runRagPipeline(DocumentPipelineService $pipelineService, Tender $tender): void
    {
        $embeddingService = app(\App\Services\EmbeddingService::class);

        $queries = [
            'boq' => 'cabling, substation, transformer rating, panel wiring, switchgear, earthing, lighting fixtures, installation charges',
            'risk' => 'safety clearance, electricity board approvals, power shutdown co-ordination, equipment safety, commissioning delay',
            'summary' => 'electrical license class A, contractor eligibility, completion timeline, warranty on equipment',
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
Focus heavily on the following electrical engineering elements:
- Electrical BOQ items, Material list, Equipment list, and Cable requirements.
- OEM requirements (approved manufacturer list) and License requirements (Class A Electrical License).
- Execution risks (power shutdown, testing, utility approvals).
- Supplier discovery strategies and Estimated project cost.

Include these analyses in the "tender_summary" returned. In addition to the standard overview, add the following sections in clear Markdown:
- ###  Electrical BOQ & Cable Requirements
  (Write 2-3 sentences detailing the electrical BOQ items, cable dimensions/ratings, and technical wiring specifications.)
- ###  Equipment, OEM & License Specifications
  (Write 2-3 sentences detailing the list of electrical equipment, transformer ratings, OEM mapping guidelines, and A-Class licensing requirements.)
- ###  Electrical Execution Risks & Sourcing
  (Write 2-3 sentences detailing the execution risks, testing/shutdown protocols, supplier discovery guidelines, and estimated project cost.)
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
        return 'Electrical Works';
    }
}
