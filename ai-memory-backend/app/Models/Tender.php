<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

use Illuminate\Database\Eloquent\SoftDeletes;

class Tender extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'user_id',
        'conversation_id',
        'parent_tender_id',
        'tender_name',
        'file_path',
        'file_hash',
        'processing_status',
        'extraction_source',
        'extraction_warnings',
        'financial_requirements',
        'project_location',
        'tender_summary',
        'risk_flags',
        'tender_text',
        'created_by',
        'updated_by',
        'summary_confidence',
        'risk_confidence',
        'pipeline_status',
        'total_pages',
        'processed_pages',
        'is_bidder_to_quote',
        'tender_category',
        'confidence_score',
        'tender_eligibility',
        'tender_compliance',
        'tender_commercial_analysis',
        'tender_bid_intelligence',
        'tender_hidden_risks',
        'tender_finance_readiness',
    ];

    protected $casts = [
        'risk_flags'             => 'array',
        'extraction_warnings'    => 'array',
        'financial_requirements' => 'array',
        'is_bidder_to_quote'     => 'boolean',
        'tender_eligibility'         => 'array',
        'tender_compliance'          => 'array',
        'tender_commercial_analysis' => 'array',
        'tender_bid_intelligence'    => 'array',
        'tender_hidden_risks'        => 'array',
        'tender_finance_readiness'   => 'array',
    ];

    protected $hidden = [
        'tender_text',
    ];

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function conversation()
    {
        return $this->belongsTo(Conversation::class);
    }

    public function parentTender()
    {
        return $this->belongsTo(Tender::class, 'parent_tender_id');
    }

    public function getResolvedId()
    {
        return $this->parent_tender_id ?? $this->id;
    }

    public function boqItems()
    {
        return $this->hasMany(BoqItem::class);
    }

    public function tenderPages()
    {
        return $this->hasMany(TenderPage::class);
    }

    public function semanticChunks()
    {
        return $this->hasMany(SemanticChunk::class);
    }
}
