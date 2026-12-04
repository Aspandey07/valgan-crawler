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
            $table->jsonb('normalized_product')->nullable();
            $table->jsonb('pricing_intelligence')->nullable();
        });

        Schema::create('boq_item_suppliers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('boq_item_id')->constrained('boq_items')->onDelete('cascade');
            $table->string('supplier_name');
            $table->integer('score');
            $table->string('location');
            $table->string('matched_oem')->nullable();
            $table->jsonb('sources')->nullable();
            $table->string('phone')->nullable();
            $table->string('website')->nullable();
            $table->string('rating')->nullable();
            $table->string('years_in_business')->nullable();
            $table->timestamps();
            $table->softDeletes();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('boq_item_suppliers');

        Schema::table('boq_items', function (Blueprint $table) {
            $table->dropColumn(['normalized_product', 'pricing_intelligence']);
        });
    }
};
