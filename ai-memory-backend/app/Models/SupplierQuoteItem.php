<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SupplierQuoteItem extends Model
{
    protected $table = 'supplier_quote_items';

    protected $fillable = [
        'supplier_quote_id',
        'rfq_item_id',
        'unit_price'
    ];

    protected $casts = [
        'unit_price' => 'decimal:2',
    ];

    public function quote()
    {
        return $this->belongsTo(SupplierQuote::class, 'supplier_quote_id');
    }

    public function rfqItem()
    {
        return $this->belongsTo(RfqItem::class, 'rfq_item_id');
    }
}
