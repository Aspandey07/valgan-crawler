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
        \Illuminate\Support\Facades\DB::statement("DROP INDEX IF EXISTS semantic_chunks_embedding_idx");
        \Illuminate\Support\Facades\DB::statement("CREATE INDEX semantic_chunks_embedding_idx ON semantic_chunks USING hnsw (embedding vector_cosine_ops)");
    }

    public function down(): void
    {
        \Illuminate\Support\Facades\DB::statement("DROP INDEX IF EXISTS semantic_chunks_embedding_idx");
        \Illuminate\Support\Facades\DB::statement("CREATE INDEX semantic_chunks_embedding_idx ON semantic_chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100)");
    }
};
