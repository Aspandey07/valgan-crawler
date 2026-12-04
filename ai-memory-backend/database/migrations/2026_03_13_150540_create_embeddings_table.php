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
        \Illuminate\Support\Facades\DB::statement('CREATE EXTENSION IF NOT EXISTS vector');
        
        Schema::create('embeddings', function (Blueprint $table) {
            $table->id();
            $table->enum('entity_type', ['tender', 'boq_item', 'supplier', 'material_price', 'message']);
            $table->unsignedBigInteger('entity_id');
            $table->text('content');
            $table->unsignedBigInteger('created_by')->nullable();
            $table->unsignedBigInteger('updated_by')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['entity_type', 'entity_id']);
        });

        \Illuminate\Support\Facades\DB::statement('ALTER TABLE embeddings ADD COLUMN embedding vector(1536)');
        \Illuminate\Support\Facades\DB::statement("
            CREATE INDEX embeddings_embedding_idx
            ON embeddings
            USING ivfflat (embedding vector_cosine_ops)
            WITH (lists = 100)
        ");
        \Illuminate\Support\Facades\DB::statement('ANALYZE embeddings');
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('embeddings');
    }
};
