<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Subcontractor extends Model
{
    use SoftDeletes;

    protected $table = 'subcontractors';

    protected $fillable = [
        'company_name',
        'work_categories',
        'service_areas',
        'experience_years',
        'contact_name',
        'contact_email',
        'contact_phone',
        'min_project_value',
        'max_project_value',
        'previous_projects',
        'capacity_status',
        'rating'
    ];

    protected $casts = [
        'work_categories' => 'array',
        'service_areas' => 'array',
        'previous_projects' => 'array',
        'min_project_value' => 'decimal:2',
        'max_project_value' => 'decimal:2',
        'rating' => 'decimal:2'
    ];
}
