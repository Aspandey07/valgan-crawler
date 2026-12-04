<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('semantic_chunks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tender_id')->constrained()->onDelete('cascade');
            $table->foreignId('tender_page_id')->nullable()->constrained('tender_pages')->onDelete('cascade');
            $table->string('chunk_type')->nullable(); // clause, specification_block, scope_description
            $table->longText('content');
            $table->timestamps();
        });
        DB::statement('ALTER TABLE semantic_chunks ADD COLUMN embedding vector(3072)');
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('semantic_chunks');
    }
};
