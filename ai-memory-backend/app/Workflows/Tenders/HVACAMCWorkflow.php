<?php

namespace App\Workflows\Tenders;

use App\Models\Tender;
use App\Services\AIService;
use App\Services\DocumentPipelineService;

class HVACAMCWorkflow extends AbstractTenderWorkflow
{
    public function summarizeChunkForEmbedding(AIService $aiService, string $text): string
    {
        $focus = "Focus on Heating, Ventilation, and Air Conditioning (HVAC) systems, chillers, servicing frequency schedules, replacement parts inclusion, SLAs, and response times.";
        return $aiService->summarizeChunkForEmbedding($text, $focus);
    }

    public function runRagPipeline(DocumentPipelineService $pipelineService, Tender $tender): void
    {
        $embeddingService = app(\App\Services\EmbeddingService::class);

        $queries = [
            'boq' => 'maintenance schedule, servicing frequency, spare parts list, HVAC unit models, chillers, compressor replacement rates',
            'risk' => 'SLA downtime penalties, response time limits, preventive maintenance delay penalties, spare parts availability',
            'summary' => 'AMC duration, payment cycle quarterly, eligibility for HVAC maintenance, technical team requirements',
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
Focus heavily on the following HVAC, AMC, and O&M elements:
- Maintenance scope, SLA obligations, and Equipment list.
- Service complexity, Operational burden, and Spare parts replacement clauses.
- Compliance requirements, Vendor recommendations, and Execution risks.

Include these analyses in the "tender_summary" returned. In addition to the standard overview, add the following sections in clear Markdown:
- ###  Maintenance Scope & Equipment List
  (Write 2-3 sentences detailing the maintenance scope, list of AC/HVAC equipment to service, and spare requirements.)
- ###  SLA Obligations & Service Complexity
  (Write 2-3 sentences detailing the response time windows, service complexity level, operational burden, and performance penalties.)
- ###  Compliance & Vendor Execution Risks
  (Write 2-3 sentences detailing mandatory technician certifications, safety compliance rules, vendor recommendations, and site execution risks.)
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
        return 'HVAC AMC / O&M';
    }
}
