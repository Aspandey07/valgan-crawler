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
        Schema::create('rfqs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tender_id')->nullable()->constrained('tenders')->onDelete('set null');
            $table->string('project_name');
            $table->string('location');
            $table->timestamp('deadline')->nullable();
            $table->string('status')->default('Draft'); // Draft, Sent, Closed
            $table->foreignId('created_by')->constrained('users')->onDelete('cascade');
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->softDeletes();
        });

        Schema::create('rfq_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('rfq_id')->constrained('rfqs')->onDelete('cascade');
            $table->foreignId('boq_item_id')->nullable()->constrained('boq_items')->onDelete('set null');
            $table->string('product');
            $table->decimal('quantity', 12, 2);
            $table->string('unit')->nullable();
            $table->timestamps();
        });

        Schema::create('rfq_suppliers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('rfq_id')->constrained('rfqs')->onDelete('cascade');
            $table->foreignId('supplier_id')->nullable()->constrained('suppliers')->onDelete('set null');
            $table->string('supplier_name');
            $table->string('location')->nullable();
            $table->string('matched_oem')->nullable();
            $table->decimal('rating', 3, 2)->nullable();
            $table->string('status')->default('Sent'); // Sent, Viewed, Responded, Accepted, Rejected
            $table->string('access_token')->unique();
            $table->timestamp('sent_at')->nullable();
            $table->timestamp('viewed_at')->nullable();
            $table->timestamp('responded_at')->nullable();
            $table->timestamps();
        });

        Schema::create('supplier_quotes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('rfq_supplier_id')->constrained('rfq_suppliers')->onDelete('cascade');
            $table->integer('delivery_days');
            $table->text('notes')->nullable();
            $table->jsonb('attachments')->nullable();
            $table->timestamps();
        });

        Schema::create('supplier_quote_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('supplier_quote_id')->constrained('supplier_quotes')->onDelete('cascade');
            $table->foreignId('rfq_item_id')->constrained('rfq_items')->onDelete('cascade');
            $table->decimal('unit_price', 12, 2);
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('supplier_quote_items');
        Schema::dropIfExists('supplier_quotes');
        Schema::dropIfExists('rfq_suppliers');
        Schema::dropIfExists('rfq_items');
        Schema::dropIfExists('rfqs');
    }
};
