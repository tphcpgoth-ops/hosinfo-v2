<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. ตารางเก็บค่าตั้งค่าระบบ HOSxP Replicate Server Monitor & LINE OA Alert
        Schema::create('replicate_monitor_settings', function (Blueprint $table) {
            $table->id();
            $table->string('key', 100)->unique();
            $table->longText('value')->nullable();
            $table->timestamps();
        });

        // 2. ตารางบันทึกประวัติเหตุการณ์ Replicate ค้าง / ขาดการเชื่อมต่อ / กลับมาซิงค์ปกติ
        Schema::create('replicate_monitor_events', function (Blueprint $table) {
            $table->id();
            $table->string('event_type', 40)->index(); // alert_lag | alert_offline | recovered | test_alert
            $table->string('overall_status', 30)->index(); // OK | WARNING | CRITICAL | OFFLINE
            $table->integer('ovst_diff')->default(0);
            $table->integer('max_abs_diff')->default(0);
            $table->string('summary_message', 500);
            $table->unsignedInteger('line_sent_count')->default(0);
            $table->json('details')->nullable();
            $table->timestamps();
        });

        $itDeptIds = DB::table('departments')
            ->where('id', 704)
            ->orWhere('dp_name', 'like', '%สุขภาพดิจิทัล%')
            ->pluck('id')
            ->map(fn ($id) => (int) $id)
            ->unique()
            ->values()
            ->all();

        $now = now();
        $defaults = [
            'line_alert_enabled' => '1',
            'warn_threshold' => '3',
            'critical_threshold' => '10',
            'cooldown_minutes' => '15',
            'notify_admins' => '1',
            'notify_department_ids' => json_encode($itDeptIds),
            'notify_user_ids' => json_encode([]),
            'allowed_department_ids' => json_encode($itDeptIds),
            'allowed_user_ids' => json_encode([]),
            'announce_text' => 'ระบบ Server Monitor เพื่อตรวจสอบสถานะการสำรองข้อมูล HOSxP ระหว่างเครื่องหลัก (10.10.10.10) กับเครื่องสำรอง (10.10.10.20)',
            'last_alert_state' => 'OK',
            'last_alert_sent_at' => '',
        ];

        foreach ($defaults as $k => $v) {
            DB::table('replicate_monitor_settings')->insert([
                'key' => $k,
                'value' => $v,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('replicate_monitor_events');
        Schema::dropIfExists('replicate_monitor_settings');
    }
};
