<?php

namespace App\Services;

use App\Models\Rfq;
use App\Models\RfqSupplier;
use Illuminate\Support\Facades\Log;

class QuoteComparisonService
{
    /**
     * Runs the Quote Comparison Engine on an RFQ's responses.
     *
     * @param int $rfqId
     * @return array
     */
    public function compareQuotes(int $rfqId): array
    {
        Log::info("Running Quote Comparison Engine for RFQ {$rfqId}");

        $rfq = Rfq::with(['items'])->findOrFail($rfqId);
        $projectLocation = $rfq->location;

        $rfqSuppliers = RfqSupplier::where('rfq_id', $rfqId)
            ->with(['quote.quoteItems.rfqItem'])
            ->get();

        $quotes = [];
        $minPrice = null;
        $minDays = null;

        foreach ($rfqSuppliers as $supp) {
            $quote = $supp->quote;
            if (!$quote) {
                continue;
            }

            // Calculate total price based on items list
            $totalPrice = 0;
            $itemsBreakdown = [];
            foreach ($quote->quoteItems as $qi) {
                $qty = (float) ($qi->rfqItem->quantity ?? 0);
                $unitPrice = (float) $qi->unit_price;
                $cost = $qty * $unitPrice;
                $totalPrice += $cost;

                $itemsBreakdown[] = [
                    'rfq_item_id' => $qi->rfq_item_id,
                    'product' => $qi->rfqItem->product ?? 'Unknown',
                    'quantity' => $qty,
                    'unit_price' => $unitPrice,
                    'cost' => $cost
                ];
            }

            $deliveryDays = (int) $quote->delivery_days;
            $rating = (float) ($supp->rating ?? 4.0);

            if ($minPrice === null || $totalPrice < $minPrice) {
                $minPrice = $totalPrice;
            }
            if ($minDays === null || $deliveryDays < $minDays) {
                $minDays = $deliveryDays;
            }

            $quotes[] = [
                'rfq_supplier_id' => $supp->id,
                'supplier_name' => $supp->supplier_name,
                'location' => $supp->location ?? 'Unknown',
                'matched_oem' => $supp->matched_oem,
                'rating' => $rating,
                'total_price' => $totalPrice,
                'delivery_days' => $deliveryDays,
                'notes' => $quote->notes,
                'attachments' => $quote->attachments ?? [],
                'items_breakdown' => $itemsBreakdown,
                'responded_at' => $supp->responded_at ? $supp->responded_at->toDateTimeString() : null
            ];
        }

        if (empty($quotes)) {
            return [
                'quotes' => [],
                'lowest_price' => null,
                'fastest_delivery' => null,
                'highest_rated' => null,
                'nearest_supplier' => null,
                'oem_matches' => [],
                'overall_recommendation' => null
            ];
        }

        // 1. Calculate Scores and Recommendations
        $scoredQuotes = [];
        foreach ($quotes as $q) {
            // Price score (50% weight)
            $priceScore = ($totalPrice > 0 && $minPrice > 0) ? ($minPrice / $q['total_price']) * 50 : 0;

            // Speed score (25% weight)
            $speedScore = ($deliveryDays > 0 && $minDays > 0) ? ($minDays / $q['delivery_days']) * 25 : 0;

            // Rating score (15% weight)
            $ratingScore = ($q['rating'] / 5.0) * 15;

            // Proximity score (10% weight)
            $proximityScore = 0;
            if (!empty($projectLocation) && !empty($q['location'])) {
                if (stripos($projectLocation, $q['location']) !== false || stripos($q['location'], $projectLocation) !== false) {
                    $proximityScore = 10;
                } elseif (strlen($q['location']) > 2) {
                    $proximityScore = 5; // general state match fallback
                }
            }

            $compositeScore = round($priceScore + $speedScore + $ratingScore + $proximityScore, 1);
            $q['recommendation_score'] = $compositeScore;
            $scoredQuotes[] = $q;
        }

        // Sort descending by recommendation score
        usort($scoredQuotes, fn($a, $b) => $b['recommendation_score'] <=> $a['recommendation_score']);

        // Find matches
        $lowestPriceQuote = null;
        $fastestDeliveryQuote = null;
        $highestRatedQuote = null;
        $nearestSupplierQuote = null;

        foreach ($scoredQuotes as $sq) {
            if ($lowestPriceQuote === null || $sq['total_price'] < $lowestPriceQuote['total_price']) {
                $lowestPriceQuote = $sq;
            }
            if ($fastestDeliveryQuote === null || $sq['delivery_days'] < $fastestDeliveryQuote['delivery_days']) {
                $fastestDeliveryQuote = $sq;
            }
            if ($highestRatedQuote === null || $sq['rating'] > $highestRatedQuote['rating']) {
                $highestRatedQuote = $sq;
            }
            if ($nearestSupplierQuote === null || $sq['recommendation_score'] > 0) {
                // If supplier is in project location
                if (!empty($projectLocation) && !empty($sq['location']) &&
                    (stripos($projectLocation, $sq['location']) !== false || stripos($sq['location'], $projectLocation) !== false)) {
                    $nearestSupplierQuote = $sq;
                }
            }
        }

        // OEM Matches: suppliers whose matched OEM is not null
        $oemMatches = array_filter($scoredQuotes, fn($sq) => !empty($sq['matched_oem']));

        return [
            'quotes' => $scoredQuotes,
            'lowest_price' => $lowestPriceQuote ? [
                'supplier_name' => $lowestPriceQuote['supplier_name'],
                'total_price' => $lowestPriceQuote['total_price']
            ] : null,
            'fastest_delivery' => $fastestDeliveryQuote ? [
                'supplier_name' => $fastestDeliveryQuote['supplier_name'],
                'delivery_days' => $fastestDeliveryQuote['delivery_days']
            ] : null,
            'highest_rated' => $highestRatedQuote ? [
                'supplier_name' => $highestRatedQuote['supplier_name'],
                'rating' => $highestRatedQuote['rating']
            ] : null,
            'nearest_supplier' => $nearestSupplierQuote ? [
                'supplier_name' => $nearestSupplierQuote['supplier_name'],
                'location' => $nearestSupplierQuote['location']
            ] : null,
            'oem_matches' => array_map(fn($o) => [
                'supplier_name' => $o['supplier_name'],
                'oem' => $o['matched_oem']
            ], array_values($oemMatches)),
            'overall_recommendation' => !empty($scoredQuotes) ? [
                'supplier_name' => $scoredQuotes[0]['supplier_name'],
                'score' => $scoredQuotes[0]['recommendation_score'],
                'reason' => "Recommended based on optimal pricing (₹" . number_format($scoredQuotes[0]['total_price'], 2) . ") and delivery speed (" . $scoredQuotes[0]['delivery_days'] . " days)."
            ] : null
        ];
    }
}
