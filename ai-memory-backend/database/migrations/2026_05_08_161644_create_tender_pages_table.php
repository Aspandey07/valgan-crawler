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
        Schema::create('tender_pages', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tender_id')->constrained()->onDelete('cascade');
            $table->integer('page_number');
            $table->string('page_type')->nullable(); // e.g., technical_specification, annexure
            $table->boolean('contains_table')->default(false);
            $table->boolean('contains_materials')->default(false);
            $table->boolean('contains_risk_clause')->default(false);
            $table->longText('text_content')->nullable();
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('tender_pages');
    }
};
