<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('tenders', function (Blueprint $table) {
            $table->jsonb('tender_eligibility')->nullable();
            $table->jsonb('tender_compliance')->nullable();
            $table->jsonb('tender_commercial_analysis')->nullable();
            $table->jsonb('tender_bid_intelligence')->nullable();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('tenders', function (Blueprint $table) {
            $table->dropColumn([
                'tender_eligibility',
                'tender_compliance',
                'tender_commercial_analysis',
                'tender_bid_intelligence',
            ]);
        });
    }
};
