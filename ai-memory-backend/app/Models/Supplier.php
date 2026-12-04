<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Supplier extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'supplier_name',
        'material_type',
        'city',
        'price',
        'delivery_time_days',
        'contact_person',
        'contact_phone',
        'contact_email',
        'address'
    ];

    protected $casts = [
        'price' => 'decimal:2',
        'delivery_time_days' => 'integer',
    ];
}
