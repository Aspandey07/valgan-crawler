<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Rfq;
use App\Models\RfqItem;
use App\Models\RfqSupplier;
use App\Services\QuoteComparisonService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class RfqController extends Controller
{
    protected $comparisonService;

    public function __construct(QuoteComparisonService $comparisonService)
    {
        $this->comparisonService = $comparisonService;
    }

    /**
     * Store a newly created RFQ.
     */
    public function store(Request $request)
    {
        $request->validate([
            'tender_id' => 'nullable|exists:tenders,id',
            'project_name' => 'required|string|max:255',
            'location' => 'required|string|max:255',
            'deadline' => 'nullable|date',
            'notes' => 'nullable|string',
            'items' => 'required|array|min:1',
            'items.*.product' => 'required|string|max:255',
            'items.*.quantity' => 'required|numeric|min:0.01',
            'items.*.unit' => 'nullable|string|max:50',
            'items.*.boq_item_id' => 'nullable|exists:boq_items,id',
            'suppliers' => 'required|array|min:1',
            'suppliers.*.supplier_name' => 'required|string|max:255',
            'suppliers.*.supplier_id' => 'nullable|exists:suppliers,id',
            'suppliers.*.location' => 'nullable|string|max:255',
            'suppliers.*.matched_oem' => 'nullable|string|max:255',
            'suppliers.*.rating' => 'nullable|numeric|between:0,5',
        ]);

        try {
            DB::beginTransaction();

            $rfq = Rfq::create([
                'tender_id' => $request->tender_id,
                'project_name' => $request->project_name,
                'location' => $request->location,
                'deadline' => $request->deadline,
                'notes' => $request->notes,
                'status' => 'Sent', // Starts as Sent upon dispatch
                'created_by' => auth()->id() ?: 1, // Fallback to 1 for tests/debugs
            ]);

            foreach ($request->items as $item) {
                RfqItem::create([
                    'rfq_id' => $rfq->id,
                    'boq_item_id' => $item['boq_item_id'] ?? null,
                    'product' => $item['product'],
                    'quantity' => $item['quantity'],
                    'unit' => $item['unit'] ?? null,
                ]);
            }

            foreach ($request->suppliers as $supp) {
                RfqSupplier::create([
                    'rfq_id' => $rfq->id,
                    'supplier_id' => $supp['supplier_id'] ?? null,
                    'supplier_name' => $supp['supplier_name'],
                    'location' => $supp['location'] ?? null,
                    'matched_oem' => $supp['matched_oem'] ?? null,
                    'rating' => $supp['rating'] ?? null,
                    'status' => 'Sent',
                    'sent_at' => now(),
                ]);
            }

            DB::commit();

            return response()->json([
                'message' => 'RFQ successfully created and dispatched to suppliers.',
                'rfq' => $rfq->load(['items', 'suppliers']),
            ], 201);

        } catch (\Exception $e) {
            DB::rollBack();
            Log::error("Failed to create RFQ: " . $e->getMessage());
            return response()->json(['error' => 'An error occurred during RFQ creation.'], 500);
        }
    }

    /**
     * Display a listing of RFQs.
     */
    public function index(Request $request)
    {
        $query = Rfq::withCount(['items', 'suppliers']);
        if ($request->has('tender_id')) {
            $query->where('tender_id', $request->tender_id);
        }
        $rfqs = $query->orderBy('created_at', 'desc')->get();
        return response()->json($rfqs);
    }

    /**
     * Display details of a specific RFQ.
     */
    public function show($id)
    {
        $rfq = Rfq::with(['items', 'suppliers.quote'])->findOrFail($id);
        return response()->json($rfq);
    }

    /**
     * Run quote comparison engine for an RFQ.
     */
    public function getComparison($id)
    {
        $comparison = $this->comparisonService->compareQuotes((int) $id);
        return response()->json($comparison);
    }

    /**
     * Award the RFQ to a specific supplier.
     */
    public function award(Request $request, $id)
    {
        $request->validate([
            'rfq_supplier_id' => 'required|exists:rfq_suppliers,id',
        ]);

        try {
            DB::beginTransaction();

            $rfq = Rfq::findOrFail($id);
            $rfq->update(['status' => 'Closed']);

            // Update statuses of the suppliers
            RfqSupplier::where('rfq_id', $id)->update(['status' => 'Rejected']);
            RfqSupplier::where('id', $request->rfq_supplier_id)->update(['status' => 'Accepted']);

            DB::commit();

            return response()->json([
                'message' => 'RFQ successfully awarded and closed.',
                'rfq' => $rfq->load(['items', 'suppliers.quote']),
            ]);

        } catch (\Exception $e) {
            DB::rollBack();
            Log::error("Failed to award RFQ: " . $e->getMessage());
            return response()->json(['error' => 'An error occurred while awarding RFQ.'], 500);
        }
    }
}
