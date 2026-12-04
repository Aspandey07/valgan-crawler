<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\SubcontractOpportunity;
use App\Services\SubcontractorMatchingService;
use Illuminate\Http\Request;

class SubcontractOpportunityController extends Controller
{
    protected $matchingService;

    public function __construct(SubcontractorMatchingService $matchingService)
    {
        $this->matchingService = $matchingService;
    }

    /**
     * Store a newly created opportunity.
     */
    public function store(Request $request)
    {
        $request->validate([
            'tender_id' => 'nullable|exists:tenders,id',
            'title' => 'required|string|max:255',
            'work_type' => 'required|string|max:100',
            'location' => 'required|string|max:100',
            'estimated_value' => 'required|numeric|min:0.01',
            'duration_months' => 'required|integer|min:1',
            'description' => 'nullable|string',
            'status' => 'nullable|string|in:Open,Closed,Awarded'
        ]);

        $opportunity = SubcontractOpportunity::create([
            'tender_id' => $request->tender_id,
            'created_by' => auth()->id() ?: 1, // fallback to 1 for tests/debugs
            'title' => $request->title,
            'work_type' => $request->work_type,
            'location' => $request->location,
            'estimated_value' => $request->estimated_value,
            'duration_months' => $request->duration_months,
            'description' => $request->description,
            'status' => $request->status ?? 'Open'
        ]);

        return response()->json([
            'message' => 'Subcontract opportunity successfully posted.',
            'opportunity' => $opportunity
        ], 201);
    }

    /**
     * Browse subcontract opportunities.
     */
    public function index(Request $request)
    {
        $query = SubcontractOpportunity::query();

        if ($request->has('category')) {
            $query->where('work_type', 'like', '%' . $request->category . '%');
        }

        if ($request->has('location')) {
            $query->where('location', 'like', '%' . $request->location . '%');
        }

        $opportunities = $query->orderBy('created_at', 'desc')->get();

        return response()->json($opportunities);
    }

    /**
     * Get suggested subcontractor matches with breakdown scores.
     */
    public function getMatches($id)
    {
        $opportunity = SubcontractOpportunity::findOrFail($id);

        $matches = $this->matchingService->matchSubcontractors(
            $opportunity->work_type,
            $opportunity->location,
            (float) $opportunity->estimated_value
        );

        return response()->json([
            'opportunity' => $opportunity,
            'matches' => $matches
        ]);
    }
}
