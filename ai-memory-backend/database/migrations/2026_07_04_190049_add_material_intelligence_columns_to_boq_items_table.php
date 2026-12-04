<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('boq_items', function (Blueprint $table) {
            $table->string('item_category')->nullable();
            $table->text('oem_mapping')->nullable();
            $table->jsonb('alternative_products')->nullable();
            $table->text('material_intelligence')->nullable();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('boq_items', function (Blueprint $table) {
            $table->dropColumn(['item_category', 'oem_mapping', 'alternative_products', 'material_intelligence']);
        });
    }
};
