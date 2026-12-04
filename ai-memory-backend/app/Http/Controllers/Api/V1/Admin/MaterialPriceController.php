<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Models\MaterialPrice;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Facades\Log;
use Spatie\SimpleExcel\SimpleExcelReader;
use Spatie\SimpleExcel\SimpleExcelWriter;

class MaterialPriceController extends Controller
{
    /**
     * Display a listing of the resource.
     */
    public function index(Request $request)
    {
        $perPage = $request->input('per_page', 15);
        $materialPrices = MaterialPrice::paginate($perPage);
        return response()->json($materialPrices, 200);
    }

    /**
     * Store a newly created resource in storage.
     */
    public function store(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'material_name' => 'required|string|max:255',
            'city' => 'nullable|string|max:255',
            'price' => 'nullable|numeric',
            'unit' => 'nullable|string|max:255',
            'source' => 'nullable|string|max:255',
            'meta' => 'nullable|array',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => $validator->errors()->first(),
                'errors' => $validator->errors()
            ], 422);
        }

        $data = $request->all();
        $data['created_by'] = auth()->id() ?? 1;

        $materialPrice = MaterialPrice::create($data);

        return response()->json([
            'message' => 'Material price created successfully',
            'data' => $materialPrice
        ], 201);
    }

    /**
     * Display the specified resource.
     */
    public function show($id)
    {
        $materialPrice = MaterialPrice::find($id);

        if (!$materialPrice) {
            return response()->json(['message' => 'Material price not found'], 404);
        }

        return response()->json(['data' => $materialPrice], 200);
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(Request $request, $id)
    {
        $materialPrice = MaterialPrice::find($id);

        if (!$materialPrice) {
            return response()->json(['message' => 'Material price not found'], 404);
        }

        $validator = Validator::make($request->all(), [
            'material_name' => 'sometimes|required|string|max:255',
            'city' => 'nullable|string|max:255',
            'price' => 'nullable|numeric',
            'unit' => 'nullable|string|max:255',
            'source' => 'nullable|string|max:255',
            'meta' => 'nullable|array',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => $validator->errors()->first(),
                'errors' => $validator->errors()
            ], 422);
        }

        $materialPrice->update($request->all());

        return response()->json([
            'message' => 'Material price updated successfully',
            'data' => $materialPrice
        ], 200);
    }

    /**
     * Remove the specified resource from storage.
     */
    public function destroy($id)
    {
        $materialPrice = MaterialPrice::find($id);

        if (!$materialPrice) {
            return response()->json(['message' => 'Material price not found'], 404);
        }

        $materialPrice->delete();

        return response()->json(['message' => 'Material price deleted successfully'], 200);
    }

    /**
     * Upload and process a CSV/Excel file of material prices.
     */
    public function upload(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'file' => 'required|file|mimes:csv,txt,xlsx,xls|max:10240', // Max 10MB
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => $validator->errors()->first(),
                'errors' => $validator->errors()
            ], 422);
        }

        $file = $request->file('file');
        $extension = $file->getClientOriginalExtension();
        $tempPath = $file->storeAs('temp', 'material_prices_' . time() . '.' . $extension);
        $absolutePath = Storage::path($tempPath);

        try {
            Log::info("Starting Material Price upload processing", ['file' => $absolutePath]);
            $reader = SimpleExcelReader::create($absolutePath);
            
            $inserted = 0;
            $updated = 0;
            $userId = auth()->id() ?? 1; // Fallback to 1 if auth not strict in admin yet

            $reader->getRows()->each(function (array $row) use (&$inserted, &$updated, $userId) {
                // Determine material name. Allow variations of header names
                $materialName = $row['material_name'] ?? $row['Material Name'] ?? $row['Name'] ?? null;
                $city = $row['city'] ?? $row['City'] ?? null;
                
                if (!$materialName) {
                    return; // Skip row if no material name is found
                }

                $price = $row['price'] ?? $row['Price'] ?? 0;
                $unit = $row['unit'] ?? $row['Unit'] ?? null;
                $source = $row['source'] ?? $row['Source'] ?? null;
                
                // Keep the rest of the columns as JSON metadata
                $meta = array_diff_key($row, array_flip([
                    'material_name', 'Material Name', 'Name', 
                    'city', 'City', 
                    'price', 'Price', 
                    'unit', 'Unit', 
                    'source', 'Source'
                ]));

                $existing = MaterialPrice::where('material_name', $materialName)
                    ->where('city', $city)
                    ->first();

                if ($existing) {
                    $existing->update([
                        'price' => $price,
                        'unit' => $unit,
                        'source' => $source,
                        'meta' => empty($meta) ? null : $meta,
                    ]);
                    $updated++;
                } else {
                    MaterialPrice::create([
                        'material_name' => $materialName,
                        'city' => $city,
                        'price' => $price,
                        'unit' => $unit,
                        'source' => $source,
                        'meta' => empty($meta) ? null : $meta,
                        'created_by' => $userId,
                    ]);
                    $inserted++;
                }
            });

            // Clean up temp file
            Storage::delete($tempPath);
            Log::info("Material Price processing completed", ['inserted' => $inserted, 'updated' => $updated]);

            return response()->json([
                'message' => 'Material prices processed successfully',
                'data' => [
                    'inserted' => $inserted,
                    'updated' => $updated,
                    'total_processed' => $inserted + $updated
                ]
            ], 200);

        } catch (\Exception $e) {
            // Clean up temp file on failure
            Storage::delete($tempPath);
            Log::error("Material Price upload failed", ['error' => $e->getMessage()]);

            return response()->json([
                'message' => 'Failed to process file: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Download a sample CSV file for the user to fill out.
     */
    public function downloadSample(Request $request)
    {
        $fileName = 'material_prices_sample.csv';
        $writer = SimpleExcelWriter::streamDownload($fileName);
        
        // Add headers and a sample row
        $writer->addRow([
            'material_name' => 'Cement - Grade 43',
            'city' => 'Mumbai',
            'price' => '350.50',
            'unit' => 'Bag (50kg)',
            'source' => 'Local Vendor',
            'custom_meta_field' => 'Any extra columns are saved in meta'
        ]);
        
        $writer->addRow([
            'material_name' => 'Steel Rebar 10mm',
            'city' => 'Delhi',
            'price' => '65.20',
            'unit' => 'Kg',
            'source' => 'Wholesale Market',
            'custom_meta_field' => 'TMT standard'
        ]);

        return $writer->toBrowser();
    }
}
