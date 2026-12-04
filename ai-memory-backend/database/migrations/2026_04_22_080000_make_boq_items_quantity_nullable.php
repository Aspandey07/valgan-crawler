<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('boq_items', function (Blueprint $table) {
            // Allow null quantity — many BOQ items in tenders are lump sum
            // or have no explicit quantity specified
            $table->decimal('quantity', 15, 4)->nullable()->default(null)->change();
        });
    }

    public function down(): void
    {
        Schema::table('boq_items', function (Blueprint $table) {
            $table->decimal('quantity', 15, 4)->default(0)->change();
        });
    }
};
