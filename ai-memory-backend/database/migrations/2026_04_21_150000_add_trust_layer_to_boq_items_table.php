<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('boq_items', function (Blueprint $table) {
            // 'direct' = text in PDF, 'ocr' = from OCR engine, 'ai_inferred' = AI gap analysis
            $table->string('source_type', 30)->default('direct')->after('confidence_score');
            // true when AI inferred this item as likely needed but NOT explicitly in the document
            $table->boolean('is_inferred')->default(false)->after('source_type');
            // Per-item warnings, e.g. ["quantity not found", "unit assumed as bags"]
            $table->json('item_warnings')->nullable()->after('is_inferred');
        });
    }

    public function down(): void
    {
        Schema::table('boq_items', function (Blueprint $table) {
            $table->dropColumn(['source_type', 'is_inferred', 'item_warnings']);
        });
    }
};
