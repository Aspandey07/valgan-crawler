<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class BoqItemSupplier extends Model
{
    use SoftDeletes;

    protected $table = 'boq_item_suppliers';

    protected $fillable = [
        'boq_item_id',
        'supplier_name',
        'score',
        'location',
        'matched_oem',
        'sources',
        'phone',
        'website',
        'rating',
        'years_in_business'
    ];

    protected $casts = [
        'sources' => 'array',
        'score' => 'integer',
    ];

    public function boqItem()
    {
        return $this->belongsTo(BoqItem::class, 'boq_item_id');
    }
}
