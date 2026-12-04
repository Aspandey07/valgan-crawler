<?php

namespace App\Services;

use App\Models\Message;
use App\Models\Embedding;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class EmbeddingService
{
    public function createEmbedding(Message $message)
    {
        // Sanitize the text to ensure valid UTF-8, stripping malformed byte sequences
        $content = mb_convert_encoding(trim($message->content), 'UTF-8', 'UTF-8');
        
        if (empty($content)) {
            Log::warning('Skipping embedding for empty content', ['message_id' => $message->id]);
            return null;
        }

        Log::info('Calling OpenAI embedding API', ['message_id' => $message->id, 'content_length' => strlen($content)]);

        $response = Http::withHeaders([
            'Authorization' => 'Bearer ' . config('services.openai.key'),
            'Content-Type' => 'application/json',
        ])->timeout(60)->post('https://api.openai.com/v1/embeddings', [
            'model' => 'text-embedding-3-small',  //text-embedding-3-large  Dimensions 3072 High-precision search, enterprise
            'input' => $content,
        ]);

        if ($response->successful()) {
            $embedding = $response->json('data.0.embedding');
            Log::info('Embedding API call successful', ['message_id' => $message->id, 'embedding_size' => count($embedding)]);
            
            $message->update(['embedding' => $embedding]);
            Log::info('Embedding saved to database', ['message_id' => $message->id]);
            
            return $embedding;
        }

        Log::error('Embedding API call failed', [
            'message_id' => $message->id,
            'status' => $response->status(),
            'error' => $response->json()
        ]);

        return null;
    }

    public function findSimilarMessages($conversationId, $userId, $embedding, $limit = 5)
    {
        if (empty($embedding)) {
            Log::warning('Skipping similarity search for empty embedding');
            return collect();
        }

        Log::info('Searching similar messages', [
            'conversation_id' => $conversationId,
            'user_id' => $userId,
            'limit' => $limit
        ]);

        $embeddingStr = '[' . implode(',', $embedding) . ']';
        
        $messages = Message::whereRaw("conversation_id = ? AND user_id = ? AND embedding IS NOT NULL", [$conversationId, $userId])
            ->orderByRaw("embedding <=> ?::vector", [$embeddingStr])
            ->limit($limit)
            ->get();

        Log::info('Similar messages retrieved', ['count' => $messages->count()]);

        return $messages;
    }

    /**
     * Generates embeddings for generic entities by chunking the text and stores them in the embeddings table.
     *
     * @param string $entityType Entity type enum (e.g., 'tender', 'boq_item').
     * @param int $entityId The primary key of the associated entity.
     * @param string $content The raw text to base the embedding on.
     * @param int|null $userId ID of the user triggering the action.
     * @return true|null
     */
    public function createEntityEmbedding($entityType, $entityId, $content, $userId = null)
    {
        // Sanitize the text to ensure valid UTF-8, stripping malformed byte sequences
        $text = mb_convert_encoding(trim($content), 'UTF-8', 'UTF-8');
        
        if (empty($text)) {
            Log::warning("Skipping embedding for empty content on {$entityType} {$entityId}");
            return null;
        }

        $chunkSize = 1500;
        $overlap = 200;
        $textLength = strlen($text);
        
        $chunks = [];
        for ($i = 0; $i < $textLength; $i += ($chunkSize - $overlap)) {
            $chunkText = substr($text, $i, $chunkSize);
            // Sanitize individual chunk directly to prevent substr breaking byte boundaries
            $cleanChunk = mb_convert_encoding(trim($chunkText), 'UTF-8', 'UTF-8');
            if (!empty($cleanChunk)) {
                $chunks[] = $cleanChunk;
            }
        }

        if (empty($chunks)) {
            return null;
        }

        Log::info("Calling OpenAI embedding API for {$entityType} in chunks", ['entity_id' => $entityId, 'chunks_count' => count($chunks)]);

        // Manually sanitize the entire array against bad UTF-8 right before serialization
        $safeChunks = json_decode(json_encode($chunks, JSON_INVALID_UTF8_IGNORE), true);

        // OpenAI supports sending an array of strings to the 'input' parameter for batch embedding
        $response = Http::withHeaders([
            'Authorization' => 'Bearer ' . config('services.openai.key'),
            'Content-Type' => 'application/json',
        ])->timeout(120)->post('https://api.openai.com/v1/embeddings', [
            'model' => 'text-embedding-3-small',
            'input' => $safeChunks,
        ]);

        if ($response->successful()) {
            $data = $response->json('data');
            
            $insertData = [];
            foreach ($data as $index => $item) {
                $embeddingStr = '[' . implode(',', $item['embedding']) . ']';
                
                Embedding::create([
                    'entity_type' => $entityType,
                    'entity_id' => $entityId,
                    'content' => $safeChunks[$index],
                    'embedding' => \Illuminate\Support\Facades\DB::raw("'{$embeddingStr}'::vector"),
                    'created_by' => $userId,
                    'updated_by' => $userId,
                ]);
            }

            Log::info("Embeddings saved to generic database table", ['entity_type' => $entityType, 'entity_id' => $entityId, 'inserted_chunks' => count($data)]);
            
            return true;
        }

        Log::error("Embedding API call failed for {$entityType}", [
            'entity_id' => $entityId,
            'status' => $response->status(),
            'error' => $response->json()
        ]);

        return null;
    }

    /**
     * Finds the closest chunks of text from a previously uploaded Tender based on the user's vector.
     */
    public function findSimilarTenderChunks($tenderId, $embedding, $limit = 3)
    {
        if (empty($embedding)) {
            Log::warning('Skipping tender chunk similarity search for empty embedding');
            return collect();
        }

        $embeddingStr = '[' . implode(',', $embedding) . ']';
        
        $chunks = Embedding::where('entity_type', 'tender')
            ->where('entity_id', $tenderId)
            ->whereNotNull('embedding')
            ->orderByRaw("embedding <=> ?::vector", [$embeddingStr])
            ->limit($limit)
            ->get();

        Log::info('Similar tender chunks retrieved', ['tender_id' => $tenderId, 'count' => $chunks->count()]);

        return $chunks;
    }

    /**
     * Generates embedding for a SemanticChunk and stores it.
     */
    public function generateSemanticChunkEmbedding(\App\Models\SemanticChunk $chunk)
    {
        $content = mb_convert_encoding(trim($chunk->content), 'UTF-8', 'UTF-8');
        
        if (empty($content)) {
            return null;
        }

        $response = Http::withHeaders([
            'Authorization' => 'Bearer ' . config('services.openai.key'),
            'Content-Type' => 'application/json',
        ])->timeout(60)->post('https://api.openai.com/v1/embeddings', [
            'model' => 'text-embedding-3-small',
            'input' => $content,
        ]);

        if ($response->successful()) {
            $embedding = $response->json('data.0.embedding');
            $embeddingStr = '[' . implode(',', $embedding) . ']';
            
            $chunk->update([
                'embedding' => \Illuminate\Support\Facades\DB::raw("'{$embeddingStr}'::vector")
            ]);
            
            return $embedding;
        }

        return null;
    }

    public function generateBatchSemanticChunkEmbeddings(array $chunks)
    {
        if (empty($chunks)) {
            return true;
        }

        $inputs = [];
        $validChunks = [];

        foreach ($chunks as $chunk) {
            // If the chunk has a dense keyword summary, we embed the summary!
            $textToEmbed = $chunk->ai_summary ?: $chunk->content;
            $content = mb_convert_encoding(trim($textToEmbed), 'UTF-8', 'UTF-8');
            if (!empty($content)) {
                $inputs[] = $content;
                $validChunks[] = $chunk;
            }
        }

        if (empty($inputs)) {
            return true;
        }

        $safeInputs = json_decode(json_encode($inputs, JSON_INVALID_UTF8_IGNORE), true);

        $response = Http::withHeaders([
            'Authorization' => 'Bearer ' . config('services.openai.key'),
            'Content-Type' => 'application/json',
        ])->timeout(120)->post('https://api.openai.com/v1/embeddings', [
            'model' => 'text-embedding-3-small',
            'input' => $safeInputs,
        ]);

        if ($response->successful()) {
            $data = $response->json('data');
            
            foreach ($data as $index => $item) {
                $embeddingStr = '[' . implode(',', $item['embedding']) . ']';
                
                $validChunks[$index]->update([
                    'embedding' => \Illuminate\Support\Facades\DB::raw("'{$embeddingStr}'::vector")
                ]);
            }
            
            return true;
        }

        Log::error("Batch Embedding API call failed", [
            'status' => $response->status(),
            'error' => $response->json()
        ]);

        return false;
    }

    /**
     * Generates a vector embedding for a raw query string.
     */
    public function getQueryEmbedding(string $query): ?array
    {
        $content = mb_convert_encoding(trim($query), 'UTF-8', 'UTF-8');
        if (empty($content)) {
            return null;
        }

        $response = Http::withHeaders([
            'Authorization' => 'Bearer ' . config('services.openai.key'),
            'Content-Type' => 'application/json',
        ])->timeout(60)->post('https://api.openai.com/v1/embeddings', [
            'model' => 'text-embedding-3-small',
            'input' => $content,
        ]);

        if ($response->successful()) {
            return $response->json('data.0.embedding');
        }

        Log::error('Query embedding generation failed', [
            'status' => $response->status(),
            'error' => $response->json()
        ]);

        return null;
    }

    /**
     * Finds close semantic chunks of a Tender based on a vector.
     * Uses pgvector and does not restrict the limit so all relevant chunks are retrieved.
     */
    public function findSimilarSemanticChunks($tenderId, $embedding, $limit = null)
    {
        if (empty($embedding)) {
            Log::warning('Skipping semantic chunk similarity search for empty embedding');
            return collect();
        }

        $embeddingStr = '[' . implode(',', $embedding) . ']';
        
        $query = \App\Models\SemanticChunk::where('tender_id', $tenderId)
            ->whereNotNull('embedding')
            ->orderByRaw("embedding <=> ?::vector", [$embeddingStr]);

        if ($limit) {
            $query->limit($limit);
        } else {
            // Retrieve all matching chunks by sorting them by cosine distance
            // We set a extremely high default limit (e.g. 100) or let pgvector pull all matching records.
            // Using 100 is a highly standard practice for safety, or we can just fetch all records.
            $query->limit(100);
        }

        $chunks = $query->get();

        Log::info('Similar semantic chunks retrieved', [
            'tender_id' => $tenderId,
            'count'     => $chunks->count()
        ]);

        return $chunks;
    }
}
