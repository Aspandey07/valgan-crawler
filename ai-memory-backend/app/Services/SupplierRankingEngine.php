<?php

namespace App\Services;

use Illuminate\Support\Facades\Log;

class SupplierRankingEngine
{
    /**
     * Ranks and maps a list of 3rd party suppliers for a product.
     *
     * @param string $productName
     * @param array $suppliers
     * @param string|null $projectLocation
     * @param array $oems
     * @return array
     */
    public function rankSuppliers(string $productName, array $suppliers, ?string $projectLocation = null, array $oems = []): array
    {
        Log::info("Ranking suppliers on Supplier Ranking Engine", [
            'product' => $productName,
            'suppliers_count' => count($suppliers),
            'project_location' => $projectLocation
        ]);

        $rankedSuppliers = [];

        foreach ($suppliers as $s) {
            $companyName = $s['company_name'] ?? 'Unknown Supplier';
            $city = $s['city'] ?? '';
            $state = $s['state'] ?? '';
            $rating = floatval($s['rating'] ?? 4.0);
            $years = intval($s['years_in_business'] ?? 5);

            // Calculate matching score out of 100
            $score = 65; // Base score

            // 1. Rating contribution (up to 20 points)
            $score += min(20, ($rating - 3.0) * 10);

            // 2. Location proximity (up to 10 points)
            if (!empty($projectLocation) && !empty($city)) {
                if (stripos($projectLocation, $city) !== false || stripos($city, $projectLocation) !== false) {
                    $score += 10;
                }
            }

            // 3. Experience contribution (up to 5 points)
            $score += min(5, $years / 3);

            // Cap score at 100, floor at 50
            $finalScore = min(100, max(50, round($score)));

            // Dynamic OEM mapping
            $matchedOem = null;
            if (!empty($oems)) {
                // Pick one of the OEMs to map to this supplier randomly/sequentially
                $oemNames = array_column($oems, 'oem_name');
                if (!empty($oemNames)) {
                    $matchedOem = $oemNames[array_rand($oemNames)];
                }
            } else {
                // Fallback reasoning if no OEMs array was returned
                if (stripos($productName, 'PLC') !== false) {
                    $matchedOem = 'Siemens';
                } elseif (stripos($productName, 'Cable') !== false) {
                    $matchedOem = 'Havells';
                } elseif (stripos($productName, 'Cement') !== false) {
                    $matchedOem = 'UltraTech';
                }
            }

            $rankedSuppliers[] = [
                'name' => $companyName,
                'score' => $finalScore,
                'location' => $city ?: ($state ?: 'India'),
                'matched_oem' => $matchedOem,
                'sources' => ['IndiaMART'],
                'phone' => $s['phone'] ?? null,
                'website' => $s['website'] ?? null,
                'rating' => $s['rating'] ?? null,
                'years_in_business' => $s['years_in_business'] ?? null
            ];
        }

        // Sort descending by score
        usort($rankedSuppliers, fn($a, $b) => $b['score'] <=> $a['score']);

        return [
            'product' => $productName,
            'suppliers' => $rankedSuppliers
        ];
    }
}
