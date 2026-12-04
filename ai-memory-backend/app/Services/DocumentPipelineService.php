<?php

namespace App\Services;

use App\Models\Tender;
use App\Models\BoqItem;
use Illuminate\Support\Facades\Log;

class DocumentPipelineService
{
    public $aiService;

    public function __construct(AIService $aiService)
    {
        $this->aiService = $aiService;
    }

    public function runFullPipeline(Tender $tender)
    {
        Log::info("Starting MultiAgent Pipeline for Tender {$tender->id}");

        event(new \App\Events\TenderProcessingUpdated($tender->id, 'analyzing', "Aggregating semantic chunks for analysis...", ['stage' => 'analyzing']));

        // 1. Gather all semantic chunks
        $chunks = $tender->semanticChunks()->pluck('content')->toArray();
        $fullText = implode("\n\n", $chunks);

        // Valid materials for matching
        $validMaterialsArray = \App\Models\MaterialPrice::pluck('material_name')->toArray();
        $validMaterialsStr = implode(', ', $validMaterialsArray);

        event(new \App\Events\TenderProcessingUpdated($tender->id, 'analyzing', "Deep BOQ extraction and risk evaluation in progress...", ['stage' => 'extracting_boq']));

        // 2. Call AIService to run the master prompt
        $details = $this->aiService->extractTenderDetails($fullText, $validMaterialsStr, $tender->extraction_source ?? 'direct_pdf');

        if ($details) {
            event(new \App\Events\TenderProcessingUpdated($tender->id, 'analyzing', "Calculating cost estimations and matching market suppliers...", ['stage' => 'cost_estimation']));

            $tender->update([
                'tender_summary' => $details['tender_summary'] ?? null,
                'risk_flags' => $details['risk_flags'] ?? null,
                'extraction_warnings' => $details['extraction_warnings'] ?? [],
                'financial_requirements' => $details['financial_requirements'] ?? [],
                'is_bidder_to_quote' => $details['is_bidder_to_quote'] ?? false,
                'summary_confidence' => 0.9,
                'risk_confidence' => 0.85,
            ]);

            if (!empty($details['boq_items'])) {
                $boqItemsToInsert = [];
                foreach ($details['boq_items'] as $item) {
                    $itemType = $item['item_type'] ?? 'material';
                    $primaryKeyword = $item['primary_material_keyword'] ?? null;
                    $isInferred = !empty($item['is_inferred']);
                    $itemWarnings = $item['item_warnings'] ?? [];

                    if (strtolower($itemType) === 'material' && strtolower((string) $primaryKeyword) === 'labour') {
                        $primaryKeyword = null;
                    }

                    $secondaryKeywords = $item['secondary_material_keywords'] ?? [];
                    $materialId = null;
                    $benchmarkPrice = null;
                    $isApproximate = true;

                    if ($primaryKeyword) {
                        $materialPrice = \App\Models\MaterialPrice::where('material_name', 'ILIKE', "%{$primaryKeyword}%")->first();
                        if ($materialPrice) {
                            $materialId = $materialPrice->id;
                            $benchmarkPrice = $materialPrice->price;
                            $isApproximate = false;
                        } else {
                            $itemWarnings[] = "Material '{$primaryKeyword}' not found in price database";
                        }
                    }

                    // Flag items that have absolutely no pricing data
                    $hasPricing = $benchmarkPrice !== null
                        || isset($item['estimated_unit_price_min'])
                        || isset($item['estimated_unit_price_max']);

                    if (!$hasPricing) {
                        $itemWarnings[] = 'Price not available – needs manual input';
                    }

                    $boqItemsToInsert[] = [
                        'tender_id' => $tender->id,
                        'item_name' => $item['item_name'] ?? 'Unknown Item',
                        'description' => $item['description'] ?? null,
                        'unit' => $item['unit'] ?? null,
                        'quantity' => isset($item['quantity']) ? (float) $item['quantity'] : null,
                        'location' => $item['location'] ?? null,
                        'item_type' => $itemType,
                        'primary_keyword' => $primaryKeyword,
                        'material_id' => $materialId,
                        'secondary_materials' => json_encode(is_array($secondaryKeywords) ? $secondaryKeywords : []),
                        'benchmark_price' => $benchmarkPrice,
                        'estimated_price_min' => isset($item['estimated_unit_price_min']) ? (float) $item['estimated_unit_price_min'] : null,
                        'estimated_price_max' => isset($item['estimated_unit_price_max']) ? (float) $item['estimated_unit_price_max'] : null,
                        'is_approximate' => $isApproximate,
                        'source_type' => $isInferred ? 'ai_inferred' : 'pipeline',
                        'is_inferred' => $isInferred,
                        'item_warnings' => json_encode($itemWarnings),
                        'confidence_score' => $item['confidence_score'] ?? 0.85,
                        'reason' => $item['reason'] ?? null,
                        'created_by' => $tender->created_by,
                        'updated_by' => $tender->created_by,
                        'created_at' => now(),
                        'updated_at' => now(),
                    ];
                }
                BoqItem::insert($boqItemsToInsert);
                Log::info('BOQ items inserted via Pipeline', ['count' => count($boqItemsToInsert)]);
            }
        }
    }

    /**
     * Executes the highly optimized hybrid RAG pipeline for tender analysis.
     * Retrives contextually relevant 5-page chunks using pgvector and compiles
     * a dense target context for structural details extraction.
     *
     * @param Tender $tender
    /**
     * Executes the highly optimized hybrid RAG pipeline for tender analysis.
     * Retrives contextually relevant 5-page chunks using pgvector and compiles
     * a dense target context for structural details extraction.
     *
     * @param Tender $tender
     * @param \App\Workflows\Tenders\AbstractTenderWorkflow|null $workflow
     */
    public function runRagPipeline(Tender $tender, ?\App\Workflows\Tenders\AbstractTenderWorkflow $workflow = null)
    {
        Log::info("Starting MultiAgent RAG Pipeline for Tender {$tender->id}");

        event(new \App\Events\TenderProcessingUpdated($tender->id, 'analyzing', "Running semantic retrieval on document index...", ['stage' => 'analyzing']));

        $embeddingService = app(\App\Services\EmbeddingService::class);

        // 1. Generate query vectors for our RAG search targets based on workflow
        Log::info("Generating RAG search target vectors...");

        $queries = $workflow ? $workflow->getSearchQueries() : [
            'boq' => 'Bill of Quantities table, BOQ schedule, rate, unit, item quantity, description of material work, estimated cost, item name, items list',
            'risk' => 'penalties, liquidated damages, termination clauses, force majeure, delay penalties, safety violations, performance security disputes',
            'summary' => 'tender title, name of work, eligibility, estimated cost, contract value, EMD (Earnest Money Deposit), performance guarantee, tender fee, security deposit, contract duration, bid submit date',
        ];

        $boqQuery = $queries['boq'];
        $riskQuery = $queries['risk'];
        $summaryQuery = $queries['summary'];

        $boqVector = $embeddingService->getQueryEmbedding($boqQuery);
        $riskVector = $embeddingService->getQueryEmbedding($riskQuery);
        $summaryVector = $embeddingService->getQueryEmbedding($summaryQuery);

        // 2. Retrieve matching chunks from pgvector
        $boqChunks = $embeddingService->findSimilarSemanticChunks($tender->id, $boqVector);
        $riskChunks = $embeddingService->findSimilarSemanticChunks($tender->id, $riskVector);
        $summaryChunks = $embeddingService->findSimilarSemanticChunks($tender->id, $summaryVector);

        // 3. Take unique union of all matched chunks, sorted by page number/ID to preserve document flow
        $allChunks = collect()
            ->concat($boqChunks)
            ->concat($riskChunks)
            ->concat($summaryChunks)
            ->unique('id')
            ->sortBy('id');

        Log::info("RAG retrieved unique chunks for extraction", [
            'total_chunks' => $allChunks->count(),
            'chunk_ids' => $allChunks->pluck('id')->toArray()
        ]);

        $ragText = $allChunks->pluck('content')->implode("\n\n");

        // Valid materials for matching
        $validMaterialsArray = \App\Models\MaterialPrice::pluck('material_name')->toArray();
        $validMaterialsStr = implode(', ', $validMaterialsArray);

        event(new \App\Events\TenderProcessingUpdated($tender->id, 'analyzing', "Deep BOQ extraction and risk evaluation in progress...", ['stage' => 'extracting_boq']));

        $categoryInstructions = $workflow ? $workflow->getCategoryInstructions() : 'Focus on extracting general tender summary, standard risk flags, and direct or inferred Bill of Quantities (BOQ) work/material items.';

        // 4. Call AIService to run the master prompt on the synthesized RAG context
        $details = $this->aiService->extractTenderDetails($ragText, $validMaterialsStr, $tender->extraction_source ?? 'direct_pdf', $categoryInstructions);

        if ($details) {
            event(new \App\Events\TenderProcessingUpdated($tender->id, 'analyzing', "Calculating cost estimations and matching market suppliers...", ['stage' => 'cost_estimation']));

            $tender->update([
                'tender_summary' => $details['tender_summary'] ?? null,
                'risk_flags' => $details['risk_flags'] ?? null,
                'extraction_warnings' => $details['extraction_warnings'] ?? [],
                'financial_requirements' => $details['financial_requirements'] ?? [],
                'is_bidder_to_quote' => $details['is_bidder_to_quote'] ?? false,
                'summary_confidence' => 0.9,
                'risk_confidence' => 0.85,
            ]);

            if (!empty($details['boq_items'])) {
                $boqItemsToInsert = [];
                foreach ($details['boq_items'] as $item) {
                    $itemType = $item['item_type'] ?? 'material';
                    $primaryKeyword = $item['primary_material_keyword'] ?? null;
                    $isInferred = !empty($item['is_inferred']);
                    $itemWarnings = $item['item_warnings'] ?? [];

                    if (strtolower($itemType) === 'material' && strtolower((string) $primaryKeyword) === 'labour') {
                        $primaryKeyword = null;
                    }

                    $secondaryKeywords = $item['secondary_material_keywords'] ?? [];
                    $materialId = null;
                    $benchmarkPrice = null;
                    $isApproximate = true;

                    if ($primaryKeyword) {
                        $materialPrice = \App\Models\MaterialPrice::where('material_name', 'ILIKE', "%{$primaryKeyword}%")->first();
                        if ($materialPrice) {
                            $materialId = $materialPrice->id;
                            $benchmarkPrice = $materialPrice->price;
                            $isApproximate = false;
                        } else {
                            $itemWarnings[] = "Material '{$primaryKeyword}' not found in price database";
                        }
                    }

                    // Flag items that have absolutely no pricing data
                    $hasPricing = $benchmarkPrice !== null
                        || isset($item['estimated_unit_price_min'])
                        || isset($item['estimated_unit_price_max']);

                    if (!$hasPricing) {
                        $itemWarnings[] = 'Price not available – needs manual input';
                    }

                    $boqItemsToInsert[] = [
                        'tender_id' => $tender->id,
                        'item_name' => $item['item_name'] ?? 'Unknown Item',
                        'description' => $item['description'] ?? null,
                        'unit' => $item['unit'] ?? null,
                        'quantity' => isset($item['quantity']) ? (float) $item['quantity'] : null,
                        'location' => $item['location'] ?? null,
                        'item_type' => $itemType,
                        'primary_keyword' => $primaryKeyword,
                        'material_id' => $materialId,
                        'secondary_materials' => json_encode(is_array($secondaryKeywords) ? $secondaryKeywords : []),
                        'benchmark_price' => $benchmarkPrice,
                        'estimated_price_min' => isset($item['estimated_unit_price_min']) ? (float) $item['estimated_unit_price_min'] : null,
                        'estimated_price_max' => isset($item['estimated_unit_price_max']) ? (float) $item['estimated_unit_price_max'] : null,
                        'is_approximate' => $isApproximate,
                        'source_type' => $isInferred ? 'ai_inferred' : 'pipeline',
                        'is_inferred' => $isInferred,
                        'item_warnings' => json_encode($itemWarnings),
                        'confidence_score' => $item['confidence_score'] ?? 0.85,
                        'reason' => $item['reason'] ?? null,
                        'created_by' => $tender->created_by,
                        'updated_by' => $tender->created_by,
                        'created_at' => now(),
                        'updated_at' => now(),
                    ];
                }
                BoqItem::insert($boqItemsToInsert);
                Log::info('BOQ items inserted via RAG Pipeline', ['count' => count($boqItemsToInsert)]);
            }
        }
    }

    /**
     * Helper to save extracted details (tender summary, risks, warnings, and BOQ items) into database.
     *
     * @param Tender $tender
     * @param array|null $details
     */
    public function saveStandardExtraction(Tender $tender, ?array $details): void
    {
        if (empty($details)) {
            return;
        }

        $tender->update([
            'tender_summary'         => $details['tender_summary'] ?? null,
            'risk_flags'             => $details['risk_flags'] ?? null,
            'extraction_warnings'    => $details['extraction_warnings'] ?? [],
            'financial_requirements' => $details['financial_requirements'] ?? [],
            'is_bidder_to_quote'     => $details['is_bidder_to_quote'] ?? false,
            'summary_confidence'     => 0.9,
            'risk_confidence'        => 0.85,
        ]);

        if (!empty($details['boq_items'])) {
            $boqItemsToInsert = [];
            foreach ($details['boq_items'] as $item) {
                $itemType       = $item['item_type'] ?? 'material';
                $primaryKeyword = $item['primary_material_keyword'] ?? null;
                $isInferred     = !empty($item['is_inferred']);
                $itemWarnings   = $item['item_warnings'] ?? [];

                if (strtolower($itemType) === 'material' && strtolower((string)$primaryKeyword) === 'labour') {
                    $primaryKeyword = null;
                }

                $secondaryKeywords = $item['secondary_material_keywords'] ?? [];
                $materialId = null;
                $benchmarkPrice = null;
                $isApproximate = true;

                if ($primaryKeyword) {
                    $materialPrice = \App\Models\MaterialPrice::where('material_name', 'ILIKE', "%{$primaryKeyword}%")->first();
                    if ($materialPrice) {
                        $materialId = $materialPrice->id;
                        $benchmarkPrice = $materialPrice->price;
                        $isApproximate = false;
                    } else {
                        $itemWarnings[] = "Material '{$primaryKeyword}' not found in price database";
                    }
                }

                // Flag items that have absolutely no pricing data
                $hasPricing = $benchmarkPrice !== null
                    || isset($item['estimated_unit_price_min'])
                    || isset($item['estimated_unit_price_max']);

                if (!$hasPricing) {
                    $itemWarnings[] = 'Price not available – needs manual input';
                }

                $boqItemsToInsert[] = [
                    'tender_id'             => $tender->id,
                    'item_name'             => $item['item_name'] ?? 'Unknown Item',
                    'description'           => $item['description'] ?? null,
                    'unit'                  => $item['unit'] ?? null,
                    'quantity'              => isset($item['quantity']) ? (float) $item['quantity'] : null,
                    'location'              => $item['location'] ?? null,
                    'item_type'             => $itemType,
                    'primary_keyword'       => $primaryKeyword,
                    'material_id'           => $materialId,
                    'secondary_materials'   => json_encode(is_array($secondaryKeywords) ? $secondaryKeywords : []),
                    'benchmark_price'       => $benchmarkPrice,
                    'estimated_price_min'   => isset($item['estimated_unit_price_min']) ? (float) $item['estimated_unit_price_min'] : null,
                    'estimated_price_max'   => isset($item['estimated_unit_price_max']) ? (float) $item['estimated_unit_price_max'] : null,
                    'is_approximate'        => $isApproximate,
                    'source_type'           => $isInferred ? 'ai_inferred' : 'pipeline',
                    'is_inferred'           => $isInferred,
                    'item_warnings'         => json_encode($itemWarnings),
                    'confidence_score'      => $item['confidence_score'] ?? 0.85,
                    'reason'                => $item['reason'] ?? null,
                    'item_category'         => $item['item_category'] ?? null,
                    'oem_mapping'           => $item['oem_mapping'] ?? null,
                    'alternative_products'  => json_encode($item['alternative_products'] ?? []),
                    'material_intelligence' => $item['material_intelligence'] ?? null,
                    'created_by'            => $tender->created_by,
                    'updated_by'            => $tender->created_by,
                    'created_at'            => now(),
                    'updated_at'            => now(),
                ];
            }
            BoqItem::insert($boqItemsToInsert);
            Log::info('BOQ items inserted via workflow', ['count' => count($boqItemsToInsert)]);

            // Enrich material items with Product Intelligence & Supplier Ranking Engine
            $validCategories = [
                'Civil Construction',
                'Supply Tender / Goods Procurement',
                'Procurement / Material Supply',
                'EPC / Infrastructure',
                'HVAC AMC / O&M'
            ];

            $tenderCategory = $tender->tender_category ?? '';
            $isValidCategory = false;
            foreach ($validCategories as $vc) {
                if (stripos($tenderCategory, $vc) !== false || stripos($vc, $tenderCategory) !== false) {
                    $isValidCategory = true;
                    break;
                }
            }

            if ($isValidCategory) {
                Log::info("Enriching BOQ items with Product Intelligence for category: {$tenderCategory}");
                $materials = BoqItem::where('tender_id', $tender->id)->whereIn('item_type', ['material', 'equipment'])->get();

                $categoryLower = strtolower($tenderCategory);
                $includeOems = (stripos($categoryLower, 'supply') !== false || stripos($categoryLower, 'goods') !== false || stripos($categoryLower, 'procurement') !== false);

                $platform = app(\App\Services\ProductIntelligencePlatform::class);
                $rankingEngine = app(\App\Services\SupplierRankingEngine::class);

                foreach ($materials as $item) {
                    try {
                        $intel = $platform->analyzeProduct($item->item_name, $item->item_category ?: 'General Material', [], $includeOems);
                        
                        $normalizedProduct = $intel['normalized_product'] ?? [];
                        $oems = $intel['oems'] ?? [];
                        $suppliers = $intel['suppliers'] ?? [];
                        $pricingIntel = $intel['estimated_price'] ?? [];
                        $alternatives = $intel['alternative_products'] ?? [];

                        // Rank suppliers (strictly 3rd party, no local DB search)
                        $ranked = $rankingEngine->rankSuppliers($item->item_name, $suppliers, $tender->project_location, $oems);

                        // Save relationships
                        foreach ($ranked['suppliers'] as $supp) {
                            \App\Models\BoqItemSupplier::create([
                                'boq_item_id' => $item->id,
                                'supplier_name' => $supp['name'],
                                'score' => $supp['score'],
                                'location' => $supp['location'],
                                'matched_oem' => $supp['matched_oem'],
                                'sources' => $supp['sources'],
                                'phone' => $supp['phone'],
                                'website' => $supp['website'],
                                'rating' => $supp['rating'],
                                'years_in_business' => $supp['years_in_business']
                            ]);
                        }

                        // Update BOQ item properties
                        $updateData = [
                            'normalized_product' => $normalizedProduct,
                            'pricing_intelligence' => $pricingIntel,
                        ];

                        if (!empty($oems)) {
                            $updateData['oem_mapping'] = implode(', ', array_column($oems, 'oem_name'));
                        } else {
                            $updateData['oem_mapping'] = null;
                        }

                        if (!empty($alternatives)) {
                            $updateData['alternative_products'] = $alternatives;
                        }

                        if (empty($item->estimated_price_min) && !empty($pricingIntel['min_price'])) {
                            $updateData['estimated_price_min'] = $pricingIntel['min_price'];
                        }

                        if (empty($item->estimated_price_max) && !empty($pricingIntel['max_price'])) {
                            $updateData['estimated_price_max'] = $pricingIntel['max_price'];
                        }

                        $item->update($updateData);

                    } catch (\Exception $e) {
                        Log::error("Failed to enrich BOQ item {$item->id}: " . $e->getMessage());
                    }
                }
            }
        }
    }
}
