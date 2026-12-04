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
        DB::statement('ALTER TABLE semantic_chunks ALTER COLUMN embedding TYPE vector(1536)');
        DB::statement("
            CREATE INDEX semantic_chunks_embedding_idx
            ON semantic_chunks
            USING ivfflat (embedding vector_cosine_ops)
            WITH (lists = 100)
        ");
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        DB::statement('ALTER TABLE semantic_chunks ALTER COLUMN embedding TYPE vector(3072)');
    }
};
