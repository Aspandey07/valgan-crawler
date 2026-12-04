<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tenders', function (Blueprint $table) {
            // Track processing lifecycle: pending → completed | failed
            // This allows safe retries: only 'completed' records are treated as valid duplicates
            $table->string('processing_status', 20)->default('pending')->after('file_hash');
        });
    }

    public function down(): void
    {
        Schema::table('tenders', function (Blueprint $table) {
            $table->dropColumn('processing_status');
        });
    }
};
