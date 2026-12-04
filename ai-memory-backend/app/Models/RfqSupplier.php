<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class RfqSupplier extends Model
{
    protected $table = 'rfq_suppliers';

    protected $fillable = [
        'rfq_id',
        'supplier_id',
        'supplier_name',
        'location',
        'matched_oem',
        'rating',
        'status',
        'access_token',
        'sent_at',
        'viewed_at',
        'responded_at'
    ];

    protected $casts = [
        'rating' => 'decimal:2',
        'sent_at' => 'datetime',
        'viewed_at' => 'datetime',
        'responded_at' => 'datetime',
    ];

    protected static function boot()
    {
        parent::boot();

        static::creating(function ($model) {
            if (empty($model->access_token)) {
                $model->access_token = (string) Str::uuid();
            }
        });
    }

    public function rfq()
    {
        return $this->belongsTo(Rfq::class, 'rfq_id');
    }

    public function supplier()
    {
        return $this->belongsTo(Supplier::class, 'supplier_id');
    }

    public function quote()
    {
        return $this->hasOne(SupplierQuote::class, 'rfq_supplier_id');
    }
}
