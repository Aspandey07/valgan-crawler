<?php

namespace App\Services;

use App\Models\Tender;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class UniversalIntelligenceService
{
    protected AIService $aiService;
    protected EmbeddingService $embeddingService;

    public function __construct(AIService $aiService, EmbeddingService $embeddingService)
    {
        $this->aiService = $aiService;
        $this->embeddingService = $embeddingService;
    }

    /**
     * Runs the parallel Universal Intelligence analysis on the tender.
     *
     * @param Tender $tender
     * @return void
     */
    public function runUniversalAnalysis(Tender $tender): void
    {
        Log::info("Running Universal Intelligence Layer for Tender {$tender->id}");

        // 1. Define search target queries for each engine
        $eligibilityQueries = [
            'MSME eligibility Startup eligibility EMD exemptions for MSME Startup',
            'turnover requirements experience criteria technical financial eligibility',
            'OEM authorization requirements license requirements certification requirements mandatory certifications ISO',
            'reasons for possible disqualification disqualifying clauses'
        ];

        $complianceQueries = [
            'PF ESI registration Employees Provident Fund Employee State Insurance obligations',
            'Labour law obligations labour law requirements safety requirements safety plan certifications',
            'security requirements Performance guarantees insurance requirements statutory compliances forms affidavits certificates'
        ];

        $commercialQueries = [
            'tender value EMD Earnest Money Deposit Performance security security deposit Performance guarantee',
            'Retention money percentage payment terms Mobilization advance interest',
            'Penalty clauses penalties liquidated damages LD clauses cashflow requirements working capital'
        ];

        $hiddenRisksQueries = [
            'termination clauses blacklisting clauses payment withholding clauses',
            'liquidated damages warranty obligations delay penalties',
            'risky conditions hidden liabilities critical clauses requiring attention'
        ];

        $financeReadinessQueries = [
            'Estimated working capital requirement material funding requirement labour funding requirement',
            'cashflow gap payment cycle risk funding readiness score liquidity constraints'
        ];

        // 2. Perform RAG vector searches targeting each type of content
        $eligibilityText = $this->gatherRagText($tender->id, $eligibilityQueries);
        $complianceText = $this->gatherRagText($tender->id, $complianceQueries);
        $commercialText = $this->gatherRagText($tender->id, $commercialQueries);
        $hiddenRisksText = $this->gatherRagText($tender->id, $hiddenRisksQueries);
        $financeReadinessText = $this->gatherRagText($tender->id, $financeReadinessQueries);

        // 3. Prepare specialized prompts with descriptions requested in JSON structures
        $eligibilitySystemPrompt = <<<PROMPT
You are a specialized tender eligibility assessment AI assisting a bidder who wants to evaluate if they should participate in this tender.
Since you do not have the bidder's specific profile, you must evaluate the tender's eligibility criteria against a standard, moderately experienced contractor in this category:
1. Assess the accessibility/restrictiveness of the tender requirements.
2. Specifically identify, analyze, and extract details on:
   - MSME & Startup relaxations/eligibility.
   - EMD exemptions rules.
   - Turnover requirements (minimum average annual turnover).
   - Experience requirements (past completed projects).
   - OEM authorization/requirements.
   - License requirements (electrical, contractor, or local licenses).
   - Certification requirements (ISO, etc.).
   - Disqualification triggers (Automatic disqualifying rules/traps).

Return a valid JSON object matching the required schema below.

==REQUIRED JSON SCHEMA==
{
  "eligible": boolean,
  "eligibility_score": number (0 to 100),
  "msme_startup_relaxations": "string (specific relaxations or rules for MSME/Startup, or 'Not specified')",
  "emd_exemption": "string (EMD exemption conditions, or 'Not specified')",
  "turnover_requirements": "string (minimum average annual turnover requirements, or 'Not specified')",
  "experience_requirements": "string (past project completion criteria, or 'Not specified')",
  "oem_requirements": "string (OEM authorization requirements, or 'Not specified')",
  "license_requirements": "string (mandatory licenses required to bid, or 'Not specified')",
  "certification_requirements": "string (ISO or other required certifications, or 'Not specified')",
  "disqualification_triggers": "string (critical disqualifying triggers or strict rules, or 'Not specified')",
  "missing_requirements": [
    {
      "requirement": "string (The restrictive rule name)",
      "description": "string (Explanation of why this is a high barrier)"
    }
  ],
  "checklist": [
    {
      "requirement": "string (The qualification element, e.g. 'ISO 9001')",
      "status": "string (Mandatory | Optional)",
      "description": "string (Details)"
    }
  ],
  "eligibility_summary": "string (Bidder-centric summary explaining the restrictiveness and key requirements of the tender)",
  "reasons_for_disqualification": [
    {
      "reason": "string (Disqualification trigger)",
      "description": "string (Explanation)"
    }
  ]
}
PROMPT;

        $complianceSystemPrompt = <<<PROMPT
You are a specialized tender compliance assessment AI assisting a bidder. Your goal is to identify all required forms, declarations, and certificates needed for submission and calculate the compliance burden.
1. Specifically identify, detect, and extract compliance obligations related to:
   - PF (Provident Fund) obligations.
   - ESI (Employee State Insurance) obligations.
   - Labour law requirements (labor license, minimum wages, welfare fund).
   - Safety requirements (safety plan, safety certifications, safety officer).
   - Security requirements (site security, clearance rules).
   - Performance guarantees / bonds.
   - Insurance requirements (CAR policy, third-party insurance).
   - Statutory compliances (GST, PAN, tax filings, registrations).

Return a valid JSON object matching the required schema below.

==REQUIRED JSON SCHEMA==
{
  "compliance_score": number (0 to 100),
  "pf_obligations": "string (EPF contribution / registration rules, or 'Not specified')",
  "esi_obligations": "string (ESIC contribution / registration rules, or 'Not specified')",
  "labour_law_requirements": "string (Labour license, minimum wage, welfare rules, or 'Not specified')",
  "safety_requirements": "string (Safety plans, certifications, safety officers, or 'Not specified')",
  "site_security_requirements": "string (Background checks, security clearance, or 'Not specified')",
  "performance_guarantees": "string (PG / BG percentage, bank guarantee formats, or 'Not specified')",
  "insurance_requirements": "string (CAR policy, workmen compensation, or 'Not specified')",
  "statutory_compliances": "string (GST, PAN, tax filings, registrations, or 'Not specified')",
  "documents_required": [
    {
      "document_name": "string (e.g., GST Registration)",
      "description": "string (Details)"
    }
  ],
  "compliance_summary": "string (Summary of compliance complexity and major required submissions)"
}
PROMPT;

        $commercialSystemPrompt = <<<PROMPT
You are a specialized tender commercial risk assessment AI assisting a bidder. Your goal is to analyze financial risks, payment terms, and commercial penalties.
1. Specifically identify, detect, and extract:
   - Tender value (estimated cost / value if mentioned).
   - EMD (Earnest Money Deposit) amount, format, and exemptions.
   - Security deposit amount, conversion, and rules.
   - Performance guarantee details (percentage and format).
   - Payment terms (RAR billing cycle, payment timeline).
   - Mobilization advance (interest rate, maximum advance, eligibility).
   - Retention money percentage and release conditions.
   - Penalties (general penalties, service SLA deductions, penalty caps).
   - LD (Liquidated Damages) clauses.
   - Price variation/escalation rules (price variation restrictions/price escalation).
   - Cashflow/working capital requirements (financial obligations/cashflow constraints).

Return a valid JSON object matching the required schema below.

==REQUIRED JSON SCHEMA==
{
  "commercial_risk": "string (Low | Medium | High)",
  "payment_risk": "string (Low | Medium | High)",
  "payment_days": number,
  "tender_value": "string (Estimated tender cost / value, or 'Not specified')",
  "emd_details": "string (EMD amount, format, and valid period, or 'Not specified')",
  "security_deposit": "string (Security deposit percentage/conversion, or 'Not specified')",
  "performance_guarantee": "string (Performance guarantee details, or 'Not specified')",
  "payment_terms": "string (RAR billing cycle details, payment turnaround days, or 'Not specified')",
  "mobilization_advance": "string (Mobilization advance percentage and interest rate, or 'Not specified')",
  "retention_money": "string (Retention percentage, release timeline, defect liability period, or 'Not specified')",
  "delay_penalties": "string (Liquidated damages percentage, weekly penalty caps, or 'Not specified')",
  "ld_clauses": "string (Liquidated damages specific terms, or 'Not specified')",
  "price_variation_rules": "string (Escalation allowed or price variation strictly prohibited, or 'Not specified')",
  "cashflow_requirements": "string (Estimated working capital / cashflow constraints, or 'Not specified')",
  "key_risks": [
    {
      "risk": "string (e.g., 'Delay Penalty')",
      "description": "string (Details)"
    }
  ],
  "commercial_summary": "string (Summary of commercial risk factors and payment conditions)"
}
PROMPT;

        $hiddenRisksSystemPrompt = <<<PROMPT
You are a specialized tender legal counsel AI assisting a bidder. Your goal is to analyze hidden liabilities, risky clauses, and strict termination parameters.
1. Specifically identify, detect, and extract:
   - Termination clauses (grounds for default or convenience termination).
   - Blacklisting clauses (banning or suspension criteria).
   - Payment withholding clauses (withholding RAR bills or payments).
   - Liquidated damages details and warranty obligations.
   - Delay penalties and harsh/risky conditions.
   - Hidden liabilities or critical clauses requiring urgent attention.
2. "risk_level" represents the hidden risk tier (Low, Medium, High).
3. List the critical warnings in the "critical_clauses" array.

Return a valid JSON object matching the required schema below.

==REQUIRED JSON SCHEMA==
{
  "risk_level": "string (Low | Medium | High)",
  "termination_clauses": "string (conditions of contract termination, or 'Not specified')",
  "blacklisting_clauses": "string (conditions for blacklisting, or 'Not specified')",
  "payment_withholding": "string (rules on payment withholding, or 'Not specified')",
  "liquidated_damages": "string (liquidated damages rate and limits, or 'Not specified')",
  "warranty_obligations": "string (warranty periods and terms, or 'Not specified')",
  "delay_penalties": "string (delay penalty terms, or 'Not specified')",
  "risky_conditions": "string (other harsh conditions found, or 'Not specified')",
  "hidden_liabilities": "string (undisclosed or severe liability caps/exemptions, or 'Not specified')",
  "critical_clauses": [
    {
      "clause": "string (Name of the clause)",
      "impact": "string (Explanation of bidder impact)"
    }
  ],
  "hidden_risk_summary": "string (Consultative summary of hidden contract risks)"
}
PROMPT;

        $financeReadinessSystemPrompt = <<<PROMPT
You are a specialized tender financial analyst AI. Your goal is to audit financial readiness, funding gaps, and working capital needs.
1. Specifically identify, detect, and calculate:
   - Estimated working capital requirement (amount or guideline based on scope/value).
   - Material funding requirement and Labour funding requirement.
   - Cashflow gap (months/days of delayed payment cycle).
   - Payment cycle risk (Low, Medium, High).
   - Funding readiness score (1-100; representing how ready a bidder needs to be financially).

Return a valid JSON object matching the required schema below.

==REQUIRED JSON SCHEMA==
{
  "funding_readiness_score": number (0 to 100),
  "payment_cycle_risk": "string (Low | Medium | High)",
  "estimated_working_capital": "string (working capital needs, or 'Not specified')",
  "material_funding": "string (material costs/funding requirements, or 'Not specified')",
  "labour_funding": "string (labour funding/wages funding, or 'Not specified')",
  "cashflow_gap": "string (estimated delay/cycle gap details, or 'Not specified')",
  "finance_summary": "string (Financial analyst summary of capital readiness and cashflow risk)"
}
PROMPT;

        // 4. Fire concurrent API calls to OpenAI using Http::pool
        $apiKey = config('services.openai.key');
        Log::info("Dispatching parallel OpenAI requests for all Universal engines...");

        $responses = Http::pool(function (\Illuminate\Http\Client\Pool $pool) use ($apiKey, $eligibilitySystemPrompt, $eligibilityText, $complianceSystemPrompt, $complianceText, $commercialSystemPrompt, $commercialText, $hiddenRisksSystemPrompt, $hiddenRisksText, $financeReadinessSystemPrompt, $financeReadinessText) {
            $pool->as('eligibility')->withHeaders([
                'Authorization' => 'Bearer ' . $apiKey,
                'Content-Type' => 'application/json',
            ])->timeout(90)->post('https://api.openai.com/v1/chat/completions', [
                        'model' => 'gpt-4o-mini',
                        'response_format' => ["type" => "json_object"],
                        'messages' => [
                            ['role' => 'system', 'content' => $eligibilitySystemPrompt],
                            ['role' => 'user', 'content' => "Extract eligibility from:\n" . $eligibilityText],
                        ],
                        'temperature' => 0.1,
                    ]);

            $pool->as('compliance')->withHeaders([
                'Authorization' => 'Bearer ' . $apiKey,
                'Content-Type' => 'application/json',
            ])->timeout(90)->post('https://api.openai.com/v1/chat/completions', [
                        'model' => 'gpt-4o-mini',
                        'response_format' => ["type" => "json_object"],
                        'messages' => [
                            ['role' => 'system', 'content' => $complianceSystemPrompt],
                            ['role' => 'user', 'content' => "Extract compliance from:\n" . $complianceText],
                        ],
                        'temperature' => 0.1,
                    ]);

            $pool->as('commercial')->withHeaders([
                'Authorization' => 'Bearer ' . $apiKey,
                'Content-Type' => 'application/json',
            ])->timeout(90)->post('https://api.openai.com/v1/chat/completions', [
                        'model' => 'gpt-4o-mini',
                        'response_format' => ["type" => "json_object"],
                        'messages' => [
                            ['role' => 'system', 'content' => $commercialSystemPrompt],
                            ['role' => 'user', 'content' => "Extract commercial risk from:\n" . $commercialText],
                        ],
                        'temperature' => 0.1,
                    ]);

            $pool->as('hidden_risks')->withHeaders([
                'Authorization' => 'Bearer ' . $apiKey,
                'Content-Type' => 'application/json',
            ])->timeout(90)->post('https://api.openai.com/v1/chat/completions', [
                        'model' => 'gpt-4o-mini',
                        'response_format' => ["type" => "json_object"],
                        'messages' => [
                            ['role' => 'system', 'content' => $hiddenRisksSystemPrompt],
                            ['role' => 'user', 'content' => "Extract hidden risks from:\n" . $hiddenRisksText],
                        ],
                        'temperature' => 0.1,
                    ]);

            $pool->as('finance_readiness')->withHeaders([
                'Authorization' => 'Bearer ' . $apiKey,
                'Content-Type' => 'application/json',
            ])->timeout(90)->post('https://api.openai.com/v1/chat/completions', [
                        'model' => 'gpt-4o-mini',
                        'response_format' => ["type" => "json_object"],
                        'messages' => [
                            ['role' => 'system', 'content' => $financeReadinessSystemPrompt],
                            ['role' => 'user', 'content' => "Extract finance readiness from:\n" . $financeReadinessText],
                        ],
                        'temperature' => 0.1,
                    ]);
        });

        // Parse outputs
        $eligibilityData = [];
        if (isset($responses['eligibility']) && $responses['eligibility']->successful()) {
            $eligibilityData = json_decode($responses['eligibility']->json('choices.0.message.content'), true) ?: [];
        } else {
            Log::error("Eligibility engine failed");
        }

        $complianceData = [];
        if (isset($responses['compliance']) && $responses['compliance']->successful()) {
            $complianceData = json_decode($responses['compliance']->json('choices.0.message.content'), true) ?: [];
        } else {
            Log::error("Compliance engine failed");
        }

        $commercialData = [];
        if (isset($responses['commercial']) && $responses['commercial']->successful()) {
            $commercialData = json_decode($responses['commercial']->json('choices.0.message.content'), true) ?: [];
        } else {
            Log::error("Commercial engine failed");
        }

        $hiddenRisksData = [];
        if (isset($responses['hidden_risks']) && $responses['hidden_risks']->successful()) {
            $hiddenRisksData = json_decode($responses['hidden_risks']->json('choices.0.message.content'), true) ?: [];
        } else {
            Log::error("Hidden risks engine failed");
        }

        $financeReadinessData = [];
        if (isset($responses['finance_readiness']) && $responses['finance_readiness']->successful()) {
            $financeReadinessData = json_decode($responses['finance_readiness']->json('choices.0.message.content'), true) ?: [];
        } else {
            Log::error("Finance readiness engine failed");
        }

        // 5. Calculate Bid Intelligence (Complexity Score & Difficulty Score)
        $boqCount = $tender->boqItems()->count();
        $risksCount = count($tender->risk_flags ?? []);

        $bidIntelligenceData = $this->calculateBidIntelligence(
            $tender,
            $boqCount,
            $risksCount,
            $eligibilityData,
            $complianceData,
            $commercialData
        );

        // 6. Save all outputs directly to database
        $tender->update([
            'tender_eligibility' => $eligibilityData,
            'tender_compliance' => $complianceData,
            'tender_commercial_analysis' => $commercialData,
            'tender_bid_intelligence' => $bidIntelligenceData,
            'tender_hidden_risks' => $hiddenRisksData,
            'tender_finance_readiness' => $financeReadinessData,
        ]);

        // 7. Synthesize a beautiful Markdown consultant report
        try {
            $consultantReportMarkdown = $this->synthesizeUniversalConsultantReport($tender, $eligibilityData, $complianceData, $commercialData, $bidIntelligenceData, $hiddenRisksData, $financeReadinessData);
            if ($consultantReportMarkdown) {
                $consultantReportHtml = $this->aiService->parseMarkdownToHtml($consultantReportMarkdown);
                $currentSummary = $tender->tender_summary ?? '';

                // Split the original HTML summary into Overview/Key Details and Category-Specific sections
                $overviewHtml = $currentSummary;
                $categoryAnalysisHtml = '';

                // Find the first h3/h2/h4 tag that is not Key Details or Tender Summary
                if (preg_match_all('/<h[234][^>]*>(.*?)<\/h[234]>/is', $currentSummary, $matches, PREG_OFFSET_CAPTURE)) {
                    foreach ($matches[0] as $index => $matchCapture) {
                        $headerText = strip_tags($matches[1][$index][0]);
                        if (stripos($headerText, 'Key Details') === false && stripos($headerText, 'Tender Summary') === false) {
                            $splitOffset = $matchCapture[1];
                            $overviewHtml = substr($currentSummary, 0, $splitOffset);
                            $categoryAnalysisHtml = substr($currentSummary, $splitOffset);
                            break;
                        }
                    }
                }

                $finalSummary = trim($overviewHtml) . "\n\n" . $consultantReportHtml . "\n\n" . trim($categoryAnalysisHtml);

                $tender->update([
                    'tender_summary' => $finalSummary
                ]);
                Log::info("Universal Intelligence consultant report appended to tender summary with category-specific sections at the end.");
            }
        } catch (\Exception $e) {
            Log::error("Failed to synthesize Universal consultant report: " . $e->getMessage());
        }

        Log::info("Universal Intelligence Layer completed successfully for Tender {$tender->id}");
    }

    protected function gatherRagText(int $tenderId, array $queries): string
    {
        $allChunks = collect();
        foreach ($queries as $q) {
            $vector = $this->embeddingService->getQueryEmbedding($q);
            if ($vector) {
                $chunks = $this->embeddingService->findSimilarSemanticChunks($tenderId, $vector, 3);
                $allChunks = $allChunks->concat($chunks);
            }
        }
        return $allChunks->unique('id')->sortBy('id')->pluck('content')->implode("\n\n");
    }

    protected function calculateBidIntelligence(Tender $tender, int $boqCount, int $risksCount, array $eligibility, array $compliance, array $commercial): array
    {
        $eligibilityScore = $eligibility['eligibility_score'] ?? 50;
        $complianceScore = $compliance['compliance_score'] ?? 50;

        $complexityScore = min(100, max(15, 15 + ($boqCount * 1) + ($risksCount * 2)));
        $docCount = count($compliance['documents_required'] ?? []);
        $difficultyScore = min(100, max(15, (100 - $eligibilityScore) * 0.5 + ($docCount * 1.5)));

        // Call OpenAI to generate user-friendly short summaries for UI
        $bidSystemPrompt = <<<PROMPT
You are a bid decision assistant AI assisting a bidder. Given tender metrics, risk profiles, and compliance requirements, synthesize the bid intelligence report for the bidder's dashboard.
1. "complexity_score" (0-100) represents the technical complexity of execution (large BOQ count, long duration, specialized engineering).
2. "difficulty_score" (0-100) represents the difficulty of compiling the bid submission itself (excessive documents, OEM approvals, restrictive eligibility).
3. Synthesize "complexity_summary" and "difficulty_summary" explaining the reasoning in a bidder-centric, user-friendly way for the UI.

Return a valid JSON object matching the required schema below.

==REQUIRED JSON SCHEMA==
{
  "complexity_score": number,
  "difficulty_score": number,
  "complexity_summary": "string (Bidder-friendly explanation of technical complexity factors)",
  "difficulty_summary": "string (Bidder-friendly explanation of bid preparation difficulty factors)"
}
PROMPT;

        $inputStats = "Tender Category: {$tender->tender_category}\nBOQ Count: {$boqCount}\nRisk Count: {$risksCount}\nEligibility Score: {$eligibilityScore}\nCompliance Score: {$complianceScore}\nCompliance Doc Count: {$docCount}\nCalculated Complexity Score: {$complexityScore}\nCalculated Difficulty Score: {$difficultyScore}";

        $apiKey = config('services.openai.key');
        $response = Http::withHeaders([
            'Authorization' => 'Bearer ' . $apiKey,
            'Content-Type' => 'application/json',
        ])->timeout(45)->post('https://api.openai.com/v1/chat/completions', [
                    'model' => 'gpt-4o-mini',
                    'response_format' => ["type" => "json_object"],
                    'messages' => [
                        ['role' => 'system', 'content' => $bidSystemPrompt],
                        ['role' => 'user', 'content' => "Synthesize bid intelligence from:\n" . $inputStats],
                    ],
                    'temperature' => 0.1,
                ]);

        if ($response->successful()) {
            return json_decode($response->json('choices.0.message.content'), true) ?: [
                'complexity_score' => $complexityScore,
                'difficulty_score' => $difficultyScore,
                'complexity_summary' => "BOQ items and risks indicates complexity.",
                'difficulty_summary' => "Eligibility and document checklist indicates difficulty."
            ];
        }

        return [
            'complexity_score' => $complexityScore,
            'difficulty_score' => $difficultyScore,
            'complexity_summary' => "BOQ items and risks indicates complexity.",
            'difficulty_summary' => "Eligibility and document checklist indicates difficulty."
        ];
    }

    /**
     * Synthesizes a beautiful Markdown consultant report containing Bid Recommendation, Eligibility, Compliance, Commercial, Hidden Risks, and Finance Readiness.
     */
    protected function synthesizeUniversalConsultantReport(
        Tender $tender,
        array $eligibility,
        array $compliance,
        array $commercial,
        array $bidIntelligence,
        array $hiddenRisks,
        array $financeReadiness
    ): string {
        $systemPrompt = <<<PROMPT
You are a senior tender procurement consultant. Compile a highly dense, authoritative, and ultra-concise Tender Consultant Report in clean Markdown.
The user is a busy contractor—get straight to the facts, values, and numbers. Write EXACTLY 2 short, punchy, high-impact sentences per section. Eliminate all filler, transition words, and pleasantries. Only mention criteria explicitly disclosed in the data.

Structure the report using exactly these six sections:

###  Bid Advisory & Decision Support
- **Bid Recommendation & Score**: [Recommended (Score: X/100) | Caution (Score: Y/100) | Avoid (Score: Z/100)]
- **Bid Advisory Reasoning**: [Provide 1 short, highly specific sentence explaining the score and recommendation based on complexity, difficulty, and financial risk limits.]
- **Complexity / Difficulty**: [Complexity Score] / [Difficulty Score]
Write exactly 2 dense sentences advising whether to participate based on complexity, difficulty, and financial risk limits.
Guidelines for Bid Recommendation:
* Choose **Recommended** (Score 75-100) if difficulty < 60, complexity < 70, requirements are standard, and EMD/fee exemptions are available.
* Choose **Caution** (Score 40-74) if there are moderate turnovers, multiple compliance documents (10-20), or standard liquidated damages clauses, but the project is highly feasible.
* Choose **Avoid** (Score 0-39) only if there are extreme disqualification traps, severe financial risk (e.g., high EMD with no exemptions, extremely high turnovers compared to value), or prohibitive liability/payment clauses.

###  Eligibility Analysis
Write exactly 2 dense sentences detailing turnover, experience, license, ISO certification, and MSME/Startup relaxation rules. Expressly state the main disqualification triggers.

###  Compliance & Safety Obligations
Write exactly 2 dense sentences detailing safety certifications, PF/ESI, performance security, and labor obligations.

###  Commercial & Cashflow Risks
Write exactly 2 dense sentences detailing EMD, payment days/terms, mobilization advance, retention percentages, penalty clauses, and price variation restrictions.

###  Hidden Risks & Pitfalls
Write exactly 2 dense sentences highlighting termination clauses, blacklisting clauses, payment withholding clauses, liquidated damages, warranty obligations, delay penalties, and hidden liabilities.

###  Finance & Cashflow Readiness
Write exactly 2 dense sentences detailing estimated working capital, material/labour funding requirements, cashflow gap, payment cycle risk, and funding readiness score.

###  Final Decision & Action Plan
- **Should I participate in this tender?**: [Score: X/100 (Yes | No | Cautionary Yes)] - [Provide 1 short, highly specific sentence combining the decision reasoning, weighing the main advantages against the critical risks]
- **Why should I participate?**: [1 short sentence explaining key advantages, e.g. low complexity, high margin, or EMD/fee exemptions]
- **Why should I avoid this tender?**: [1 short sentence explaining critical disqualifying traps or severe financial risk]
- **What are the biggest risks?**: [1 short sentence identifying the single highest legal, commercial, or operational risk]
- **How much money will I need?**: [1 short sentence estimating required working capital, EMD, or security deposit cash flow]
- **What preparations & documents are required?**: [1 short sentence listing key certificates, licenses, or credentials to compile immediately]
PROMPT;

        $inputData = json_encode([
            'category' => $tender->tender_category,
            'eligibility' => $eligibility,
            'compliance' => $compliance,
            'commercial' => $commercial,
            'bid_intelligence' => $bidIntelligence,
            'hidden_risks' => $hiddenRisks,
            'finance_readiness' => $financeReadiness,
        ], JSON_PRETTY_PRINT);

        $apiKey = config('services.openai.key');
        $response = Http::withHeaders([
            'Authorization' => 'Bearer ' . $apiKey,
            'Content-Type' => 'application/json',
        ])->timeout(45)->post('https://api.openai.com/v1/chat/completions', [
                    'model' => 'gpt-4o-mini',
                    'messages' => [
                        ['role' => 'system', 'content' => $systemPrompt],
                        ['role' => 'user', 'content' => "Extracted Data:\n" . $inputData],
                    ],
                    'temperature' => 0.1,
                ]);

        if ($response->successful()) {
            return trim($response->json('choices.0.message.content'));
        }

        return '';
    }
}
