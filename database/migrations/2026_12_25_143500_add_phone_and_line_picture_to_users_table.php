<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (!Schema::hasColumn('users', 'phone')) {
                $table->string('phone', 100)->nullable()->after('department_id');
            }
            if (!Schema::hasColumn('users', 'line_picture_url')) {
                $table->string('line_picture_url', 500)->nullable()->after('line_display_name');
            }
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $cols = [];
            if (Schema::hasColumn('users', 'phone')) {
                $cols[] = 'phone';
            }
            if (Schema::hasColumn('users', 'line_picture_url')) {
                $cols[] = 'line_picture_url';
            }
            if (!empty($cols)) {
                $table->dropColumn($cols);
            }
        });
    }
};
