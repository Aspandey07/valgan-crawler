<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tenders', function (Blueprint $table) {
            // 'direct_pdf' = local parser got clean text, 'ocr_google_doc_ai' = OCR was used
            $table->string('extraction_source', 50)->nullable()->after('file_hash');
            // Document-level warnings, e.g. ["OCR used", "No cost section found"]
            $table->json('extraction_warnings')->nullable()->after('extraction_source');
        });
    }

    public function down(): void
    {
        Schema::table('tenders', function (Blueprint $table) {
            $table->dropColumn(['extraction_source', 'extraction_warnings']);
        });
    }
};
