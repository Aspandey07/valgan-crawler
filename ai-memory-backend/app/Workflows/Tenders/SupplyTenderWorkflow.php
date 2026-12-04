<?php

namespace App\Workflows\Tenders;

use App\Models\Tender;
use App\Services\AIService;
use App\Services\DocumentPipelineService;

class SupplyTenderWorkflow extends AbstractTenderWorkflow
{
    public function summarizeChunkForEmbedding(AIService $aiService, string $text): string
    {
        $focus = "Focus on goods/products to supply, OEM specifications, model numbers, quantities, and delivery conditions.";
        return $aiService->summarizeChunkForEmbedding($text, $focus);
    }

    public function runRagPipeline(DocumentPipelineService $pipelineService, Tender $tender): void
    {
        $embeddingService = app(\App\Services\EmbeddingService::class);

        $queries = [
            'boq' => 'items list, product specifications, quantity, unit, part numbers, goods schedule, supply requirements, delivery terms',
            'risk' => 'delivery delays, warranty obligations, shelf life, reject items replacement, transport damage liability, liquidated damages',
            'summary' => 'bid submit date, delivery location, EMD, tender fee, OEM authorization certificate, manufacturer credentials, delivery period',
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
- Product identification & Item extraction: Extract and list all commercial products, model numbers, or catalog codes to supply.
- OEM mapping & Supplier discovery: Highlight requirements for Original Equipment Manufacturer (OEM) authorization, manufacturer eligibility, or local sourcing details.
- Delivery requirement analysis & Procurement risk analysis: Highlight delivery locations, delivery timelines, shipping modes, transit insurance, and rejection of defective goods terms.

Include these analyses in the "tender_summary" returned. In addition to the standard overview, add the following sections in clear Markdown:
- ### OEM Mapping
- ### Delivery Requirement Analysis
- ### Procurement Risk Analysis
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
        return 'Supply Tender / Goods Procurement';
    }
}
