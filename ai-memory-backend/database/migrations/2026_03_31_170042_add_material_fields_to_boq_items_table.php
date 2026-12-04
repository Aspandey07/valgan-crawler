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
            $table->unsignedBigInteger('material_id')->nullable()->after('location');
            $table->json('secondary_materials')->nullable()->after('material_id');
            $table->decimal('confidence_score', 4, 2)->default(0.00)->after('secondary_materials');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('boq_items', function (Blueprint $table) {
            $table->dropColumn(['material_id', 'secondary_materials', 'confidence_score']);
        });
    }
};
