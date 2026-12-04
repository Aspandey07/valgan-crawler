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
          DB::statement('CREATE EXTENSION IF NOT EXISTS vector');
        Schema::create('messages', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('conversation_id')->index();
            $table->unsignedBigInteger('user_id')->index();
            $table->smallInteger('role');
            $table->text('content');
            $table->integer('token_count')->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->foreign('conversation_id')
                  ->references('id')->on('conversations')
                  ->onDelete('cascade');
            $table->foreign('user_id')
                  ->references('id')->on('users')
                  ->onDelete('cascade');
        });
         DB::statement('ALTER TABLE messages ADD COLUMN embedding vector(1536)');
         DB::statement("
            CREATE INDEX messages_embedding_idx
            ON messages
            USING ivfflat (embedding vector_cosine_ops)
            WITH (lists = 100)
        ");
        DB::statement('ANALYZE messages');
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('messages');
    }
};
