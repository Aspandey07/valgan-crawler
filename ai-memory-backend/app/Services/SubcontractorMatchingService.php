<?php

namespace App\Services;

use App\Models\Subcontractor;
use App\Models\SubcontractOpportunity;
use Illuminate\Support\Facades\Log;

class SubcontractorMatchingService
{
    /**
     * Match and rank subcontractors for a subcontract opportunity.
     *
     * @param string $workType
     * @param string $location
     * @param float $estimatedValue
     * @return array
     */
    public function matchSubcontractors(string $workType, string $location, float $estimatedValue): array
    {
        Log::info("Matching subcontractors for Category: {$workType}, Location: {$location}, Value: ₹{$estimatedValue}");

        $subcontractors = Subcontractor::where('capacity_status', 'Available')->get();
        $matched = [];

        foreach ($subcontractors as $sub) {
            $categories = array_map('trim', array_map('strtolower', $sub->work_categories ?: []));
            if (!in_array(strtolower(trim($workType)), $categories)) {
                continue;
            }

            // 1. Location Proximity (40 pts)
            $locationScore = 0;
            $serviceAreas = array_map('trim', array_map('strtolower', $sub->service_areas ?: []));
            $targetLoc = strtolower(trim($location));

            if (in_array($targetLoc, $serviceAreas)) {
                $locationScore = 40;
            } else {
                // Check substring match (e.g. Noida in Delhi NCR)
                foreach ($serviceAreas as $area) {
                    if (stripos($area, $targetLoc) !== false || stripos($targetLoc, $area) !== false) {
                        $locationScore = 20;
                        break;
                    }
                }
            }

            // 2. Capacity & Project Size (30 pts) [Commented out as requested]
            $capacityScore = 0;
            /*
            $minVal = $sub->min_project_value ? (float) $sub->min_project_value : 0;
            $maxVal = $sub->max_project_value ? (float) $sub->max_project_value : 9999999999;

            if ($estimatedValue >= $minVal && $estimatedValue <= $maxVal) {
                $capacityScore = 30;
            } else {
                $margin = $estimatedValue * 0.50; // 50% margin
                if ($estimatedValue >= ($minVal - $margin) && $estimatedValue <= ($maxVal + $margin)) {
                    $capacityScore = 15;
                } else {
                    $capacityScore = 5;
                }
            }
            */

            // 3. Professional Experience (20 pts)
            $expYears = (int) $sub->experience_years;
            $experienceScore = min(20, $expYears * 2);

            // 4. Rating (10 pts)
            $ratingVal = (float) ($sub->rating ?? 4.0);
            $ratingScore = ($ratingVal / 5.0) * 10;

            // Total Score
            $totalScore = round($locationScore + $capacityScore + $experienceScore + $ratingScore, 1);

            $matched[] = [
                'subcontractor' => $sub,
                'match_score' => $totalScore,
                'breakdown' => [
                    'location' => $locationScore,
                    'capacity' => $capacityScore,
                    'experience' => $experienceScore,
                    'rating' => $ratingScore
                ]
            ];
        }

        // Sort by match score descending
        usort($matched, fn($a, $b) => $b['match_score'] <=> $a['match_score']);

        return $matched;
    }
}
