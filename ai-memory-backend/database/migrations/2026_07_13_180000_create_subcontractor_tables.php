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
        Schema::create('subcontractors', function (Blueprint $table) {
            $table->id();
            $table->string('company_name');
            $table->jsonb('work_categories'); // e.g. ["Civil", "Electrical", "HVAC", "Plumbing", "Interior"]
            $table->jsonb('service_areas'); // e.g. ["Delhi", "Noida", "Bhopal"]
            $table->integer('experience_years');
            $table->string('contact_name');
            $table->string('contact_email');
            $table->string('contact_phone');
            $table->decimal('min_project_value', 12, 2)->nullable();
            $table->decimal('max_project_value', 12, 2)->nullable();
            $table->jsonb('previous_projects')->nullable();
            $table->string('capacity_status')->default('Available'); // Available, Busy
            $table->decimal('rating', 3, 2)->default(4.00);
            $table->timestamps();
            $table->softDeletes();
        });

        Schema::create('subcontract_opportunities', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tender_id')->nullable()->constrained('tenders')->onDelete('set null');
            $table->foreignId('created_by')->constrained('users')->onDelete('cascade');
            $table->string('title');
            $table->string('work_type'); // e.g. Civil, HVAC, Electrical
            $table->string('location');
            $table->decimal('estimated_value', 12, 2);
            $table->integer('duration_months');
            $table->text('description')->nullable();
            $table->string('status')->default('Open'); // Open, Closed, Awarded
            $table->timestamps();
            $table->softDeletes();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('subcontract_opportunities');
        Schema::dropIfExists('subcontractors');
    }
};
