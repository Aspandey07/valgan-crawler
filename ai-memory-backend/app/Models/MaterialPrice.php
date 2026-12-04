<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MaterialPrice extends Model
{
    use \Illuminate\Database\Eloquent\SoftDeletes;

    protected $fillable = [
        'material_name',
        'city',
        'price',
        'unit',
        'source',
        'meta',
        'created_by'
    ];

    protected $casts = [
        'meta' => 'array',
        'price' => 'decimal:2',
    ];
}
