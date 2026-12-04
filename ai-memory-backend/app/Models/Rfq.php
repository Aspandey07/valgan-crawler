<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Rfq extends Model
{
    use SoftDeletes;

    protected $table = 'rfqs';

    protected $fillable = [
        'tender_id',
        'project_name',
        'location',
        'deadline',
        'status',
        'created_by',
        'notes'
    ];

    protected $casts = [
        'deadline' => 'datetime',
    ];

    public function tender()
    {
        return $this->belongsTo(Tender::class, 'tender_id');
    }

    public function items()
    {
        return $this->hasMany(RfqItem::class, 'rfq_id');
    }

    public function suppliers()
    {
        return $this->hasMany(RfqSupplier::class, 'rfq_id');
    }

    public function creator()
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
