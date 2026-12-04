<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class SubcontractOpportunity extends Model
{
    use SoftDeletes;

    protected $table = 'subcontract_opportunities';

    protected $fillable = [
        'tender_id',
        'created_by',
        'title',
        'work_type',
        'location',
        'estimated_value',
        'duration_months',
        'description',
        'status'
    ];

    protected $casts = [
        'estimated_value' => 'decimal:2',
        'duration_months' => 'integer'
    ];

    public function tender()
    {
        return $this->belongsTo(Tender::class, 'tender_id');
    }

    public function creator()
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
