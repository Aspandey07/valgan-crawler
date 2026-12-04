<?php

namespace App\Jobs;

use App\Models\Tender;
use App\Models\SemanticChunk;
use App\Services\EmbeddingService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;

class IndexTenderAnalysisJob implements ShouldQueue
{
    use Queueable;

    public $timeout = 600;
    public $tries = 2;

    protected $tender;

    public function __construct(Tender $tender)
    {
        $this->tender = $tender;
    }

    public function handle(): void
    {
        $tender = $this->tender;
        Log::info("Starting IndexTenderAnalysisJob for Tender: {$tender->id}");

        // Load necessary relationships
        $tender->load(['boqItems.materialPrice']);

        $chunksToCreate = [];

        // 1. Index the Tender Summary / Consultant Report
        // Split by standard headers (H3 or H2 tags) to create neat contextual chunks
        $summary = $tender->tender_summary ?? '';
        if (!empty($summary)) {
            // Find sections like "<h3>..."
            if (preg_match_all('/<h[234][^>]*>(.*?)<\/h[234]>/is', $summary, $matches, PREG_OFFSET_CAPTURE)) {
                $offsets = [];
                foreach ($matches[0] as $match) {
                    $offsets[] = $match[1];
                }
                $offsets[] = strlen($summary);

                for ($i = 0; $i < count($offsets) - 1; $i++) {
                    $start = $offsets[$i];
                    $length = $offsets[$i+1] - $start;
                    $sectionHtml = substr($summary, $start, $length);
                    $sectionText = strip_tags($sectionHtml);
                    $sectionText = preg_replace('/\s+/', ' ', $sectionText);
                    $sectionText = trim($sectionText);

                    if (!empty($sectionText)) {
                        $chunksToCreate[] = [
                            'chunk_type' => 'analysis_summary',
                            'content' => "Tender: {$tender->tender_name} Analysis Section: " . $sectionText,
                        ];
                    }
                }
            } else {
                // Fallback: embed the whole summary
                $cleanSummary = strip_tags($summary);
                $cleanSummary = preg_replace('/\s+/', ' ', $cleanSummary);
                $cleanSummary = trim($cleanSummary);
                if (!empty($cleanSummary)) {
                    $chunksToCreate[] = [
                        'chunk_type' => 'analysis_summary',
                        'content' => "Tender: {$tender->tender_name} Summary: " . $cleanSummary,
                    ];
                }
            }
        }

        // 2. Index BOQ Items & Supplier Recommendations
        // We load the chat controller to fetch supplier recommendations
        $chatController = app(\App\Http\Controllers\Api\V1\ChatController::class);
        $reflection = new \ReflectionMethod(\App\Http\Controllers\Api\V1\ChatController::class, 'enrichTenderData');
        $reflection->setAccessible(true);
        $enriched = $reflection->invoke($chatController, $tender);

        $boqItems = $enriched['boq_items'] ?? [];
        foreach ($boqItems as $item) {
            $name = $item['item_name'] ?? 'Unknown Item';
            $qty = $item['quantity'] ?? '';
            $unit = $item['unit'] ?? '';
            $desc = $item['description'] ?? '';
            $priceRange = $item['unit_price_range'] ?? '';
            $totalRange = $item['total_cost_range'] ?? '';
            $category = $item['item_category'] ?? '';
            $oem = $item['oem_mapping'] ?? '';
            
            $alternatives = '';
            if (!empty($item['alternative_products'])) {
                if (is_array($item['alternative_products'])) {
                    $altItems = array_map(function ($p) {
                        if (is_array($p)) {
                            $name = $p['name'] ?? '';
                            $oem = isset($p['oem']) ? " by {$p['oem']}" : "";
                            $score = isset($p['similarity_score']) ? " ({$p['similarity_score']}% Match)" : "";
                            return trim($name . $oem . $score);
                        }
                        return (string) $p;
                    }, $item['alternative_products']);
                    $alternatives = implode(', ', $altItems);
                } else {
                    $alternatives = $item['alternative_products'];
                }
            }
            
            $intel = $item['material_intelligence'] ?? '';
            
            $supplierStr = '';
            if (!empty($item['supplier_suggestions'])) {
                $suggestions = array_map(function ($s) {
                    if (!empty($s['is_fallback'])) {
                        return $s['supplier_name'];
                    }
                    $loc = $s['city'] ?? ($s['location'] ?? 'India');
                    $priceStr = isset($s['price']) ? " (price: ₹{$s['price']})" : "";
                    $scoreStr = isset($s['score']) ? " (score: {$s['score']}%)" : "";
                    return "{$s['supplier_name']} in {$loc}{$priceStr}{$scoreStr}";
                }, $item['supplier_suggestions']);
                $supplierStr = implode(', ', $suggestions);
            }

            $boqText = "Tender: {$tender->tender_name} | BOQ Item: {$name}";
            if ($desc) $boqText .= " | Description: {$desc}";
            if ($qty || $unit) $boqText .= " | Quantity: {$qty} {$unit}";
            if ($priceRange) $boqText .= " | Estimated Unit Price: {$priceRange}";
            if ($totalRange) $boqText .= " | Estimated Total Price: {$totalRange}";
            if ($category) $boqText .= " | Category: {$category}";
            if ($oem) $boqText .= " | Approved OEMs: {$oem}";
            if ($alternatives) $boqText .= " | Alternative Products/Substitutes: {$alternatives}";
            if ($intel) $boqText .= " | Material Intelligence: {$intel}";
            if ($supplierStr) $boqText .= " | Recommended Suppliers: {$supplierStr}";

            $chunksToCreate[] = [
                'chunk_type' => 'analysis_boq_item',
                'content' => $boqText,
            ];
        }

        // 3. Create the database records and generate embeddings in a batch
        $chunkModels = [];
        foreach ($chunksToCreate as $c) {
            $semanticChunk = SemanticChunk::create([
                'tender_id' => $tender->id,
                'chunk_type' => $c['chunk_type'],
                'content' => $c['content'],
                'ai_summary' => null,
            ]);
            $chunkModels[] = $semanticChunk;
        }

        if (!empty($chunkModels)) {
            $embeddingService = app(EmbeddingService::class);
            $embeddingService->generateBatchSemanticChunkEmbeddings($chunkModels);
            Log::info("Generated embeddings for " . count($chunkModels) . " analysis chunks for Tender {$tender->id}");
        }
    }
}
