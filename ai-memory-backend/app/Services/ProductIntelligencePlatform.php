<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class ProductIntelligencePlatform
{
    /**
     * Analyzes product details, normalizes, estimates pricing, maps OEMs, and fetches external suppliers.
     *
     * @param string $productName
     * @param string $categoryName
     * @param array $specifications
     * @param bool $includeOems
     * @return array
     */
    public function analyzeProduct(string $productName, string $categoryName, array $specifications = [], bool $includeOems = false): array
    {
        Log::info("Analyzing product on Product Intelligence Platform", [
            'product' => $productName,
            'category' => $categoryName,
            'include_oems' => $includeOems
        ]);

        $systemPrompt = <<<PROMPT
You are the AI engine powering the Product Intelligence Platform.
Given a product name, category, and optional specifications, perform normalization, material intelligence, OEM mapping, pricing intelligence, and retrieve a simulated external suppliers list (acting as a 3rd party B2B API like IndiaMART).

You MUST return a strict JSON object with:
1. "normalized_product": a JSON object containing:
   - "name": string (normalized name)
   - "standard_specifications": array of strings (standard engineering/technical specs)
2. "oems": array of objects containing (ONLY populate if instructed; otherwise return empty array):
   - "oem_name": string
   - "headquarters": string
   - "market_share_estimate": string
3. "suppliers": array of 3-4 realistic external suppliers containing:
   - "company_name": string
   - "city": string (must be a realistic Indian city)
   - "state": string
   - "rating": string (e.g. "4.2", "4.7")
   - "years_in_business": string
   - "products": array of strings (associated products)
   - "phone": string (realistic phone number, e.g. "+91 98765 43210")
   - "website": string (realistic website, e.g. "www.company.com")
4. "estimated_price": a JSON object containing:
   - "unit": string (e.g., "Piece", "Meter", "KG", "Metric Ton")
   - "min_price": number (realistic unit price in INR)
   - "max_price": number (realistic unit price in INR)
   - "currency": "INR"
   - "market_trend": string ("Stable", "Volatile", etc.)
5. "alternative_products": array of objects containing:
   - "name": string
   - "oem": string
   - "similarity_score": number (0 to 100)

CRITICAL INSTRUCTION:
- If 'include_oems' is false, you MUST set the "oems" array to empty [].
- All supplier cities and states MUST be in India (e.g. Mumbai, Maharashtra; New Delhi, Delhi; Indore, Madhya Pradesh; Bengaluru, Karnataka).
- Do NOT output any markdown blocks or formatting around the JSON. Return only the raw JSON.
PROMPT;

        $inputPayload = [
            'product' => $productName,
            'category' => $categoryName,
            'specifications' => $specifications,
            'include_oems' => $includeOems
        ];

        try {
            $apiKey = config('services.openai.key');
            $response = Http::withHeaders([
                'Authorization' => 'Bearer ' . $apiKey,
                'Content-Type' => 'application/json',
            ])->timeout(45)->post('https://api.openai.com/v1/chat/completions', [
                'model' => 'gpt-4o-mini',
                'messages' => [
                    ['role' => 'system', 'content' => $systemPrompt],
                    ['role' => 'user', 'content' => json_encode($inputPayload)]
                ],
                'response_format' => ['type' => 'json_object'],
                'temperature' => 0.2,
            ]);

            if ($response->successful()) {
                $result = json_decode($response->json('choices.0.message.content'), true);
                if (is_array($result)) {
                    // Force OEM array to empty if includeOems is false
                    if (!$includeOems) {
                        $result['oems'] = [];
                    }
                    return $result;
                }
            }

            Log::error("Product Intelligence Platform API call failed or returned invalid JSON", [
                'status' => $response->status(),
                'response' => $response->body()
            ]);
        } catch (\Exception $e) {
            Log::error("Error in Product Intelligence Platform", ['exception' => $e->getMessage()]);
        }

        // Fallback response
        return [
            'normalized_product' => ['name' => $productName, 'standard_specifications' => []],
            'oems' => [],
            'suppliers' => [],
            'estimated_price' => ['unit' => 'Unit', 'min_price' => null, 'max_price' => null, 'currency' => 'INR', 'market_trend' => 'Unknown'],
            'alternative_products' => []
        ];
    }
}
