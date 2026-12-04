<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class RfqItem extends Model
{
    protected $table = 'rfq_items';

    protected $fillable = [
        'rfq_id',
        'boq_item_id',
        'product',
        'quantity',
        'unit'
    ];

    protected $casts = [
        'quantity' => 'decimal:2',
    ];

    public function rfq()
    {
        return $this->belongsTo(Rfq::class, 'rfq_id');
    }

    public function boqItem()
    {
        return $this->belongsTo(BoqItem::class, 'boq_item_id');
    }
}
