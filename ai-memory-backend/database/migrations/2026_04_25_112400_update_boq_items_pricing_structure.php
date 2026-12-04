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
        Schema::table('boq_items', function (Blueprint $table) {
            $table->dropColumn('confidence_score');
            $table->decimal('benchmark_price', 15, 2)->nullable();
            $table->decimal('estimated_price_min', 15, 2)->nullable();
            $table->decimal('estimated_price_max', 15, 2)->nullable();
            $table->boolean('is_approximate')->default(false);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('boq_items', function (Blueprint $table) {
            $table->decimal('confidence_score', 8, 2)->nullable();
            $table->dropColumn([
                'benchmark_price',
                'estimated_price_min',
                'estimated_price_max',
                'is_approximate'
            ]);
        });
    }
};
