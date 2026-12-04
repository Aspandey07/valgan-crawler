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
            $table->float('summary_confidence')->nullable();
            $table->float('risk_confidence')->nullable();
            $table->string('pipeline_status')->default('pending'); // processing, completed, failed
            $table->integer('total_pages')->default(0);
            $table->integer('processed_pages')->default(0);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('tenders', function (Blueprint $table) {
            $table->dropColumn(['summary_confidence', 'risk_confidence', 'pipeline_status', 'total_pages', 'processed_pages']);
        });
    }
};
