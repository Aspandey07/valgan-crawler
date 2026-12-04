<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Subcontractor;
use Illuminate\Http\Request;

class SubcontractorController extends Controller
{
    /**
     * Store a newly created subcontractor profile.
     */
    public function store(Request $request)
    {
        $request->validate([
            'company_name' => 'required|string|max:255',
            'work_categories' => 'required|array|min:1',
            'work_categories.*' => 'string|max:100',
            'service_areas' => 'required|array|min:1',
            'service_areas.*' => 'string|max:100',
            'experience_years' => 'required|integer|min:0',
            'contact_name' => 'required|string|max:255',
            'contact_email' => 'required|email|max:255',
            'contact_phone' => 'required|string|max:50',
            'min_project_value' => 'nullable|numeric|min:0',
            'max_project_value' => 'nullable|numeric|min:0',
            'previous_projects' => 'nullable|array',
            'capacity_status' => 'nullable|string|in:Available,Busy',
            'rating' => 'nullable|numeric|between:0,5'
        ]);

        $subcontractor = Subcontractor::create($request->all());

        return response()->json([
            'message' => 'Subcontractor profile successfully created.',
            'subcontractor' => $subcontractor
        ], 201);
    }

    /**
     * Display a listing of subcontractors.
     */
    public function index(Request $request)
    {
        $query = Subcontractor::query();

        if ($request->has('category')) {
            $cat = strtolower($request->category);
            $query->whereRaw('LOWER(work_categories::text) LIKE ?', ["%{$cat}%"]);
        }

        if ($request->has('location')) {
            $loc = strtolower($request->location);
            $query->whereRaw('LOWER(service_areas::text) LIKE ?', ["%{$loc}%"]);
        }

        $subcontractors = $query->orderBy('rating', 'desc')->get();

        return response()->json($subcontractors);
    }
}
