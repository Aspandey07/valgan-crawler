<?php

namespace App\Services;

use Google\Auth\Credentials\ServiceAccountCredentials;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use App\Models\Supplier;

class ImageIdentificationService
{
    /**
     * Authenticate and annotate image using Google Cloud Vision API.
     *
     * @param string $absolutePath Absolute path to local image file.
     * @return array Vision detection results.
     */
    public function annotateImage(string $absolutePath): array
    {
        Log::info('Annotating image using Google Cloud Vision API', ['path' => $absolutePath]);

        try {
            // Get credentials JSON
            $credsJson = json_decode(base64_decode(env('GOOGLE_CREDENTIALS_BASE64')), true);
            if (!$credsJson) {
                throw new \Exception("Google base64 credentials are empty or invalid.");
            }

            // Fetch OAuth Token using google/auth ServiceAccountCredentials
            $scopes = 'https://www.googleapis.com/auth/cloud-platform';
            $creds = new ServiceAccountCredentials($scopes, $credsJson);
            $token = $creds->fetchAuthToken();
            $accessToken = $token['access_token'] ?? null;

            if (!$accessToken) {
                throw new \Exception("Failed to retrieve Google OAuth access token.");
            }

            // Read image and encode in base64
            $imageBytes = file_get_contents($absolutePath);
            $base64Image = base64_encode($imageBytes);

            // POST to Google Vision API
            $response = Http::withHeaders([
                'Authorization' => 'Bearer ' . $accessToken,
                'Content-Type' => 'application/json',
            ])->post('https://vision.googleapis.com/v1/images:annotate', [
                'requests' => [
                    [
                        'image' => [
                            'content' => $base64Image
                        ],
                        'features' => [
                            ['type' => 'LABEL_DETECTION', 'maxResults' => 15],
                            ['type' => 'OBJECT_LOCALIZATION', 'maxResults' => 10],
                            ['type' => 'LOGO_DETECTION', 'maxResults' => 5],
                        ]
                    ]
                ]
            ]);

            if (!$response->successful()) {
                Log::error('Google Cloud Vision API call failed', [
                    'status' => $response->status(),
                    'error' => $response->body()
                ]);
                return [];
            }

            $result = $response->json('responses.0');
            Log::info('Google Cloud Vision annotation succeeded.');
            return $result ?: [];

        } catch (\Throwable $e) {
            Log::error('Error annotating image with Google Cloud Vision', ['error' => $e->getMessage()]);
            return [];
        }
    }

    /**
     * Identify material from Vision API annotations, validate domain constraints, and suggest suppliers.
     *
     * @param string $absolutePath Absolute path to local image.
     * @return array Identification results.
     */
    public function identifyMaterial(string $absolutePath): array
    {
        // 1. Get Google Vision Annotations
        $visionData = $this->annotateImage($absolutePath);

        // Extract labels, objects, and logos
        $labels = [];
        if (isset($visionData['labelAnnotations'])) {
            foreach ($visionData['labelAnnotations'] as $ann) {
                $labels[] = $ann['description'];
            }
        }

        $objects = [];
        if (isset($visionData['localizedObjectAnnotations'])) {
            foreach ($visionData['localizedObjectAnnotations'] as $ann) {
                $objects[] = $ann['name'];
            }
        }

        $logos = [];
        if (isset($visionData['logoAnnotations'])) {
            foreach ($visionData['logoAnnotations'] as $ann) {
                $logos[] = $ann['description'];
            }
        }

        Log::info('Vision annotations extracted', [
            'labels' => $labels,
            'objects' => $objects,
            'logos' => $logos
        ]);

        if (empty($labels) && empty($objects)) {
            return [
                'is_valid' => false,
                'invalid_reason' => 'Google Vision could not identify any objects or features in the uploaded image.'
            ];
        }

        // 2. Classify and map using OpenAI GPT-4o-mini
        $systemPrompt = <<<PROMPT
You are an expert material and machinery intelligence system.
Analyze the provided Google Cloud Vision metadata (labels, objects, logos) from an uploaded image.

Your first task is to enforce a strict restriction:
- The image MUST depict either: a Material, Equipment, Component, or Machinery (used in construction, engineering, utilities, or industrial procurement).
- If the image depicts anything else (e.g. humans, animals, landscape scenery, food, clothing, text-only documents, etc.), you must reject it.

Format your output strictly as a JSON object with the following schema:
{
    "is_valid": true or false,
    "invalid_reason": "Provide a brief professional explanation if is_valid is false (e.g. 'The image appears to represent a person, which is not a valid procurement material or machinery.'). Otherwise leave as empty string.",
    "detected_product": "Standardized singular name of the material/machinery (e.g. 'Centrifugal Pump' or 'TMT Steel Rebar'). Leave empty if invalid.",
    "detected_category": "The engineering category (e.g. 'Industrial Pumps' or 'Civil Materials'). Leave empty if invalid.",
    "suggested_oems": ["List of 3-4 top global/local OEMs/brands for this product"],
    "equivalent_materials": ["List of 2-3 equivalent or alternative materials/products"],
    "description": "A concise 1-2 sentence description of the identified item."
}

Do not include any markdown styling, code blocks, or extra conversational text in your response. Return ONLY valid JSON.
PROMPT;

        $inputData = "Vision Labels: " . implode(', ', $labels) . "\n" .
                     "Vision Objects: " . implode(', ', $objects) . "\n" .
                     "Vision Logos: " . implode(', ', $logos);

        Log::info('Calling OpenAI for image classification & synthesis');

        $response = Http::withHeaders([
            'Authorization' => 'Bearer ' . config('services.openai.key'),
            'Content-Type' => 'application/json',
        ])->post('https://api.openai.com/v1/chat/completions', [
            'model' => 'gpt-4o-mini',
            'messages' => [
                ['role' => 'system', 'content' => $systemPrompt],
                ['role' => 'user', 'content' => $inputData],
            ],
            'temperature' => 0.1,
            'response_format' => ['type' => 'json_object']
        ]);

        if (!$response->successful()) {
            Log::error('OpenAI classification call failed for image identification');
            return [
                'is_valid' => false,
                'invalid_reason' => 'AI synthesis service is temporarily unavailable.'
            ];
        }

        $aiJson = json_decode($response->json('choices.0.message.content'), true);
        if (!$aiJson) {
            Log::error('Invalid JSON response from OpenAI for image identification');
            return [
                'is_valid' => false,
                'invalid_reason' => 'Failed to parse AI classification metadata.'
            ];
        }

        Log::info('Image identification synthesis results:', $aiJson);

        // If validation failed, return the response immediately
        if (empty($aiJson['is_valid'])) {
            return [
                'is_valid' => false,
                'invalid_reason' => $aiJson['invalid_reason'] ?: 'The uploaded image does not represent a valid procurement material, equipment, component, or machinery.'
            ];
        }

        // 3. Analyze product using Product Intelligence Platform (PIP)
        try {
            $pip = app(\App\Services\ProductIntelligencePlatform::class);
            $pipResult = $pip->analyzeProduct(
                $aiJson['detected_product'] ?? '',
                $aiJson['detected_category'] ?? '',
                [],
                true
            );

            // Overwrite/enrich OEMs and alternatives from the Product Intelligence Platform
            if (!empty($pipResult['oems'])) {
                $aiJson['suggested_oems'] = array_map(fn($o) => $o['oem_name'], $pipResult['oems']);
            }
            if (!empty($pipResult['alternative_products'])) {
                $aiJson['equivalent_materials'] = array_map(fn($a) => $a['name'], $pipResult['alternative_products']);
            }

            // Map PIP suppliers to our standardized format
            $suppliers = [];
            if (!empty($pipResult['suppliers'])) {
                foreach ($pipResult['suppliers'] as $s) {
                    $priceStr = isset($pipResult['estimated_price']['min_price']) 
                        ? '₹' . number_format($pipResult['estimated_price']['min_price'], 2) 
                        : 'N/A';

                    $suppliers[] = [
                        'supplier_name' => $s['company_name'],
                        'city' => $s['city'] ?? 'India',
                        'price' => $priceStr,
                        'delivery_time_days' => 5,
                        'contact_person' => 'Sales Representative',
                        'contact_phone' => $s['phone'] ?? null,
                        'contact_email' => $s['email'] ?? null,
                        'address' => ($s['city'] ?? '') . ', ' . ($s['state'] ?? ''),
                        'rating' => $s['rating'] ?? '4.5',
                        'years_in_business' => $s['years_in_business'] ?? '5',
                        'is_fallback' => false
                    ];
                }
            }

            if (empty($suppliers)) {
                $suppliers = [[
                    'supplier_name'      => 'No supplier found on Product Intelligence Platform',
                    'price'              => null,
                    'delivery_time_days' => null,
                    'contact_person'     => null,
                    'contact_phone'      => null,
                    'contact_email'      => null,
                    'address'            => null,
                    'city'               => null,
                    'is_fallback'        => true,
                ]];
            }
            
            $aiJson['suppliers'] = $suppliers;

        } catch (\Throwable $e) {
            Log::error("Failed to run ProductIntelligencePlatform in ImageIdentificationService: " . $e->getMessage());
            
            // Fallback empty suppliers
            $aiJson['suppliers'] = [[
                'supplier_name'      => 'Supplier search unavailable',
                'price'              => null,
                'delivery_time_days' => null,
                'contact_person'     => null,
                'contact_phone'      => null,
                'contact_email'      => null,
                'address'            => null,
                'city'               => null,
                'is_fallback'        => true,
            ]];
        }

        return $aiJson;
    }
}
