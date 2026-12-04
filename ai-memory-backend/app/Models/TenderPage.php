<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class TenderPage extends Model
{
    protected $fillable = [
        'tender_id',
        'page_number',
        'page_type',
        'contains_table',
        'contains_materials',
        'contains_risk_clause',
        'text_content',
    ];

    public function tender()
    {
        return $this->belongsTo(Tender::class);
    }

    public function semanticChunks()
    {
        return $this->hasMany(SemanticChunk::class);
    }
}
