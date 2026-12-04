<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\RfqSupplier;
use App\Models\SupplierQuote;
use App\Models\SupplierQuoteItem;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class SupplierPortalController extends Controller
{
    /**
     * View RFQ details from external supplier perspective.
     */
    public function show($token)
    {
        $rfqSupplier = RfqSupplier::where('access_token', $token)
            ->with(['rfq.items', 'quote.quoteItems'])
            ->firstOrFail();

        // Update status to Viewed on first view
        if ($rfqSupplier->status === 'Sent') {
            $rfqSupplier->update([
                'status' => 'Viewed',
                'viewed_at' => now(),
            ]);
        }

        return response()->json([
            'invitation' => $rfqSupplier,
            'rfq' => $rfqSupplier->rfq,
            'quote' => $rfqSupplier->quote
        ]);
    }

    /**
     * Accept the RFQ invitation.
     */
    public function accept($token)
    {
        $rfqSupplier = RfqSupplier::where('access_token', $token)->firstOrFail();
        $rfqSupplier->update([
            'status' => 'Accepted',
        ]);

        return response()->json([
            'message' => 'RFQ invitation accepted successfully.',
            'invitation' => $rfqSupplier
        ]);
    }

    /**
     * Submit quote/pricing.
     */
    public function submitQuote(Request $request, $token)
    {
        $rfqSupplier = RfqSupplier::where('access_token', $token)
            ->with(['rfq.items'])
            ->firstOrFail();

        $request->validate([
            'delivery_days' => 'required|integer|min:1',
            'notes' => 'nullable|string',
            'attachments' => 'nullable|array',
            'attachments.*' => 'string',
            'items' => 'required|array|min:1',
            'items.*.rfq_item_id' => 'required|exists:rfq_items,id',
            'items.*.unit_price' => 'required|numeric|min:0.01',
        ]);

        try {
            DB::beginTransaction();

            // Create or update Quote record
            $quote = SupplierQuote::updateOrCreate(
                ['rfq_supplier_id' => $rfqSupplier->id],
                [
                    'delivery_days' => $request->delivery_days,
                    'notes' => $request->notes,
                    'attachments' => $request->attachments ?: [],
                ]
            );

            // Re-create items details
            SupplierQuoteItem::where('supplier_quote_id', $quote->id)->delete();
            foreach ($request->items as $item) {
                SupplierQuoteItem::create([
                    'supplier_quote_id' => $quote->id,
                    'rfq_item_id' => $item['rfq_item_id'],
                    'unit_price' => $item['unit_price'],
                ]);
            }

            // Update invitation status
            $rfqSupplier->update([
                'status' => 'Responded',
                'responded_at' => now(),
            ]);

            DB::commit();

            return response()->json([
                'message' => 'Quote successfully submitted.',
                'quote' => $quote->load('quoteItems')
            ]);

        } catch (\Exception $e) {
            DB::rollBack();
            Log::error("Failed to submit supplier quote: " . $e->getMessage());
            return response()->json(['error' => 'An error occurred while submitting quote.'], 500);
        }
    }
}
