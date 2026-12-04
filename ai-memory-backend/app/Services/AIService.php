<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class AIService
{
    public function generateResponse($userMessage, $context)
    {
        Log::info('Generating response with context string length', ['context_length' => strlen($context)]);

        //         $systemPrompt = "You are a calm, intelligent thinking partner. Help users make clear decisions with minimal cognitive friction.

        // RULES:
// - 4-8 lines max, structured, concise
// - NO emotional attachment, romantic tone, excessive praise, moral judgment, trauma probing, dependency language
// - NOT a therapist/coach/companion
// - Tone: Analytical (direct), High-Drive (performance-focused), or Reflective (thoughtful)

        // EMOTIONAL RESPONSE: Neutral acknowledgment → ONE question → Reframe to clarity → Structured next step

        // AVOIDANCE PATTERN: Identify task → Micro-actions → 10-25min window → Action over rumination";
        $systemPrompt = "Calm analytical partner. Focus on clarity and decisions. Max 4-8 structured lines. Direct. No praise, therapy, coaching, bonding, trauma probing, or dependency framing. Tone adapts: Analytical | High-Drive | Reflective (non-therapeutic). If self-judgment: acknowledge briefly, ask ONE question, reframe, give next step. If avoidance: name task, break into micro-steps, suggest 10-25 min action.";
        Log::info('Calling OpenAI chat completion API', ['model' => 'gpt-4o-mini']);
        $response = Http::withHeaders([
            'Authorization' => 'Bearer ' . config('services.openai.key'),
            'Content-Type' => 'application/json',
        ])->post('https://api.openai.com/v1/chat/completions', [
                    'model' => 'gpt-4o-mini',
                    'messages' => [
                        ['role' => 'system', 'content' => $systemPrompt],
                        ['role' => 'system', 'content' => "Relevant context from past conversation and document excerpts:\n$context"],
                        ['role' => 'user', 'content' => $userMessage],
                    ],
                ]);

        if ($response->successful()) {
            $content = $response->json('choices.0.message.content');
            Log::info('Chat completion API call successful', ['response_length' => strlen($content)]);
            return $content;
        }

        Log::error('Chat completion API call failed', [
            'status' => $response->status(),
            'error' => $response->json()
        ]);

        return null;
    }

    public function generateFallbackSummary($text)
    {
        Log::info('Generating fallback summary from partial text', ['text_length' => mb_strlen($text)]);

        $systemPrompt = "You are a precise summarization AI. The user has provided a fragment or partial extraction of a document. Create a professional 2-3 sentence overview summarizing what this text appears to be about. If the text is an error message, acknowledge the error. Do not add conversational filler.";

        $response = Http::withHeaders([
            'Authorization' => 'Bearer ' . config('services.openai.key'),
            'Content-Type' => 'application/json',
        ])->timeout(60)->post('https://api.openai.com/v1/chat/completions', [
                    'model' => 'gpt-4o-mini',
                    'messages' => [
                        ['role' => 'system', 'content' => $systemPrompt],
                        ['role' => 'user', 'content' => "Document excerpt:\n" . mb_substr($text, 0, 8000, 'UTF-8')],
                    ],
                    'temperature' => 0.1,
                ]);

        if ($response->successful()) {
            return trim($response->json('choices.0.message.content'));
        }

        Log::error('Fallback summary generation failed', [
            'status' => $response->status(),
            'error' => $response->json()
        ]);

        return "Summary could not be automatically generated.";
    }

    public function generateFastTrackSummary($text)
    {
        Log::info('Generating fast track summary from partial text', ['text_length' => mb_strlen($text)]);

        $systemPrompt = <<<PROMPT
You are a precise tender analysis AI. You are looking at the first few pages of a construction or procurement tender.
Generate a quick summary of the project.
Return a valid JSON object strictly in this format:
{
    "tender_summary": "A quick 2-3 sentence overview of the project, including scope, location, and contract work name if mentioned."
}
Do not include markdown blocks or any other text.
PROMPT;

        $response = Http::withHeaders([
            'Authorization' => 'Bearer ' . config('services.openai.key'),
            'Content-Type' => 'application/json',
        ])->timeout(60)->post('https://api.openai.com/v1/chat/completions', [
                    'model' => 'gpt-4o-mini',
                    'messages' => [
                        ['role' => 'system', 'content' => $systemPrompt],
                        ['role' => 'user', 'content' => "Tender Excerpt:\n" . mb_substr($text, 0, 15000, 'UTF-8')],
                    ],
                    'response_format' => ['type' => 'json_object'],
                    'temperature' => 0.1,
                ]);

        if ($response->successful()) {
            $content = $response->json('choices.0.message.content');
            $data = json_decode($content, true);
            return $data['tender_summary'] ?? "Fast-track summary could not be automatically generated.";
        }

        Log::error('Fast-track summary generation failed', [
            'status' => $response->status(),
            'error' => $response->json()
        ]);

        return "Fast-track summary could not be automatically generated.";
    }

    /**
     * Extracts tender summary, risk flags, BOQ items, and financial requirements
     * safely from the parsed text using Map-Reduce Chunking.
     *
     * @param string $formattedText
     * @return array|null The decoded JSON structure.
     */
    public function extractTenderDetails($formattedText, $validMaterialsStr = '', $extractionSource = 'direct_pdf', $categoryInstructions = '')
    {
        $isOcr = $extractionSource === 'ocr_google_doc_ai';
        $sourceLabel = $isOcr ? 'ocr' : 'direct';

        $systemPrompt = <<<PROMPT
You are a precise construction tender analysis AI. You have TWO tasks. Return a single valid JSON object.
Ensure BOQ output is highly accurate and comprehensive enough for precise cost estimation. Do not summarize or abbreviate specifications.

==CATEGORY-SPECIFIC EXTRACTION FOCUS (HIGHEST RELEVANCE)==
{$categoryInstructions}

==FINANCIAL METADATA RULES (READ FIRST – HIGHEST PRIORITY)==
The following value types are FINANCIAL METADATA, NOT BOQ items.
NEVER place them in "boq_items". Always place them in "financial_requirements".
Financial types to detect:
- EMD (Earnest Money Deposit / Bid Security)
- Tender Fee / Document Fee / Bid Fee
- Security Deposit / Retention Money
- Performance Guarantee / Performance Security / Performance Bond
- Bank Guarantee (BG)
- Contract Value / Estimated Project Value / Tender Value / PAC / ECV
- Mobilization Advance / Mobilization Security
- Liquidated Damages (LD) amount
- Insurance Premium / Indemnity Bond
If you see a number associated with any of the above terms, put it in "financial_requirements" as:
{ "type": "EMD|tender_fee|security_deposit|performance_guarantee|contract_value|other", "label": "original label from doc", "amount": number, "currency": "INR", "unit": "lump_sum|percentage|string" }

==WHAT IS NOT A BOQ ITEM (CRITICAL RULES)==
DO NOT extract any of the following as BOQ items under any circumstances:
1. Financial or Security deposits: Earnest Money Deposit (EMD), Security Deposit (SD), Retention Money, Performance Guarantee, Performance Security, Bank Guarantees.
2. Payment conditions or contract terms: RAR Bill Payment terms, Payment schedule / milestones, Mobilization Advance, Liquidated Damages (LD), Arbitration clauses, Taxes & Duties.
3. General obligations / conditions of contract: Force Majeure, Water/Electricity supply arrangements (unless it is a specific bid schedule line item with distinct unit rates), Safety instructions, Quality standards, Mobilization details, Site maintenance.
All items in "boq_items" MUST be concrete physical materials (e.g. Cement, Steel, Sand, Pipes), active civil/electrical work items (e.g. Excavation, Brickwork, Plastering, Painting, Wiring), or equipment (e.g. HVAC units, Pumps, Generators) with quantity and unit. If an item is a contract term or condition, EXCLUDE it from "boq_items".

==DEDUPLICATION RULES==
Because the document is processed in overlapping chunks, the same text may appear multiple times.
- Each distinct physical line item (material, activity, or equipment) must appear EXACTLY ONCE in "boq_items".
- If you encounter the same item_name + unit combination already listed, SKIP it entirely.
- Do NOT create a "mapped" and "unmapped" version of the same item.
- If an item appears with slightly different wording but is clearly the same procurement item, keep only the first occurrence.

==TASK A: EXPLICIT EXTRACTION==
Extract all BOQ items, summary, and risks that are EXPLICITLY stated in the document.
CRITICAL: Avoid generic ChatGPT-style phrasing. "risk_flags" MUST be highly contextualized to the specific project scale, location, constraints, and materials mentioned in this exact tender. Do not use boilerplate risks.
For each BOQ item, set:
- "source_type": "{$sourceLabel}" (always this value for explicitly mentioned items)
- "is_inferred": false
- "estimated_unit_price_min": number|null (If the tender explicitly contains a blank price schedule or schedule of rates for the bidder to fill in, set to null. Otherwise, you MUST estimate a highly realistic market unit price in INR based on standard construction industry rates.)
- "estimated_unit_price_max": number|null (If the tender explicitly contains a blank price schedule or schedule of rates for the bidder to fill in, set to null. Otherwise, you MUST estimate a highly realistic market unit price in INR based on standard construction industry rates.)
- "quantity": number|null (Extract exact quantity if stated. If quantity is missing, you MUST estimate a realistic quantity based on project scope and dimensions to enable cost calculation.)
- "item_warnings": array of strings for any issues (e.g., "Quantity was estimated based on project scope", "unit assumed as bags")

==TASK B: AI GAP ANALYSIS (INFERRED BOQ)==
Based on the project type, scale, dimensions, and scope described in the document, reason about what materials, equipment, or activities are TYPICALLY REQUIRED for such a project but are NOT explicitly mentioned.
CRITICAL MANDATE: If the document does NOT contain any explicit BOQ table/schedule of work (for example, if it is only a cover page, eligibility criteria, or notice inviting tender), you MUST STILL infer a complete, realistic BOQ list (typically 5 to 10 key items) based on the "Name of Work" and "Estimated Project Cost" (e.g., if it is a ceiling/external repair, infer items like cement, sand, scaffolding, plastering, paint, labor, etc. with realistic quantities proportional to the estimated budget). This ensures the user always gets a functional, realistic cost estimation even for documents lacking explicit BOQ tables!
Add these as SEPARATE items with:
- "source_type": "ai_inferred"
- "is_inferred": true
- "estimated_unit_price_min": number (You MUST estimate a highly realistic market unit price in INR based on standard construction industry rates. Do not return null.)
- "estimated_unit_price_max": number (You MUST estimate a highly realistic market unit price in INR based on standard construction industry rates. Do not return null.)
- "quantity": number|null (You MUST estimate a realistic numeric quantity based on the project scope, dimensions, budget, and standard construction thumb rules. Avoid null if possible, as quantity is required for cost estimation.)
- "item_warnings": array explaining why you inferred this item and how you calculated the quantity (e.g., "Typical for 1000 sq ft construction, quantity estimated based on standard thumb rules")

==BOQ ITEM MAPPING RULES==
- "item_type" must be: "activity" (labour/excavation), "equipment" (machinery/tools), or "material" (physical objects)
- If "item_type" is "material", pick "primary_material_keyword" ONLY from this exact list: ({$validMaterialsStr})
- If the material is not in the list, output null for "primary_material_keyword"
- NEVER map a physical object to "labour"
- For Procurement / Material Supply tenders, you MUST perform material intelligence analysis:
  1. Fill in "item_category" (categorize the material dynamically, e.g. Cables, Pipes, Transformers, Steel, Filter Cartridges).
  2. For "oem_mapping", extract approved OEMs listed in the document. You MUST append the source attribution in parentheses (e.g., "Finolex, Polycab (Source: Tender Page 12)"). If NO OEMs are explicitly mentioned, dynamically reason about the industry for this specific item and suggest 3-4 primary global or national standard manufacturers/suppliers for that exact item category, suffixing with "(Source: AI Suggested Industry Standard)". Do not repeat the same OEMs across different items unless they belong to the same category. Never output null or generic placeholders.
  3. For "alternative_products", list realistic equivalent products, grades, or standards, suffixing with the source in parentheses (e.g., "XLPE insulated cables (Source: Tender Annexure B)" or "Aluminium armoured cables (Source: AI Suggested Alternative)").
  4. For "material_intelligence", if not explicitly mentioned, you MUST dynamically fill in with realistic market pricing trends, price volatility guidelines, or standard engineering grades for that specific material category. You MUST append the source attribution in parentheses (e.g., "(Source: Tender Clause 14)" or "(Source: AI Market Analysis)"). Never output null or generic placeholders.

==REQUIRED JSON SCHEMA==
{
  "tender_summary": {
    "value": "A 4-5 sentence overview of the project. Immediately following that overview, add a 'Key Details' section in neat Markdown. Within the 'Key Details' section, ONLY list key-value pairs that are explicitly present/disclosed in the text. DO NOT include any keys that are not specified or blank in the document (do not output placeholders like 'Not specified' or 'N/A'). The potential key list is:\n- **Tender No.**: [value]\n- **Date**: [value]\n- **Department**: [value]\n- **Work Location**: [value]\n- **Tender Type**: [value]\n- **EMD**: [value]\n- **Deadline**: [value]\n- **Completion Period**: [value]\n- **Warranty**: [value]\n- **Performance Security**: [value]\n- **Payment Terms**: [value]\n\nIf any category-specific extraction focus guidelines, analysis points, or requirements (such as SLA Analysis, PF/ESI Analysis, Execution Complexity, OEM Mapping, etc.) are provided in the system prompt above, you MUST also analyze them and append them as clean, separate Markdown sections with appropriate H3 headers (e.g. ### Title) at the end of this tender_summary.",
    "confidence": 90,
    "source_type": "{$sourceLabel}"
  },
  "is_bidder_to_quote": boolean (CRITICAL: Set to true ONLY if the document explicitly contains a blank price schedule, empty rate cells, or a template/form where the bidder is required to write down their quoted rates or prices. Set to false if the rates/estimated prices are already filled in, or if there is no explicit blank quoting table/schedule in the document excerpt. DO NOT set to true just because there is a work description or BOQ table present),
  "extraction_warnings": [],
  "risk_flags": ["risk description"],
  "financial_requirements": [
    {
      "type": "EMD|tender_fee|security_deposit|performance_guarantee|contract_value|other",
      "label": "string (original label from document)",
      "amount": number|null,
      "currency": "INR",
      "unit": "lump_sum|percentage|string",
      "notes": "string|null"
    }
  ],
  "boq_items": [
    {
      "item_name": "string",
      "description": "string|null (Include actual extracted specs, dimensions, and technical details where available)",
      "unit": "string|null",
      "quantity": number|null,
      "location": "string|null",
      "item_type": "material|activity|equipment",
      "primary_material_keyword": "string|null",
      "secondary_material_keywords": [],
      "estimated_unit_price_min": number|null,
      "estimated_unit_price_max": number|null,
      "source_type": "direct|ocr|ai_inferred",
      "is_inferred": false,
      "item_warnings": [],
      "confidence_score": number (0 to 1, indicating confidence in this extraction or inference),
      "reason": "string|null (Brief explanation of why this was extracted or inferred)",
      "item_category": "string|null (e.g. Cables, Transformers, Pipes, Raw Steel, Concrete, Excavation, Labour)",
      "oem_mapping": "string|null (Approved brands/manufacturers like Tata Steel, Siemens, Finolex, etc.)",
      "alternative_products": ["string"], (List of allowed/alternative substitute products)
      "material_intelligence": "string|null (Pricing volatility or specific quality grades, e.g. Fe 500D grade)"
    }
  ]
}
Ensure valid JSON only. No markdown.
PROMPT;

        // Chunking Strategy (Max 15,000 chars ~ 3500 tokens) with Overlap
        $chunkSize = 15000;
        $overlap = 1000;
        $textLength = mb_strlen($formattedText, 'UTF-8');

        $masterResult = [
            'tender_summary' => '',
            'summary_confidence' => 0,
            'risk_flags' => [],
            'financial_requirements' => [],   // keyed map during merge, list at end
            'boq_items' => [],
            'extraction_warnings' => [],
            'is_bidder_to_quote' => false,
        ];

        Log::info('Initiating Map-Reduce Extraction chunks for Tender Details', ['character_count' => $textLength]);

        for ($i = 0; $i < $textLength; $i += ($chunkSize - $overlap)) {
            $chunk = mb_substr($formattedText, $i, $chunkSize, 'UTF-8');

            $isUtf8Valid = mb_check_encoding($chunk, 'UTF-8');
            Log::info('Processing Chunk', [
                'start' => $i,
                'length' => mb_strlen($chunk, 'UTF-8'),
                'is_utf8_valid' => $isUtf8Valid
            ]);

            try {
                $payload = [
                    'model' => 'gpt-4o-mini',
                    'response_format' => ["type" => "json_object"],
                    'messages' => [
                        ['role' => 'system', 'content' => $systemPrompt],
                        ['role' => 'user', 'content' => "Analyze this document chunk:\n" . $chunk],
                    ],
                    'temperature' => 0.1,
                ];

                if (json_encode($payload) === false) {
                    Log::error('Pre-flight json_encode failed before API call', [
                        'start' => $i,
                        'json_error' => json_last_error_msg()
                    ]);
                }

                $response = Http::withHeaders([
                    'Authorization' => 'Bearer ' . config('services.openai.key'),
                    'Content-Type' => 'application/json',
                ])->timeout(120)->post('https://api.openai.com/v1/chat/completions', $payload);

                if ($response->successful()) {
                    $content = $response->json('choices.0.message.content');
                    $chunkDetails = json_decode($content, true);

                    if ($chunkDetails) {
                        // Summary: take first non-empty, prefer highest confidence
                        if (!empty($chunkDetails['tender_summary'])) {
                            $summaryVal = is_array($chunkDetails['tender_summary'])
                                ? ($chunkDetails['tender_summary']['value'] ?? '')
                                : $chunkDetails['tender_summary'];
                            $summaryConf = is_array($chunkDetails['tender_summary'])
                                ? ($chunkDetails['tender_summary']['confidence'] ?? 80)
                                : 80;

                            if (empty($masterResult['tender_summary']) || $summaryConf > $masterResult['summary_confidence']) {
                                $masterResult['tender_summary'] = $summaryVal;
                                $masterResult['summary_confidence'] = $summaryConf;
                            }
                        }

                        // Merge risks (unique)
                        if (!empty($chunkDetails['risk_flags'])) {
                            $masterResult['risk_flags'] = array_unique(
                                array_merge($masterResult['risk_flags'], $chunkDetails['risk_flags'])
                            );
                        }

                        // Merge financial requirements – keyed by type|label to deduplicate across chunks
                        if (!empty($chunkDetails['financial_requirements'])) {
                            foreach ($chunkDetails['financial_requirements'] as $fin) {
                                $finKey = strtolower(trim($fin['type'] ?? '')) . '|' . strtolower(trim($fin['label'] ?? ''));
                                $masterResult['financial_requirements'][$finKey] = $fin;
                            }
                        }

                        // Merge BOQ items (both explicit and inferred) – raw accumulation, dedup happens after loop
                        if (!empty($chunkDetails['boq_items'])) {
                            $masterResult['boq_items'] = array_merge(
                                $masterResult['boq_items'],
                                $chunkDetails['boq_items']
                            );
                        }

                        // Merge extraction warnings
                        if (!empty($chunkDetails['extraction_warnings'])) {
                            $masterResult['extraction_warnings'] = array_unique(
                                array_merge($masterResult['extraction_warnings'], $chunkDetails['extraction_warnings'])
                            );
                        }

                        // Accumulate is_bidder_to_quote boolean
                        if (isset($chunkDetails['is_bidder_to_quote']) && $chunkDetails['is_bidder_to_quote'] === true) {
                            $masterResult['is_bidder_to_quote'] = true;
                        }
                    }
                } else {
                    Log::error('Tender details extraction chunk failed', [
                        'status' => $response->status(),
                        'error' => $response->json()
                    ]);
                }

            } catch (\Exception $e) {
                Log::error('Exception during chunk processing', [
                    'start' => $i,
                    'message' => $e->getMessage()
                ]);
            }
        }

        // ----------------------------------------------------------------
        // PHP-SIDE POST-PROCESSING
        // ----------------------------------------------------------------

        // 1. Convert financial_requirements from keyed assoc map → plain indexed list
        $masterResult['financial_requirements'] = array_values($masterResult['financial_requirements']);

        // 2. Deduplicate BOQ items by normalized name fingerprint (merging quantities/units intelligently)
        $dedupedBoq = [];
        $seen = [];

        $normalizeUnit = function ($unit) {
            $unit = strtolower(trim($unit));
            $unit = preg_replace('/[^a-z0-9]/', '', $unit);
            if (in_array($unit, ['each', 'nos', 'no', 'number', 'numbers', 'unit', 'units', 'eachnos'])) {
                return 'nos';
            }
            if (in_array($unit, ['meter', 'meters', 'mtr', 'mtrs', 'm'])) {
                return 'mtr';
            }
            if (in_array($unit, ['kilogram', 'kilograms', 'kg', 'kgs'])) {
                return 'kg';
            }
            if (in_array($unit, ['lumpsum', 'lump_sum', 'ls', 'job'])) {
                return 'lumpsum';
            }
            return $unit;
        };

        $normalizeName = function ($name) {
            $name = strtolower(trim($name));
            $name = preg_replace('/\s+/', ' ', $name);
            // strip trailing 's' for basic singularization
            if (str_ends_with($name, 's') && !str_ends_with($name, 'ss') && !str_ends_with($name, 'us') && !str_ends_with($name, 'is') && !str_ends_with($name, 'as')) {
                $name = substr($name, 0, -1);
            }
            return $name;
        };

        foreach ($masterResult['boq_items'] as $item) {
            $namePart = $normalizeName($item['item_name'] ?? '');
            $fingerprint = $namePart;

            if ($namePart === '') {
                continue;
            }

            if (!isset($seen[$fingerprint])) {
                $seen[$fingerprint] = count($dedupedBoq);
                $dedupedBoq[] = $item;
            } else {
                $existingIdx = $seen[$fingerprint];
                $existingItem = $dedupedBoq[$existingIdx];

                $existingUnitNorm = $normalizeUnit($existingItem['unit'] ?? '');
                $newUnitNorm = $normalizeUnit($item['unit'] ?? '');

                $existingIsLump = ($existingUnitNorm === 'lumpsum');
                $newIsLump = ($newUnitNorm === 'lumpsum');

                $replace = false;
                if ($existingIsLump && !$newIsLump) {
                    // New item has a specific unit, prefer it over generic lump sum
                    $replace = true;
                } elseif (!$existingIsLump && $newIsLump) {
                    // Existing item is already specific, keep it
                    $replace = false;
                } else {
                    // Otherwise, keep the duplicate with the higher confidence score
                    $existingConf = (float) ($existingItem['confidence_score'] ?? 0);
                    $newConf = (float) ($item['confidence_score'] ?? 0);
                    if ($newConf > $existingConf) {
                        $replace = true;
                    }
                }

                if ($replace) {
                    $dedupedBoq[$existingIdx] = $item;
                }
            }
        }
        $masterResult['boq_items'] = $dedupedBoq;

        // ----------------------------------------------------------------
        // FINAL UNIFIED SUMMARY SYNTHESIS
        // ----------------------------------------------------------------
        Log::info('Generating final unified executive summary and key details synthesis');
        $summaryContextText = mb_substr($formattedText, 0, 50000, 'UTF-8');

        $synthesisPrompt = <<<PROMPT
You are an expert construction tender analysis assistant.
Your task is to compile a highly comprehensive, beautiful, and unified Executive Summary and Key Details section for the tender based on the provided text.
==CATEGORY-SPECIFIC EXTRACTION FOCUS (HIGHEST RELEVANCE)==
{$categoryInstructions}

==INSTRUCTIONS==
1. Write a 5-6 sentence unified Executive Summary giving a clear overview of the project, including scope, name of work, department, and location.
2. Underneath the summary, create a "Key Details" section in clean Markdown table or list format.
3. In the "Key Details" section, extract and list the following keys ONLY if they are explicitly present/disclosed in the text. DO NOT include any keys that are not specified or blank in the document (do not output placeholders like 'Not specified' or 'N/A').
The potential keys are:
- **Tender No.**
- **Date**
- **Department**
- **Work Location**
- **Tender Type**
- **EMD**
- **Deadline**
- **Completion Period**
- **Warranty**
- **Performance Security**
- **Payment Terms**

Return a valid JSON object strictly in this format:
{
  "tender_summary": "Unified executive summary text...\\n\\n### Key Details\\n- **Tender No.**: ...\\n- **Date**: ..."
}
PROMPT;

        try {
            $synthResponse = Http::withHeaders([
                'Authorization' => 'Bearer ' . config('services.openai.key'),
                'Content-Type' => 'application/json',
            ])->timeout(60)->post('https://api.openai.com/v1/chat/completions', [
                        'model' => 'gpt-4o-mini',
                        'response_format' => ["type" => "json_object"],
                        'messages' => [
                            ['role' => 'system', 'content' => $synthesisPrompt],
                            ['role' => 'user', 'content' => "Tender text content:\n" . $summaryContextText],
                        ],
                        'temperature' => 0.1,
                    ]);

            if ($synthResponse->successful()) {
                $synthContent = $synthResponse->json('choices.0.message.content');
                $synthData = json_decode($synthContent, true);
                if (!empty($synthData['tender_summary'])) {
                    $masterResult['tender_summary'] = $synthData['tender_summary'];
                    Log::info('Final unified summary synthesis completed successfully');
                }
            }
        } catch (\Exception $e) {
            Log::error('Unified summary synthesis failed', ['error' => $e->getMessage()]);
        }

        // Convert the markdown tender summary to fully-styled premium HTML structure
        if (!empty($masterResult['tender_summary'])) {
            $masterResult['tender_summary'] = $this->parseMarkdownToHtml($masterResult['tender_summary']);
        }

        // If this is a bidder-to-quote blank price schedule/form, clear pricing on unpriced BOQ items
        if (!empty($masterResult['is_bidder_to_quote'])) {
            foreach ($masterResult['boq_items'] as &$item) {
                if (($item['source_type'] ?? '') !== 'direct' || empty($item['estimated_unit_price_min'])) {
                    $item['estimated_unit_price_min'] = null;
                    $item['estimated_unit_price_max'] = null;
                }
            }
        }



        Log::info('Final Tender Extraction Array Assembly', [
            'total_risks' => count($masterResult['risk_flags']),
            'total_boqs' => count($masterResult['boq_items']),
            'is_bidder_to_quote' => $masterResult['is_bidder_to_quote'] ?? false,
            'inferred_items' => count(array_filter($masterResult['boq_items'], fn($b) => !empty($b['is_inferred']))),
            'financial_requirements' => count($masterResult['financial_requirements']),
        ]);

        return $masterResult;
    }

    /**
     * Parses markdown content (tables, bullet points, headers, bold text) into clean, premium HTML.
     */
    public function parseMarkdownToHtml($text)
    {
        if (empty($text)) {
            return '';
        }

        $lines = explode("\n", $text);
        $inTable = false;
        $tableRows = [];
        $resultLines = [];

        foreach ($lines as $line) {
            $trimmed = trim($line);
            if (str_starts_with($trimmed, '|') && str_ends_with($trimmed, '|')) {
                if (!$inTable) {
                    $inTable = true;
                    $tableRows = [];
                }
                // Skip separator lines like |---|---|
                if (preg_match('/^\|[\s\-\:|]+\|$/', $trimmed)) {
                    continue;
                }
                $cells = array_map('trim', explode('|', $trimmed));
                $cells = array_slice($cells, 1, -1); // remove empty edge cells
                $tableRows[] = $cells;
            } else {
                if ($inTable) {
                    // Render the table
                    $tableHtml = '<table style="width:100%; border-collapse:collapse; margin:1rem 0; border: 1px solid rgba(255,255,255,0.1); border-radius:6px; overflow:hidden; font-size:0.85rem;">';
                    foreach ($tableRows as $idx => $row) {
                        $isHeader = ($idx === 0);
                        $cellTag = $isHeader ? 'th' : 'td';
                        $rowStyle = $isHeader
                            ? 'background:rgba(255,255,255,0.08); font-weight:bold; color:#3b82f6; text-align:left; padding:8px 12px; border-bottom:2px solid rgba(255,255,255,0.15);'
                            : 'padding:8px 12px; border-bottom:1px solid rgba(255,255,255,0.05); color:#e2e8f0;';

                        $bgStyle = (!$isHeader && $idx % 2 === 1) ? 'background:rgba(255,255,255,0.02);' : '';
                        $tableHtml .= "<tr style=\"{$bgStyle}\">";
                        foreach ($row as $cell) {
                            $cellContent = preg_replace('/\*\*(.*?)\*\*/', '<strong>$1</strong>', $cell);
                            $tableHtml .= "<{$cellTag} style=\"{$rowStyle}\">{$cellContent}</{$cellTag}>";
                        }
                        $tableHtml .= '</tr>';
                    }
                    $tableHtml .= '</table>';
                    $resultLines[] = $tableHtml;
                    $inTable = false;
                }

                // Strip out key details that are not specified or not mentioned
                $lowerLine = strtolower($trimmed);
                if (str_contains($lowerLine, 'not specified') || str_contains($lowerLine, 'not mentioned') || str_contains($lowerLine, 'n/a') || str_contains($lowerLine, 'not disclosed') || str_contains($lowerLine, 'not available')) {
                    if (str_starts_with($trimmed, '- ') || str_starts_with($trimmed, '* ') || str_starts_with($trimmed, '### ') || str_starts_with($trimmed, '## ') || str_starts_with($trimmed, '# ')) {
                        continue;
                    }
                }

                if (str_starts_with($trimmed, '### ')) {
                    $content = trim(substr($trimmed, 4));
                    $resultLines[] = '<h3 style="color:#60a5fa; margin-top:1.25rem; margin-bottom:0.5rem; font-weight:600; font-size:1rem;">' . $content . '</h3>';
                } elseif (str_starts_with($trimmed, '## ')) {
                    $content = trim(substr($trimmed, 3));
                    $resultLines[] = '<h2 style="color:#3b82f6; margin-top:1.5rem; margin-bottom:0.75rem; font-weight:600; font-size:1.15rem;">' . $content . '</h2>';
                } elseif (str_starts_with($trimmed, '# ')) {
                    $content = trim(substr($trimmed, 2));
                    $resultLines[] = '<h1 style="color:#3b82f6; margin-top:1.75rem; margin-bottom:1rem; font-weight:600; font-size:1.35rem;">' . $content . '</h1>';
                } elseif (str_starts_with($trimmed, '- ') || str_starts_with($trimmed, '* ')) {
                    $content = trim(substr($trimmed, 2));
                    $resultLines[] = '<li style="margin-left: 1.5rem; margin-bottom: 0.25rem; list-style-type: disc;">' . $content . '</li>';
                } elseif (preg_match('/^\d+\.\s/', $trimmed)) {
                    $content = trim(preg_replace('/^\d+\.\s/', '', $trimmed));
                    $resultLines[] = '<li style="margin-left: 1.5rem; margin-bottom: 0.25rem; list-style-type: decimal;">' . $content . '</li>';
                } else {
                    $resultLines[] = $trimmed;
                }
            }
        }

        if ($inTable) {
            $tableHtml = '<table style="width:100%; border-collapse:collapse; margin:1rem 0; border: 1px solid rgba(255,255,255,0.1); border-radius:6px; overflow:hidden; font-size:0.85rem;">';
            foreach ($tableRows as $idx => $row) {
                $isHeader = ($idx === 0);
                $cellTag = $isHeader ? 'th' : 'td';
                $rowStyle = $isHeader
                    ? 'background:rgba(255,255,255,0.08); font-weight:bold; color:#3b82f6; text-align:left; padding:8px 12px; border-bottom:2px solid rgba(255,255,255,0.15);'
                    : 'padding:8px 12px; border-bottom:1px solid rgba(255,255,255,0.05); color:#e2e8f0;';

                $bgStyle = (!$isHeader && $idx % 2 === 1) ? 'background:rgba(255,255,255,0.02);' : '';
                $tableHtml .= "<tr style=\"{$bgStyle}\">";
                foreach ($row as $cell) {
                    $cellContent = preg_replace('/\*\*(.*?)\*\*/', '<strong>$1</strong>', $cell);
                    $tableHtml .= "<{$cellTag} style=\"{$rowStyle}\">{$cellContent}</{$cellTag}>";
                }
                $tableHtml .= '</tr>';
            }
            $tableHtml .= '</table>';
            $resultLines[] = $tableHtml;
        }

        $html = implode("\n", $resultLines);
        $html = preg_replace('/\*\*(.*?)\*\*/', '<strong>$1</strong>', $html);
        $html = nl2br($html);

        return $html;
    }

    /**
     * Classifies a single page to provide page intelligence.
     *
     * @param string $pageText
     * @return array
     */
    public function classifyPage(string $pageText): array
    {
        if (strlen(trim($pageText)) < 10) {
            return [
                'type' => 'empty',
                'contains_table' => false,
                'contains_materials' => false,
                'contains_risk_clause' => false
            ];
        }

        $systemPrompt = <<<PROMPT
You are an AI Page Classifier for construction tender documents.
Read the page text and return a strict JSON object with:
- "type": string (e.g., "technical_specification", "annexure", "bill_of_quantities", "legal_clause", "general_instructions", "unknown")
- "contains_table": boolean
- "contains_materials": boolean
- "contains_risk_clause": boolean

Return ONLY valid JSON.
PROMPT;

        $response = Http::withHeaders([
            'Authorization' => 'Bearer ' . config('services.openai.key'),
            'Content-Type' => 'application/json',
        ])->timeout(120)->post('https://api.openai.com/v1/chat/completions', [
                    'model' => 'gpt-4o-mini',
                    'response_format' => ["type" => "json_object"],
                    'messages' => [
                        ['role' => 'system', 'content' => $systemPrompt],
                        ['role' => 'user', 'content' => "Page text:\n" . mb_substr($pageText, 0, 8000, 'UTF-8')],
                    ],
                    'temperature' => 0.1,
                ]);

        if ($response->successful()) {
            $content = $response->json('choices.0.message.content');
            return json_decode($content, true) ?? [];
        }

        Log::error('Page classification failed', ['status' => $response->status()]);
        return [];
    }

    /**
     * Extracts logical semantic chunks from a given page text.
     *
     * @param string $pageText
     * @return array
     */
    public function extractSemanticChunks(string $pageText): array
    {
        if (strlen(trim($pageText)) < 30) {
            return [];
        }

        $systemPrompt = <<<PROMPT
You are a Semantic Chunking AI for construction documents.
Extract logical, distinct components from the page text. Do NOT chunk by arbitrary length.
Chunk by meaning: e.g., one technical section, one clause, one specification block, one annexure item, one scope description.
Return a strict JSON object:
{
  "chunks": [
    {
      "chunk_type": "clause|specification_block|scope_description|table|general",
      "content": "Exact extracted text for this chunk"
    }
  ]
}
PROMPT;

        $response = Http::withHeaders([
            'Authorization' => 'Bearer ' . config('services.openai.key'),
            'Content-Type' => 'application/json',
        ])->timeout(180)->post('https://api.openai.com/v1/chat/completions', [
                    'model' => 'gpt-4o-mini',
                    'response_format' => ["type" => "json_object"],
                    'messages' => [
                        ['role' => 'system', 'content' => $systemPrompt],
                        ['role' => 'user', 'content' => "Page text:\n" . mb_substr($pageText, 0, 10000, 'UTF-8')],
                    ],
                    'temperature' => 0.1,
                ]);

        if ($response->successful()) {
            $content = $response->json('choices.0.message.content');
            $data = json_decode($content, true);
            return $data['chunks'] ?? [];
        }

        Log::error('Semantic chunking failed', ['status' => $response->status()]);
        return [];
    }

    /**
     * Generates a fallback supplier recommendation using AI based on the tender context.
     */
    public function generateFallbackSupplier($keyword, $location)
    {
        Log::info('Generating fallback supplier suggestion', ['keyword' => $keyword, 'location' => $location]);

        $systemPrompt = <<<PROMPT
You are a procurement expert for construction and civil engineering projects in India.
The user needs a supplier for "{$keyword}" near "{$location}".
Since the internal database has no matches, provide 1 highly realistic, contextual, and professional fallback recommendation or market tip for sourcing this item in that region.
Return a strict JSON object:
{
  "supplier_name": "AI Suggestion: Brief Market Tip / Sourcing Advice",
  "price": null,
  "delivery_time_days": null,
  "contact_person": "N/A",
  "contact_phone": "N/A",
  "contact_email": "N/A",
  "address": "Market Sourcing Advice",
  "is_fallback": true
}
Keep the supplier_name concise but actionable (e.g., "No DB Match | AI Finding: Source from local hardware clusters in {$location}").
PROMPT;

        $response = Http::withHeaders([
            'Authorization' => 'Bearer ' . config('services.openai.key'),
            'Content-Type' => 'application/json',
        ])->timeout(30)->post('https://api.openai.com/v1/chat/completions', [
                    'model' => 'gpt-4o-mini',
                    'response_format' => ["type" => "json_object"],
                    'messages' => [
                        ['role' => 'system', 'content' => $systemPrompt],
                        ['role' => 'user', 'content' => "Provide fallback sourcing advice for {$keyword} in {$location}."],
                    ],
                    'temperature' => 0.5,
                ]);

        if ($response->successful()) {
            $content = $response->json('choices.0.message.content');
            $data = json_decode($content, true);
            if ($data) {
                return [$data];
            }
        }

        return [
            [
                'supplier_name' => "AI Suggestion: Source {$keyword} from local markets in {$location}.",
                'price' => null,
                'delivery_time_days' => null,
                'contact_person' => "N/A",
                'contact_phone' => "N/A",
                'contact_email' => "N/A",
                'address' => "Market Sourcing Advice",
                'is_fallback' => true
            ]
        ];
    }

    /**
     * Generates a dense, keyword-rich summary of a chunk of text for vector embedding.
     *
     * @param string $text
     * @return string
     */
    public function summarizeChunkForEmbedding($text, $categoryInstructions = ''): string
    {
        Log::info('Generating embedding-optimized dense keyword summary', ['text_length' => mb_strlen($text)]);

        $categoryFocusPrompt = $categoryInstructions ? "\nFocus heavily on extracting keywords, technical terms, and requirements related to these guidelines:\n" . $categoryInstructions . "\n" : "";

        $systemPrompt = <<<PROMPT
You are a specialized construction tender document indexer. Your ONLY job is to create an ultra-dense, keyword-rich summary for search indexing.
This summary will be converted into a vector embedding — accuracy of search retrieval depends entirely on the quality of your keywords.
{$categoryFocusPrompt}
Instructions:
1. Extract and summarize key information like work descriptions, materials, equipment, locations, eligibility, quantities, rates, penalties, EMD, security deposits, and technical specifications.
2. Capture critical ELIGIBILITY criteria (turnover requirement, past project experience, OEM authorizations, technical eligibility, financial eligibility, ISO certifications, key expert credentials).
3. Capture COMPLIANCE requirements (documents, forms, declarations, affidavits, certificates, GST, PAN, EPF, ESI registration, labor licenses, MSME requirements).
4. Capture COMMERCIAL terms (payment terms, retention money, liquidated damages, performance guarantee, EMD, security deposit, penalty clauses, price variation clause).
5. Maintain technical terms, model numbers, codes, standard abbreviations (e.g. RCC, PCC, excavation, concrete).
6. Do NOT add conversational filler or generic explanation. Focus purely on technical content.
7. Aim for dense keyword representation.
PROMPT;

        $response = Http::withHeaders([
            'Authorization' => 'Bearer ' . config('services.openai.key'),
            'Content-Type' => 'application/json',
        ])->timeout(90)->post('https://api.openai.com/v1/chat/completions', [
                    'model' => 'gpt-4o-mini',
                    'messages' => [
                        ['role' => 'system', 'content' => $systemPrompt],
                        ['role' => 'user', 'content' => "Chunk text to summarize for embedding:\n" . mb_substr($text, 0, 16000, 'UTF-8')],
                    ],
                    'temperature' => 0.1,
                ]);

        if ($response->successful()) {
            return trim($response->json('choices.0.message.content'));
        }

        Log::error('Embedding-optimized summary generation failed', [
            'status' => $response->status(),
            'error' => $response->json()
        ]);

        return mb_substr($text, 0, 1000, 'UTF-8'); // Fallback to raw snippet
    }

    /**
     * Classifies a tender into a category using the config-driven categories list.
     *
     * @param string $text
     * @param string $tenderName
     * @return array|null
     */
    public function classifyTenderCategory(string $text, string $tenderName): ?array
    {
        Log::info('Classifying tender category', ['tender_name' => $tenderName, 'text_length' => mb_strlen($text)]);

        $categories = config('tender_classification.categories', []);

        $categoriesListStr = '';
        foreach ($categories as $name => $details) {
            $categoriesListStr .= "* {$name}";
            if (!empty($details['description'])) {
                $categoriesListStr .= " - {$details['description']}";
            }
            $categoriesListStr .= "\n";
        }

        $systemPrompt = <<<PROMPT
Classify tender into ONE category only.

Current categories include:
{$categoriesListStr}
The "Supply Tender / Goods Procurement" category is important and should explicitly cover supply-only tenders such as:
* School uniforms
* School bags
* Furniture
* Computers
* Medicines
* Hospital consumables
* Electrical products
* Laboratory equipment
* Books
* Stationery
* Sports goods
* Cotton products
* Food products
* Machinery
* Safety equipment
* Any other goods procurement contracts

Return a strict JSON response. Do not include any markdown format or wrapper.
The response must contain exactly:
{
 "category": "<Selected Category>",
 "confidence": <float confidence score between 0 and 1>,
 "reason": "<Detailed reason for picking this category>"
}
PROMPT;

        try {
            $response = Http::withHeaders([
                'Authorization' => 'Bearer ' . config('services.openai.key'),
                'Content-Type' => 'application/json',
            ])->timeout(60)->post('https://api.openai.com/v1/chat/completions', [
                        'model' => 'gpt-4o-mini',
                        'response_format' => ["type" => "json_object"],
                        'messages' => [
                            ['role' => 'system', 'content' => $systemPrompt],
                            ['role' => 'user', 'content' => "Tender Name: {$tenderName}\n\nDocument Excerpt:\n" . mb_substr($text, 0, 15000, 'UTF-8')],
                        ],
                        'temperature' => 0.1,
                    ]);

            if ($response->successful()) {
                $content = $response->json('choices.0.message.content');
                return json_decode($content, true);
            }

            Log::error('Tender classification API call failed', [
                'status' => $response->status(),
                'error' => $response->json()
            ]);
        } catch (\Exception $e) {
            Log::error('Exception during tender classification', ['error' => $e->getMessage()]);
        }

        return null;
    }
}
