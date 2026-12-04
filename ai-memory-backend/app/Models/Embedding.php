<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

use Illuminate\Database\Eloquent\SoftDeletes;

class Embedding extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'entity_type',
        'entity_id',
        'content',
        'embedding',
        'created_by',
        'updated_by',
    ];
}
