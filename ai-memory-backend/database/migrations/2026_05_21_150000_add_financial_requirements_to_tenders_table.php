<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Add financial_requirements JSON column to store EMD, Tender Fee,
     * Security Deposit, Performance Guarantee, and similar financial
     * metadata that must NOT be treated as BOQ procurement items.
     */
    public function up(): void
    {
        Schema::table('tenders', function (Blueprint $table) {
            $table->jsonb('financial_requirements')->nullable()->after('extraction_warnings');
        });
    }

    public function down(): void
    {
        Schema::table('tenders', function (Blueprint $table) {
            $table->dropColumn('financial_requirements');
        });
    }
};
