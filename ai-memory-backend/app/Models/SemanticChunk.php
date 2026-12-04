<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SemanticChunk extends Model
{
    protected $fillable = [
        'tender_id',
        'tender_page_id',
        'chunk_type',
        'content',
        'ai_summary',
        'embedding',
    ];

    public function tender()
    {
        return $this->belongsTo(Tender::class);
    }

    public function tenderPage()
    {
        return $this->belongsTo(TenderPage::class);
    }
}
