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
        Schema::table('discharge_followups', function (Blueprint $table) {
            $table->date('admit_date')->nullable()->after('diagnosis');
            $table->unsignedSmallInteger('los_days')->nullable()->after('discharge_date');
            $table->text('admit_reason')->nullable()->after('diagnosis');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('discharge_followups', function (Blueprint $table) {
            $table->dropColumn(['admit_date', 'los_days', 'admit_reason']);
        });
    }
};
