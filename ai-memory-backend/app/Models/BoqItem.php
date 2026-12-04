<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

use Illuminate\Database\Eloquent\SoftDeletes;

class BoqItem extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'tender_id',
        'item_name',
        'description',
        'unit',
        'quantity',
        'location',
        'item_type',
        'primary_keyword',
        'material_id',
        'secondary_materials',
        'benchmark_price',
        'estimated_price_min',
        'estimated_price_max',
        'is_approximate',
        'source_type',
        'is_inferred',
        'item_warnings',
        'created_by',
        'updated_by',
        'confidence_score',
        'reason',
        'item_category',
        'oem_mapping',
        'alternative_products',
        'material_intelligence',
        'normalized_product',
        'pricing_intelligence',
    ];

    protected $casts = [
        'secondary_materials' => 'array',
        'item_warnings'       => 'array',
        'benchmark_price'     => 'decimal:2',
        'estimated_price_min' => 'decimal:2',
        'estimated_price_max' => 'decimal:2',
        'is_approximate'      => 'boolean',
        'is_inferred'         => 'boolean',
        'alternative_products' => 'array',
        'normalized_product'  => 'array',
        'pricing_intelligence' => 'array',
    ];

    public function supplierMatches()
    {
        return $this->hasMany(BoqItemSupplier::class, 'boq_item_id');
    }

    public function materialPrice()
    {
        return $this->belongsTo(MaterialPrice::class, 'material_id');
    }

    public function tender()
    {
        return $this->belongsTo(Tender::class);
    }
}
