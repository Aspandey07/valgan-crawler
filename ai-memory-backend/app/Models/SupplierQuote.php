<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SupplierQuote extends Model
{
    protected $table = 'supplier_quotes';

    protected $fillable = [
        'rfq_supplier_id',
        'delivery_days',
        'notes',
        'attachments'
    ];

    protected $casts = [
        'attachments' => 'array',
        'delivery_days' => 'integer'
    ];

    public function rfqSupplier()
    {
        return $this->belongsTo(RfqSupplier::class, 'rfq_supplier_id');
    }

    public function quoteItems()
    {
        return $this->hasMany(SupplierQuoteItem::class, 'supplier_quote_id');
    }
}
