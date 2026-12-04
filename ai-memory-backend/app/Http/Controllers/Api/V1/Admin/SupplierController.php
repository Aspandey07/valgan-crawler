<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Models\Supplier;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Facades\Log;
use Spatie\SimpleExcel\SimpleExcelReader;
use Spatie\SimpleExcel\SimpleExcelWriter;

class SupplierController extends Controller
{
    /**
     * Display a listing of the resource.
     */
    public function index(Request $request)
    {
        $perPage = $request->input('per_page', 15);
        $suppliers = Supplier::paginate($perPage);
        return response()->json($suppliers, 200);
    }

    /**
     * Store a newly created resource in storage.
     */
    public function store(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'supplier_name' => 'required|string|max:255',
            'material_type' => 'nullable|string|max:255',
            'city' => 'nullable|string|max:255',
            'price' => 'nullable|numeric',
            'delivery_time_days' => 'nullable|integer',
            'contact_person' => 'nullable|string|max:255',
            'contact_phone' => 'nullable|string|max:255',
            'contact_email' => 'nullable|email|max:255',
            'address' => 'nullable|string',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => $validator->errors()->first(),
                'errors' => $validator->errors()
            ], 422);
        }

        $supplier = Supplier::create($request->all());

        return response()->json([
            'message' => 'Supplier created successfully',
            'data' => $supplier
        ], 201);
    }

    /**
     * Display the specified resource.
     */
    public function show($id)
    {
        $supplier = Supplier::find($id);

        if (!$supplier) {
            return response()->json(['message' => 'Supplier not found'], 404);
        }

        return response()->json(['data' => $supplier], 200);
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(Request $request, $id)
    {
        $supplier = Supplier::find($id);

        if (!$supplier) {
            return response()->json(['message' => 'Supplier not found'], 404);
        }

        $validator = Validator::make($request->all(), [
            'supplier_name' => 'sometimes|required|string|max:255',
            'material_type' => 'nullable|string|max:255',
            'city' => 'nullable|string|max:255',
            'price' => 'nullable|numeric',
            'delivery_time_days' => 'nullable|integer',
            'contact_person' => 'nullable|string|max:255',
            'contact_phone' => 'nullable|string|max:255',
            'contact_email' => 'nullable|email|max:255',
            'address' => 'nullable|string',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => $validator->errors()->first(),
                'errors' => $validator->errors()
            ], 422);
        }

        $supplier->update($request->all());

        return response()->json([
            'message' => 'Supplier updated successfully',
            'data' => $supplier
        ], 200);
    }

    /**
     * Remove the specified resource from storage.
     */
    public function destroy($id)
    {
        $supplier = Supplier::find($id);

        if (!$supplier) {
            return response()->json(['message' => 'Supplier not found'], 404);
        }

        $supplier->delete();

        return response()->json(['message' => 'Supplier deleted successfully'], 200);
    }

    /**
     * Upload and process a CSV/Excel file of suppliers.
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
        $tempPath = $file->storeAs('temp', 'suppliers_' . time() . '.' . $extension);
        $absolutePath = Storage::path($tempPath);

        try {
            Log::info("Starting Supplier upload processing", ['file' => $absolutePath]);
            $reader = SimpleExcelReader::create($absolutePath);
            
            $inserted = 0;
            $updated = 0;

            $reader->getRows()->each(function (array $row) use (&$inserted, &$updated) {
                $supplierName = $row['supplier_name'] ?? $row['Supplier Name'] ?? $row['Name'] ?? null;
                $materialType = $row['material_type'] ?? $row['Material Type'] ?? $row['Type'] ?? null;
                $contactEmail = $row['contact_email'] ?? $row['Contact Email'] ?? $row['Email'] ?? null;
                
                if (!$supplierName) {
                    return; // Skip row if no supplier name is found
                }

                $city = $row['city'] ?? $row['City'] ?? null;
                $price = $row['price'] ?? $row['Price'] ?? null;
                $deliveryTime = $row['delivery_time_days'] ?? $row['Delivery Time Days'] ?? $row['Delivery Time'] ?? null;
                $contactPerson = $row['contact_person'] ?? $row['Contact Person'] ?? $row['Person'] ?? null;
                $contactPhone = $row['contact_phone'] ?? $row['Contact Phone'] ?? $row['Phone'] ?? null;
                $address = $row['address'] ?? $row['Address'] ?? null;

                // Unique based on user constraint: material_type and contact_email
                $existing = null;
                if ($materialType && $contactEmail) {
                    $existing = Supplier::where('material_type', $materialType)
                        ->where('contact_email', $contactEmail)
                        ->first();
                }

                if ($existing) {
                    $existing->update([
                        'supplier_name' => $supplierName, // update name just in case
                        'city' => $city,
                        'price' => is_numeric($price) ? $price : null,
                        'delivery_time_days' => is_numeric($deliveryTime) ? $deliveryTime : null,
                        'contact_person' => $contactPerson,
                        'contact_phone' => $contactPhone,
                        'address' => $address,
                    ]);
                    $updated++;
                } else {
                    Supplier::create([
                        'supplier_name' => $supplierName,
                        'material_type' => $materialType,
                        'city' => $city,
                        'price' => is_numeric($price) ? $price : null,
                        'delivery_time_days' => is_numeric($deliveryTime) ? $deliveryTime : null,
                        'contact_person' => $contactPerson,
                        'contact_phone' => $contactPhone,
                        'contact_email' => $contactEmail,
                        'address' => $address,
                    ]);
                    $inserted++;
                }
            });

            // Clean up temp file
            Storage::delete($tempPath);
            Log::info("Supplier processing completed", ['inserted' => $inserted, 'updated' => $updated]);

            return response()->json([
                'message' => 'Suppliers processed successfully',
                'data' => [
                    'inserted' => $inserted,
                    'updated' => $updated,
                    'total_processed' => $inserted + $updated
                ]
            ], 200);

        } catch (\Exception $e) {
            Storage::delete($tempPath);
            Log::error("Supplier upload failed", ['error' => $e->getMessage()]);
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
        $fileName = 'suppliers_sample.csv';
        $writer = SimpleExcelWriter::streamDownload($fileName);
        
        $writer->addRow([
            'supplier_name' => 'ABC Materials',
            'material_type' => 'Cement',
            'city' => 'Mumbai',
            'price' => '350.50',
            'delivery_time_days' => '3',
            'contact_person' => 'Ravi Kumar',
            'contact_phone' => '9876543210',
            'contact_email' => 'ravi@abcmaterials.com',
            'address' => 'Plot 10, Industrial Estate, Mumbai'
        ]);
        
        $writer->addRow([
            'supplier_name' => 'XYZ Steel Co',
            'material_type' => 'Steel Rebar 10mm',
            'city' => 'Delhi',
            'price' => '65.20',
            'delivery_time_days' => '5',
            'contact_person' => 'Amit Singh',
            'contact_phone' => '8765432109',
            'contact_email' => 'amit@xyzsteel.com',
            'address' => 'Block 4, Heavy Industrial Zone, Delhi'
        ]);

        return $writer->toBrowser();
    }
}
