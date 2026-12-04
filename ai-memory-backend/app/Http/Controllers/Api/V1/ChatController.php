<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\Tender;
use App\Models\BoqItem;
use App\Models\Supplier;
use App\Models\Embedding; // Added
use App\Services\EmbeddingService;
use App\Services\AIService;
use App\Services\OcrService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\DB; // Added for DB::raw

class ChatController extends Controller
{
    protected $embeddingService;
    protected $aiService;
    protected $ocrService;
    public $successStatus = 200;
    public $notfoundStatus = 404;

    public function __construct(EmbeddingService $embeddingService, AIService $aiService, OcrService $ocrService)
    {
        $this->embeddingService = $embeddingService;
        $this->aiService = $aiService;
        $this->ocrService = $ocrService;
    }

    public function chat(Request $request)
    {
        try {
            $validator = Validator::make($request->all(), [
                'conversation_id' => 'nullable|uuid|exists:conversations,id',
                'message' => 'nullable|string|max:5000',
                'file' => 'required_without:message|file|mimes:pdf,doc,docx,png,jpg,jpeg,webp,gif|max:51200',
            ]);

            if ($validator->fails()) {
                return response()->json([
                    'message' => $validator->errors()->all()[0],
                    'data' => ''
                ], 422);
            }

            $userId = auth()->id();
            $conversationId = $request->conversation_id;

            if (!$conversationId) {
                $conversation = Conversation::create([
                    'user_id' => $userId,
                ]);
                $conversationId = $conversation->id;
            } else {
                $conversation = Conversation::where('id', $conversationId)
                    ->where('user_id', $userId)
                    ->first();

                if (!$conversation) {
                    return response()->json([
                        'message' => 'Conversation not found',
                        'data' => ''
                    ], $this->notfoundStatus);
                }
            }

            $userMessage = null;
            $tender = null;

            if ($request->hasFile('file')) {
                Log::info('Processing file upload');
                $file = $request->file('file');
                $mimeType = $file->getMimeType();

                if (str_starts_with($mimeType, 'image/')) {
                    Log::info('Image upload detected - running material identification');
                    $path = $file->store("images/{$conversationId}", 'public');
                    $imageUrl = asset("storage/" . $path);

                    $imageService = app(\App\Services\ImageIdentificationService::class);
                    $absolutePath = \Illuminate\Support\Facades\Storage::disk('public')->path($path);
                    $analysisResult = $imageService->identifyMaterial($absolutePath);

                    $userMessage = Message::create([
                        'conversation_id' => $conversationId,
                        'user_id' => $userId,
                        'role' => 0,
                        'content' => $file->getClientOriginalName(),
                    ]);

                    if (!empty($analysisResult['is_valid'])) {
                        $oemsStr = implode(', ', $analysisResult['suggested_oems'] ?? []);
                        $equivsStr = implode(', ', $analysisResult['equivalent_materials'] ?? []);

                        $assistantMessageContent = "###  Image Material Identification\n" .
                            "**Detected Product**: " . ($analysisResult['detected_product'] ?? 'N/A') . "\n" .
                            "**Category**: " . ($analysisResult['detected_category'] ?? 'N/A') . "\n" .
                            "**OEMs**: " . ($oemsStr ?: 'None suggested') . "\n" .
                            "**Equivalent Materials**: " . ($equivsStr ?: 'None suggested') . "\n\n" .
                            "**Description**: " . ($analysisResult['description'] ?? 'N/A');
                    } else {
                        $assistantMessageContent = " **Image is not processable**\n\n" .
                            "**Reason**: " . ($analysisResult['invalid_reason'] ?? 'The uploaded image does not represent a valid procurement material, equipment, component, or machinery.');
                    }

                    $assistantMessage = Message::create([
                        'conversation_id' => $conversationId,
                        'user_id' => $userId,
                        'role' => 1,
                        'content' => $assistantMessageContent,
                    ]);

                    return response()->json([
                        'status' => 'completed',
                        'type' => 'image_analysis',
                        'image_url' => $imageUrl,
                        'analysis' => $analysisResult,
                        'conversation_id' => $conversationId,
                        'assistant_message' => $assistantMessage->content,
                        'user_message' => $userMessage->content
                    ], 200);
                }

                $fileHash = hash_file('sha256', $file->getRealPath());
                $path = $file->store("tenders/{$conversationId}");

                // Only a fully 'completed' tender counts as a valid duplicate
                $existingTender = Tender::where('file_hash', $fileHash)
                    ->where('processing_status', 'completed')
                    ->where('pipeline_status', 'completed')
                    ->latest()
                    ->first();

                // Purge any stale pending/failed records so retries can reprocess
                Tender::where('file_hash', $fileHash)
                    ->whereIn('processing_status', ['pending', 'failed'])
                    ->get()
                    ->each(function ($stale) {
                        Log::info('Purging stale tender record', ['stale_id' => $stale->id, 'status' => $stale->processing_status]);
                        $stale->boqItems()->forceDelete();
                        $stale->forceDelete();
                    });

                $tender = Tender::create([
                    'user_id' => $userId,
                    'conversation_id' => $conversationId,
                    'file_path' => $path,
                    'file_hash' => $fileHash,
                    'tender_name' => $file->getClientOriginalName(),
                    'processing_status' => 'pending',
                    'created_by' => $userId,
                    'updated_by' => $userId,
                ]);
                Log::info('File uploaded and Tender record created', ['tender_id' => $tender->id, 'hash' => $fileHash]);

                try {
                    if ($existingTender) {
                        Log::info('Duplicate file detected. Creating shell from completed tender', ['existing_id' => $existingTender->id]);

                        // Set parent_tender_id and copy ONLY lightweight scalar fields
                        $tender->update([
                            'parent_tender_id' => $existingTender->id,
                            'tender_summary' => $existingTender->tender_summary,
                            'risk_flags' => $existingTender->risk_flags,
                            'extraction_source' => $existingTender->extraction_source,
                            'extraction_warnings' => $existingTender->extraction_warnings,
                            'processing_status' => 'completed',
                            'summary_confidence' => $existingTender->summary_confidence,
                            'risk_confidence' => $existingTender->risk_confidence,
                            'pipeline_status' => 'completed',
                            'total_pages' => $existingTender->total_pages,
                            'processed_pages' => $existingTender->processed_pages,
                            'project_location' => $existingTender->project_location,
                            'is_bidder_to_quote' => $existingTender->is_bidder_to_quote,
                        ]);

                    } else {
                        // Dispatch category detection, followed by fast-track summary, and then the deep pipeline sequentially in a single chain
                        \Illuminate\Support\Facades\Bus::chain([
                            new \App\Jobs\TenderCategoryDetectorJob($tender),
                            new \App\Jobs\FastTrackSummaryJob($tender),
                            new \App\Jobs\ProcessTenderPipelineJob($tender),
                        ])->dispatch();
                        Log::info('Dispatched sequential chain: TenderCategoryDetectorJob -> FastTrackSummaryJob -> ProcessTenderPipelineJob', ['tender_id' => $tender->id]);
                    }

                } catch (\Throwable $e) {
                    $tender->refresh(); // Clear dirty attributes that might have caused the constraint violation
                    $tender->update(['processing_status' => 'failed', 'pipeline_status' => 'failed']);
                    Log::error('Tender processing failed', ['tender_id' => $tender->id, 'error' => $e->getMessage()]);
                    throw $e;
                }
            }

            if ($request->hasFile('file') && !$request->filled('message')) {

                $userMessage = Message::create([
                    'conversation_id' => $conversationId,
                    'user_id' => $userId,
                    'role' => 0,
                    'content' => $request->file('file')->getClientOriginalName(),
                ]);

                if ($tender->pipeline_status === 'completed') {
                    $tenderData = $this->enrichTenderData($tender);
                    return response()->json([
                        'status' => 'completed',
                        'message' => 'Duplicate document detected. Cloned previous extraction.',
                        'tender' => $tenderData,
                        'conversation_id' => $conversationId,
                        'assistant_message' => "I noticed you uploaded a duplicate document! I have instantly retrieved the previously completed analysis for you.",
                        'user_message' => $userMessage->content,
                    ], 200);
                }

                // Initial upload complete, return processing status so frontend can listen via websocket
                return response()->json([
                    'status' => 'processing',
                    'message' => 'Document uploaded successfully. Processing in background...',
                    'tender_id' => $tender->id,
                    'conversation_id' => $conversationId,
                    'user_message' => $userMessage->content,
                ], 202);
            }

            if ($request->filled('message')) {
                $userMessage = Message::create([
                    'conversation_id' => $conversationId,
                    'user_id' => $userId,
                    'role' => 0,
                    'content' => $request->message,
                ]);

                Log::info('Generating embedding for user message');
                $embedding = $this->embeddingService->createEmbedding($userMessage);

                if (!$embedding) {
                    return response()->json(['error' => 'Unable to process your message. Please try again.'], 500);
                }
                Log::info('Embedding generated successfully');
            }

            // Determine content to send to AI
            $contentForAI = $request->message ?? '';

            // If no new file was uploaded, fetch existing tender for this conversation
            if (!$tender && $conversationId) {
                $tender = Tender::where('conversation_id', $conversationId)->latest()->first();
            }

            $tenderData = $this->enrichTenderData($tender);

            if ($tender && $request->hasFile('file')) {
                // We append a basic notification about the file for AI context
                $contentForAI .= ($contentForAI ? " \n" : "") . "Attached Document: {$tender->tender_name}";
            }

            Log::info('Searching for similar specific chunks and messages');

            $searchContent = $userMessage ? $embedding : null;

            $contextBlock = "";
            if ($tender && $request->hasFile('file')) {
                $contextBlock .= "Attached Document: {$tender->tender_name}\n";
            }

            if ($searchContent) {
                $similarMessages = $this->embeddingService->findSimilarMessages(
                    $conversationId,
                    $userId,
                    $searchContent,
                    5
                );
                Log::info('Similar messages found', ['count' => $similarMessages->count()]);

                if ($similarMessages->count() > 0) {
                    $contextBlock .= "Previous Conversation History:\n";
                    // Iterate and format conversation log
                    foreach ($similarMessages as $msg) {
                        $speaker = $msg->role == 0 ? "User" : "Assistant";
                        $contextBlock .= "$speaker: {$msg->content}\n";
                    }
                }

                if ($tender) {
                    if (!empty($tenderData['estimated_project_cost_display'])) {
                        $contextBlock .= "\nEstimated Project Cost Details:\n{$tenderData['estimated_project_cost_display']}\n";
                    }
                    if (!empty($tenderData['is_bidder_to_quote'])) {
                        $contextBlock .= "Note: This tender is classified as 'Bidder to quote' (is_bidder_to_quote = true) because the document contains a blank rate schedule form or unfilled BOQ template where the bidder is required to quote their prices. The estimated cost is not disclosed, and the bidder must quote. Therefore, if asked about the price or cost estimation, you MUST state that it is 'Not disclosed/Bidder to quote'.\n";
                    }

                    // Extract the basic overview (first part of summary before H3 tags) for general awareness
                    $summary = $tender->tender_summary ?? '';
                    $basicOverview = $summary;
                    if (preg_match('/^(.*?)(?=<h[234][^>]*>)/is', $summary, $overviewMatch)) {
                        $basicOverview = $overviewMatch[1];
                    }
                    $cleanOverview = trim(strip_tags($basicOverview));
                    if (!empty($cleanOverview)) {
                        $contextBlock .= "\nTender Overview:\n{$cleanOverview}\n";
                    }

                    // Perform vector search on semantic_chunks which holds both document excerpts AND analysis/BOQ chunks
                    $similarChunks = $this->embeddingService->findSimilarSemanticChunks($tender->getResolvedId(), $searchContent, 8);
                    if ($similarChunks->count() > 0) {
                        $contextBlock .= "\nRelevant Document & Analysis Excerpts from {$tender->tender_name}:\n";
                        foreach ($similarChunks as $chunk) {
                            $contextBlock .= "- " . trim($chunk->content) . "\n";
                        }
                    }
                }
            }

            Log::info('Generating AI response');
            Log::info('Content for AI', ['content' => $contentForAI]);
            Log::info('Context block', ['context' => $contextBlock]);
            $aiResponse = $this->aiService->generateResponse($contentForAI, $contextBlock);

            if (!$aiResponse) {
                Log::error('Failed to generate AI response');
                return response()->json(['error' => 'Unable to generate response. Please try again.'], 500);
            }
            Log::info('AI response generated');

            Log::info('Creating assistant message');
            $assistantMessage = Message::create([
                'conversation_id' => $conversationId,
                'user_id' => $userId,
                'role' => 1,
                'content' => $aiResponse,
            ]);
            Log::info('Assistant message created', ['message_id' => $assistantMessage->id]);

            Log::info('Generating embedding for assistant message');
            $this->embeddingService->createEmbedding($assistantMessage);
            Log::info('Assistant embedding generated');

            Log::info('Chat request completed successfully', ['conversation_id' => $conversationId]);

            return response()->json([
                'conversation_id' => $conversationId,
                'user_message' => $userMessage ? $userMessage->content : null,
                'tender' => $tenderData,
                'assistant_message' => $assistantMessage->content,
            ], 200);
        } catch (\Exception $e) {
            Log::error('Chat request failed', ['error' => $e->getMessage()]);
            return response()->json(['error' => 'Something went wrong. Please try again later.'], 500);
        }
    }

    private function enrichTenderData($tender)
    {
        if (!$tender) {
            return null;
        }

        $targetTender = $tender->parent_tender_id ? $tender->parentTender : $tender;
        $targetTender->loadMissing(['boqItems.materialPrice', 'boqItems.supplierMatches']);

        $tenderData = $tender->toArray();
        $targetTenderData = $targetTender->toArray();

        $isBidderToQuote = !empty($tender->is_bidder_to_quote) || !empty($targetTender->is_bidder_to_quote);
        $tenderData['is_bidder_to_quote'] = $isBidderToQuote;

        // Merge relationships from the parent tender if this is a shell duplicate
        $tenderData['boq_items'] = $targetTenderData['boq_items'] ?? [];

        if (isset($tenderData['boq_items'])) {
            $projectCostMin = 0;
            $projectCostMax = 0;

            foreach ($tenderData['boq_items'] as &$item) {
                // Ensure alternative_products is a parsed array
                if (isset($item['alternative_products'])) {
                    if (is_string($item['alternative_products'])) {
                        $item['alternative_products'] = json_decode($item['alternative_products'], true) ?: [];
                    }
                } else {
                    $item['alternative_products'] = [];
                }

                if ($isBidderToQuote) {
                    $item['pricing_label'] = 'Bidder to quote';
                    $item['unit_price_range'] = 'Rate: not provided in tender';
                    $item['total_cost_range'] = 'Bidder to quote';
                    $item['total_cost_min'] = null;
                    $item['total_cost_max'] = null;
                    $item['category'] = $item['item_type'] ?? 'material';
                    $item['mapping_label'] = 'Not mapped in database';

                    if (in_array(($item['item_type'] ?? ''), ['material', 'equipment'])) {
                        if (!empty($item['supplier_matches'])) {
                            $item['supplier_suggestions'] = array_map(function ($sm) {
                                return [
                                    'supplier_name' => $sm['supplier_name'],
                                    'city' => $sm['location'],
                                    'score' => $sm['score'],
                                    'matched_oem' => $sm['matched_oem'],
                                    'sources' => $sm['sources'] ?? ['IndiaMART'],
                                    'phone' => $sm['phone'],
                                    'website' => $sm['website'],
                                    'rating' => $sm['rating'],
                                    'years_in_business' => $sm['years_in_business'],
                                    'is_relation' => true
                                ];
                            }, $item['supplier_matches']);
                        } else {
                            $searchKeyword = ($item['primary_keyword'] ?? '') ?: ($item['item_name'] ?? '');
                            $item['supplier_suggestions'] = $this->findSupplierSuggestions($searchKeyword, $tender->project_location);
                        }
                    } else {
                        $item['supplier_suggestions'] = [];
                    }
                    continue;
                }

                $qty = $item['quantity'] ?? 0;
                $priceMin = 0;
                $priceMax = 0;

                // Determine the mapping label (replaces raw null display)
                if (!empty($item['material_price'])) {
                    $item['mapping_label'] = 'Mapped to: ' . ($item['material_price']['material_name'] ?? 'DB record');
                } elseif (!empty($item['primary_keyword'])) {
                    $item['mapping_label'] = 'Not mapped in database';
                } else {
                    $item['mapping_label'] = 'Not mapped in database';
                }

                // Determine pricing
                $dbPrice = null;
                if (!empty($item['benchmark_price'])) {
                    $dbPrice = (float) $item['benchmark_price'];
                } elseif (!empty($item['material_price']['price'])) {
                    $dbPrice = (float) $item['material_price']['price'];
                }

                if (!empty($dbPrice)) {
                    $item['pricing_label'] = 'Verified Price';
                    $priceMin = $dbPrice;
                    $priceMax = $dbPrice;
                    $item['unit_price_range'] = '₹' . number_format($dbPrice, 2);
                } elseif (!empty($item['estimated_price_min']) || !empty($item['estimated_price_max'])) {
                    $item['pricing_label'] = 'Estimated Range';
                    $priceMin = $item['estimated_price_min'] ?? 0;
                    $priceMax = $item['estimated_price_max'] ?? 0;
                    if ($priceMin && $priceMax) {
                        $item['unit_price_range'] = '₹' . number_format($priceMin, 2) . ' - ₹' . number_format($priceMax, 2);
                    } elseif ($priceMin) {
                        $item['unit_price_range'] = '₹' . number_format($priceMin, 2);
                        $priceMax = $priceMin;
                    } elseif ($priceMax) {
                        $item['unit_price_range'] = '₹' . number_format($priceMax, 2);
                        $priceMin = $priceMax;
                    } else {
                        $item['unit_price_range'] = 'Price not available';
                    }
                } else {
                    // No pricing data at all – exclude from cost totals
                    if ($isBidderToQuote) {
                        $item['pricing_label'] = 'Bidder to quote';
                        $item['unit_price_range'] = 'Rate: not provided in tender';
                        $item['total_cost_range'] = 'Bidder to quote';
                    } else {
                        $item['pricing_label'] = 'Price not determined';
                        $item['unit_price_range'] = 'Price not available needs manual input';
                        $item['total_cost_range'] = 'Price not available needs manual input';
                    }
                    $item['total_cost_min'] = null;
                    $item['total_cost_max'] = null;
                    $item['category'] = $item['item_type'];

                    // Procurement Search / Supplier Matching
                    if (in_array(($item['item_type'] ?? ''), ['material', 'equipment'])) {
                        if (!empty($item['supplier_matches'])) {
                            $item['supplier_suggestions'] = array_map(function ($sm) {
                                return [
                                    'supplier_name' => $sm['supplier_name'],
                                    'city' => $sm['location'],
                                    'score' => $sm['score'],
                                    'matched_oem' => $sm['matched_oem'],
                                    'sources' => $sm['sources'] ?? ['IndiaMART'],
                                    'phone' => $sm['phone'],
                                    'website' => $sm['website'],
                                    'rating' => $sm['rating'],
                                    'years_in_business' => $sm['years_in_business'],
                                    'is_relation' => true
                                ];
                            }, $item['supplier_matches']);
                        } else {
                            $searchKeyword = $item['primary_keyword'] ?: $item['item_name'];
                            $item['supplier_suggestions'] = $this->findSupplierSuggestions($searchKeyword, $tender->project_location);
                        }
                    } else {
                        $item['supplier_suggestions'] = [];
                    }
                    continue; // Skip adding to cost totals
                }

                $itemTotalMin = $qty * $priceMin;
                $itemTotalMax = $qty * $priceMax;

                $projectCostMin += $itemTotalMin;
                $projectCostMax += $itemTotalMax;

                if ($itemTotalMin == $itemTotalMax) {
                    $item['total_cost_range'] = '₹' . number_format($itemTotalMin, 2);
                } else {
                    $item['total_cost_range'] = '₹' . number_format($itemTotalMin, 2) . ' - ₹' . number_format($itemTotalMax, 2);
                }

                $item['total_cost_min'] = $itemTotalMin;
                $item['total_cost_max'] = $itemTotalMax;
                // Add explicit category attribute based on item_type as requested
                $item['category'] = $item['item_type'];

                if (in_array(($item['item_type'] ?? ''), ['material', 'equipment'])) {
                    if (!empty($item['supplier_matches'])) {
                        $item['supplier_suggestions'] = array_map(function ($sm) {
                            return [
                                'supplier_name' => $sm['supplier_name'],
                                'city' => $sm['location'],
                                'score' => $sm['score'],
                                'matched_oem' => $sm['matched_oem'],
                                'sources' => $sm['sources'] ?? ['IndiaMART'],
                                'phone' => $sm['phone'],
                                'website' => $sm['website'],
                                'rating' => $sm['rating'],
                                'years_in_business' => $sm['years_in_business'],
                                'is_relation' => true
                            ];
                        }, $item['supplier_matches']);
                    } else {
                        $searchKeyword = $item['primary_keyword'] ?: $item['item_name'];
                        $item['supplier_suggestions'] = $this->findSupplierSuggestions($searchKeyword, $tender->project_location);
                    }
                } else {
                    $item['supplier_suggestions'] = [];
                }
            }
            unset($item);

            // Subcontractor Matching Logic
            $subcontractorMatchingService = app(\App\Services\SubcontractorMatchingService::class);
            foreach ($tenderData['boq_items'] as &$item) {
                $workType = $item['item_category'] ?? ($item['item_type'] ?? '');
                $subcontractorMatches = [];
                if (!empty($workType)) {
                    $estValue = isset($item['total_cost_max']) ? (float) $item['total_cost_max'] : 0.0;
                    $subcontractorMatches = $subcontractorMatchingService->matchSubcontractors(
                        $workType,
                        $tender->project_location ?? 'India',
                        $estValue
                    );
                }
                $item['matched_subcontractors'] = $subcontractorMatches;
            }
            unset($item);

            if ($isBidderToQuote) {
                $tenderData['project_cost_min'] = 0;
                $tenderData['project_cost_max'] = 0;
                $tenderData['estimated_project_cost_display'] = 'Estimated Project Cost: Not disclosed/Bidder to quote';
            } else {
                $tenderData['project_cost_min'] = $projectCostMin;
                $tenderData['project_cost_max'] = $projectCostMax;

                if ($projectCostMin <= 0) {
                    $contractValue = null;
                    $finReqs = $tenderData['financial_requirements'] ?? [];
                    if (is_string($finReqs)) {
                        $finReqs = json_decode($finReqs, true) ?: [];
                    }
                    if (is_array($finReqs)) {
                        foreach ($finReqs as $fin) {
                            if (isset($fin['type']) && strtolower($fin['type']) === 'contract_value' && !empty($fin['amount'])) {
                                $contractValue = (float) $fin['amount'];
                                break;
                            }
                        }
                    }

                    if ($contractValue !== null && $contractValue > 0) {
                        $tenderData['estimated_project_cost_display'] = 'Estimated Project Cost: ₹' . number_format($contractValue, 2);
                    } else {
                        $tenderData['estimated_project_cost_display'] = 'Estimated Project Cost: Not disclosed/Bidder to quote';
                    }
                } else {
                    if ($projectCostMin == $projectCostMax) {
                        $tenderData['estimated_project_cost_display'] = 'Estimated Project Cost: ₹' . number_format($projectCostMin, 2);
                    } else {
                        $tenderData['estimated_project_cost_display'] = 'Estimated Project Cost: ₹' . number_format($projectCostMin, 2) . ' - ₹' . number_format($projectCostMax, 2);
                    }
                }
            }

            $tenderData['recommended_items'] = array_values(array_filter($tenderData['boq_items'], fn($i) => !empty($i['is_inferred'])));
            $tenderData['boq_items'] = array_values(array_filter($tenderData['boq_items'], fn($i) => empty($i['is_inferred'])));
        }

        return $tenderData;
    }

    private function findSupplierSuggestions($keyword, $projectLocation)
    {
        if (empty($keyword)) {
            return [];
        }

        $query = Supplier::where('material_type', 'ILIKE', "%{$keyword}%");

        if (!empty($projectLocation)) {
            $cityMatches = (clone $query)->where('city', 'ILIKE', "%{$projectLocation}%")
                ->orderBy('price', 'asc')
                ->take(3)
                ->get();

            if ($cityMatches->count() > 0) {
                return $cityMatches->toArray();
            }
        }

        // Nationwide fallback, return cheapest everywhere
        $results = $query->orderBy('price', 'asc')->take(3)->get()->toArray();

        if (empty($results)) {
            // No supplier exists in the DB – return a clean placeholder.
            // AI-generated fallback tips are commented out to avoid generic/unprofessional output.
            // Uncomment the line below to re-enable AI market tips:
            // return $this->aiService->generateFallbackSupplier($keyword, $projectLocation ?? 'India');
            return [
                [
                    'supplier_name' => 'No supplier found in database',
                    'price' => null,
                    'delivery_time_days' => null,
                    'contact_person' => null,
                    'contact_phone' => null,
                    'contact_email' => null,
                    'address' => null,
                    'city' => null,
                    'is_fallback' => true,
                ]
            ];
        }

        return $results;
    }


    public function getTender($tenderId)
    {
        $tender = Tender::where('id', $tenderId)->first();
        if (!$tender) {
            return response()->json(['error' => 'Tender not found'], 404);
        }

        $processingStatus = $tender->processing_status;
        $pipelineStatus = $tender->pipeline_status;

        // ── Still in progress ──────────────────────────────────────────────
        if ($processingStatus !== 'completed' || $pipelineStatus !== 'completed') {

            // Map internal stage to a human-readable message
            $stageMessages = [
                'pending' => 'Your tender is queued and will begin processing shortly...',
                'classifying' => 'Detecting tender category...',
                'ocr' => 'Extracting text from your document...',
                'chunking' => 'Breaking the document into semantic sections...',
                'summarizing' => 'Generating fast-track summary...',
                'analyzing' => 'Running deep BOQ extraction and risk analysis...',
                'extracting_boq' => 'Identifying Bill of Quantities items...',
                'cost_estimation' => 'Calculating cost estimations and matching suppliers...',
                'failed' => 'Processing encountered an error. Please re-upload the document.',
            ];

            $stage = ($pipelineStatus === 'failed' || $processingStatus === 'failed') ? 'failed' : ($pipelineStatus ?? $processingStatus ?? 'pending');
            $message = $stageMessages[$stage] ?? 'Processing your tender — this may take a few minutes for large documents...';

            return response()->json([
                'status' => $processingStatus === 'failed' ? 'failed' : 'processing',
                'pipeline_stage' => $stage,
                'tender_id' => $tender->id,
                'tender_name' => $tender->tender_name,
                'assistant_message' => $message,
                'tender' => $tender,
            ], 200);
        }

        // ── Completed ──────────────────────────────────────────────────────
        $tenderData = $this->enrichTenderData($tender);

        return response()->json([
            'status' => 'completed',
            'tender' => $tenderData,
            'assistant_message' => 'Deep extraction and cost estimation complete! Here is the full analysis.',
        ]);
    }
}

