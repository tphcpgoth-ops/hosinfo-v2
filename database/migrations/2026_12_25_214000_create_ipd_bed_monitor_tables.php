<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. ตารางตั้งค่าหน้าจอ Live Bed Monitor และการแจ้งเตือน LINE OA รายหอผู้ป่วย
        Schema::create('ipd_monitor_settings', function (Blueprint $table) {
            $table->id();
            $table->string('ward_code', 20)->unique(); // เช่น '03' หรือ 'DEFAULT'
            $table->unsignedSmallInteger('refresh_interval_sec')->default(30);
            $table->string('theme_mode', 20)->default('dark'); // dark | light
            $table->boolean('sound_enabled')->default(true);
            $table->boolean('sort_critical_first')->default(true);
            $table->boolean('show_empty_beds')->default(true);
            $table->boolean('privacy_mask_name')->default(false);
            $table->string('grid_density', 20)->default('standard'); // compact | standard | large
            $table->unsignedSmallInteger('auto_rotate_sec')->default(0); // 0 = ปิดสลับหน้าอัตโนมัติ
            $table->boolean('line_notify_enabled')->default(false);
            $table->json('line_notify_department_ids')->nullable();
            $table->json('line_notify_user_ids')->nullable();
            $table->unsignedSmallInteger('line_cooldown_minutes')->default(180);
            $table->unsignedBigInteger('updated_by')->nullable();
            $table->timestamps();
        });

        // 2. ตารางกฎการแจ้งเตือนสัญญาณชีพ ผล Lab สถานะคนไข้ และคำสำคัญ (กำหนดเองได้)
        Schema::create('ipd_monitor_rules', function (Blueprint $table) {
            $table->id();
            $table->string('ward_code', 20)->nullable()->index(); // null = กฎมาตรฐานเริ่มต้นทุกตึก, ระบุรหัสตึก = กฎของตึกนั้น
            $table->string('category', 30)->index(); // vital | lab | status | keyword
            $table->string('rule_name', 255);
            $table->string('target_field', 80);
            $table->string('lab_item_query', 150)->nullable();
            $table->string('operator', 30); // gte | gt | lte | lt | outside_range | between | contains_any | boolean_true
            $table->decimal('threshold_min', 12, 2)->nullable();
            $table->decimal('threshold_max', 12, 2)->nullable();
            $table->string('keyword_text', 500)->nullable();
            $table->string('severity', 20)->default('warning'); // critical | warning | info
            $table->string('badge_label', 120)->nullable();
            $table->string('badge_icon', 80)->default('tabler:alert-triangle');
            $table->boolean('play_sound')->default(false);
            $table->boolean('notify_line')->default(false);
            $table->boolean('is_active')->default(true);
            $table->unsignedSmallInteger('sort_order')->default(10);
            $table->unsignedBigInteger('created_by')->nullable();
            $table->timestamps();
        });

        // 3. ตารางบันทึกการกดรับทราบแจ้งเตือนบนหน้าจอ และประวัติป้องกันการส่ง LINE OA ซ้ำ
        Schema::create('ipd_monitor_acknowledgements', function (Blueprint $table) {
            $table->id();
            $table->string('ward_code', 20)->index();
            $table->string('an', 20)->index();
            $table->string('bedno', 30)->nullable();
            $table->unsignedBigInteger('rule_id')->nullable();
            $table->string('action_type', 20)->index(); // ack | line_sent
            $table->string('alert_signature', 190)->index();
            $table->string('note', 255)->nullable();
            $table->unsignedBigInteger('actor_id')->nullable();
            $table->timestamp('expires_at')->index();
            $table->timestamps();
        });

        // Seed ค่าเริ่มต้นของหน้าจอมอนิเตอร์ระดับโรงพยาบาล
        $now = now();
        DB::table('ipd_monitor_settings')->insert([
            'ward_code' => 'DEFAULT',
            'refresh_interval_sec' => 30,
            'theme_mode' => 'dark',
            'sound_enabled' => true,
            'sort_critical_first' => true,
            'show_empty_beds' => true,
            'privacy_mask_name' => false,
            'grid_density' => 'standard',
            'auto_rotate_sec' => 0,
            'line_notify_enabled' => false,
            'line_notify_department_ids' => json_encode([]),
            'line_notify_user_ids' => json_encode([]),
            'line_cooldown_minutes' => 180,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        // Seed กฎการแจ้งเตือนมาตรฐานทางการแพทย์เริ่มต้น (Admin / Head สามารถปรับแก้ เปิด-ปิด หรือเพิ่มใหม่รายตึกได้)
        $defaultRules = [
            // หมวดสัญญาณชีพ (Vital Signs & Early Warning Score)
            [
                'category' => 'vital',
                'rule_name' => 'อุณหภูมิวิกฤต (ไข้สูงจัด ≥ 38.5°C หรือตัวเย็น < 35.0°C)',
                'target_field' => 'temp',
                'operator' => 'outside_range',
                'threshold_min' => 35.0,
                'threshold_max' => 38.49,
                'severity' => 'critical',
                'badge_label' => 'Temp วิกฤต',
                'badge_icon' => 'tabler:temperature-plus',
                'play_sound' => true,
                'notify_line' => true,
                'is_active' => true,
                'sort_order' => 1,
            ],
            [
                'category' => 'vital',
                'rule_name' => 'มีไข้เฝ้าระวัง (Temp 37.8 – 38.4°C)',
                'target_field' => 'temp',
                'operator' => 'between',
                'threshold_min' => 37.8,
                'threshold_max' => 38.49,
                'severity' => 'warning',
                'badge_label' => 'มีไข้',
                'badge_icon' => 'tabler:temperature',
                'play_sound' => false,
                'notify_line' => false,
                'is_active' => true,
                'sort_order' => 2,
            ],
            [
                'category' => 'vital',
                'rule_name' => 'ชีพจรเต้นเร็ว/ช้าวิกฤต (< 45 หรือ ≥ 125 bpm)',
                'target_field' => 'pulse',
                'operator' => 'outside_range',
                'threshold_min' => 45,
                'threshold_max' => 124,
                'severity' => 'critical',
                'badge_label' => 'Pulse วิกฤต',
                'badge_icon' => 'tabler:heartbeat',
                'play_sound' => true,
                'notify_line' => true,
                'is_active' => true,
                'sort_order' => 3,
            ],
            [
                'category' => 'vital',
                'rule_name' => 'ชีพจรเต้นเร็วเฝ้าระวัง (101 – 124 bpm)',
                'target_field' => 'pulse',
                'operator' => 'between',
                'threshold_min' => 101,
                'threshold_max' => 124,
                'severity' => 'warning',
                'badge_label' => 'ชีพจรเร็ว',
                'badge_icon' => 'tabler:activity-heartbeat',
                'play_sound' => false,
                'notify_line' => false,
                'is_active' => true,
                'sort_order' => 4,
            ],
            [
                'category' => 'vital',
                'rule_name' => 'ความดันตัวบนวิกฤต (SBP < 90 Shock หรือ ≥ 180 mmHg)',
                'target_field' => 'bps',
                'operator' => 'outside_range',
                'threshold_min' => 90,
                'threshold_max' => 179,
                'severity' => 'critical',
                'badge_label' => 'BP วิกฤต',
                'badge_icon' => 'tabler:heart-exclamation',
                'play_sound' => true,
                'notify_line' => true,
                'is_active' => true,
                'sort_order' => 5,
            ],
            [
                'category' => 'vital',
                'rule_name' => 'ความดันโลหิตสูงเฝ้าระวัง (SBP 140 – 179 mmHg)',
                'target_field' => 'bps',
                'operator' => 'between',
                'threshold_min' => 140,
                'threshold_max' => 179,
                'severity' => 'warning',
                'badge_label' => 'BP สูง',
                'badge_icon' => 'tabler:gauge',
                'play_sound' => false,
                'notify_line' => false,
                'is_active' => true,
                'sort_order' => 6,
            ],
            [
                'category' => 'vital',
                'rule_name' => 'อัตราการหายใจวิกฤต (RR < 10 หรือ ≥ 25 ครั้ง/นาที)',
                'target_field' => 'rr',
                'operator' => 'outside_range',
                'threshold_min' => 10,
                'threshold_max' => 24,
                'severity' => 'critical',
                'badge_label' => 'RR วิกฤต',
                'badge_icon' => 'tabler:lungs',
                'play_sound' => true,
                'notify_line' => true,
                'is_active' => true,
                'sort_order' => 7,
            ],
            [
                'category' => 'vital',
                'rule_name' => 'ออกซิเจนในเลือดต่ำวิกฤต (SpO2 < 92%)',
                'target_field' => 'spo2',
                'operator' => 'lt',
                'threshold_min' => 92,
                'threshold_max' => null,
                'severity' => 'critical',
                'badge_label' => 'SpO2 < 92%',
                'badge_icon' => 'tabler:droplet-exclamation',
                'play_sound' => true,
                'notify_line' => true,
                'is_active' => true,
                'sort_order' => 8,
            ],
            [
                'category' => 'vital',
                'rule_name' => 'ออกซิเจนในเลือดลดลงเฝ้าระวัง (SpO2 92 – 94%)',
                'target_field' => 'spo2',
                'operator' => 'between',
                'threshold_min' => 92,
                'threshold_max' => 94.9,
                'severity' => 'warning',
                'badge_label' => 'SpO2 ต่ำ',
                'badge_icon' => 'tabler:droplet-half-2',
                'play_sound' => false,
                'notify_line' => false,
                'is_active' => true,
                'sort_order' => 9,
            ],
            [
                'category' => 'vital',
                'rule_name' => 'คะแนนเตือนภัยล่วงหน้า SOS / MEWS Score วิกฤต (≥ 4 คะแนน)',
                'target_field' => 'mews_score',
                'operator' => 'gte',
                'threshold_min' => 4,
                'threshold_max' => null,
                'severity' => 'critical',
                'badge_label' => 'MEWS ≥ 4',
                'badge_icon' => 'tabler:urgent',
                'play_sound' => true,
                'notify_line' => true,
                'is_active' => true,
                'sort_order' => 10,
            ],
            [
                'category' => 'vital',
                'rule_name' => 'ขาดการบันทึกอัปเดตสัญญาณชีพเกิน 8 ชั่วโมง',
                'target_field' => 'hours_since_recorded',
                'operator' => 'gt',
                'threshold_min' => 8,
                'threshold_max' => null,
                'severity' => 'warning',
                'badge_label' => 'เกินเวลาวัด V/S',
                'badge_icon' => 'tabler:clock-exclamation',
                'play_sound' => false,
                'notify_line' => false,
                'is_active' => false,
                'sort_order' => 11,
            ],

            // หมวดผลตรวจ Lab ผิดปกติ
            [
                'category' => 'lab',
                'rule_name' => 'ผลตรวจ Lab ค่าวิกฤต (HOSxP Critical Lab Result)',
                'target_field' => 'any_critical_lab',
                'operator' => 'boolean_true',
                'threshold_min' => null,
                'threshold_max' => null,
                'severity' => 'critical',
                'badge_label' => 'Critical Lab!',
                'badge_icon' => 'tabler:flask-2',
                'play_sound' => true,
                'notify_line' => true,
                'is_active' => true,
                'sort_order' => 20,
            ],
            [
                'category' => 'lab',
                'rule_name' => 'ผลตรวจ Lab ผิดปกติ (Abnormal Lab Result)',
                'target_field' => 'any_abnormal_lab',
                'operator' => 'boolean_true',
                'threshold_min' => null,
                'threshold_max' => null,
                'severity' => 'warning',
                'badge_label' => 'Lab ผิดปกติ',
                'badge_icon' => 'tabler:test-pipe',
                'play_sound' => false,
                'notify_line' => false,
                'is_active' => true,
                'sort_order' => 21,
            ],

            // หมวดสถานะคนไข้ (Patient Status)
            [
                'category' => 'status',
                'rule_name' => 'ผู้ป่วยระดับความรุนแรงสูง (Severity ระดับ 3 – 4)',
                'target_field' => 'severe_type',
                'operator' => 'gte',
                'threshold_min' => 3,
                'threshold_max' => null,
                'severity' => 'critical',
                'badge_label' => 'อาการหนัก (Sev ≥ 3)',
                'badge_icon' => 'tabler:alert-octagon',
                'play_sound' => false,
                'notify_line' => true,
                'is_active' => true,
                'sort_order' => 30,
            ],
            [
                'category' => 'status',
                'rule_name' => 'มีประวัติแพ้ยา (Drug Allergy)',
                'target_field' => 'drug_allergy',
                'operator' => 'boolean_true',
                'threshold_min' => null,
                'threshold_max' => null,
                'severity' => 'warning',
                'badge_label' => 'แพ้ยา!',
                'badge_icon' => 'tabler:pill-off',
                'play_sound' => false,
                'notify_line' => false,
                'is_active' => true,
                'sort_order' => 31,
            ],
            [
                'category' => 'status',
                'rule_name' => 'ผู้ป่วยรับใหม่แรกรับ (ภายใน 6 ชั่วโมงแรก)',
                'target_field' => 'new_admit_hours',
                'operator' => 'lte',
                'threshold_min' => 6,
                'threshold_max' => null,
                'severity' => 'info',
                'badge_label' => 'รับใหม่ < 6 ชม.',
                'badge_icon' => 'tabler:ambulance',
                'play_sound' => false,
                'notify_line' => false,
                'is_active' => true,
                'sort_order' => 32,
            ],
            [
                'category' => 'status',
                'rule_name' => 'งดน้ำงดอาหาร (NPO)',
                'target_field' => 'npo',
                'operator' => 'boolean_true',
                'threshold_min' => null,
                'threshold_max' => null,
                'severity' => 'info',
                'badge_label' => 'NPO งดอาหาร',
                'badge_icon' => 'tabler:tools-kitchen-2-off',
                'play_sound' => false,
                'notify_line' => false,
                'is_active' => true,
                'sort_order' => 33,
            ],
            [
                'category' => 'status',
                'rule_name' => 'ยืนยัน/วางแผนจำหน่ายวันนี้ (Discharge Plan)',
                'target_field' => 'confirm_discharge',
                'operator' => 'boolean_true',
                'threshold_min' => null,
                'threshold_max' => null,
                'severity' => 'info',
                'badge_label' => 'เตรียม D/C',
                'badge_icon' => 'tabler:home-check',
                'play_sound' => false,
                'notify_line' => false,
                'is_active' => true,
                'sort_order' => 34,
            ],
            [
                'category' => 'status',
                'rule_name' => 'วันนอนโรงพยาบาลนานเกิน 14 วัน (Long LOS)',
                'target_field' => 'long_los_days',
                'operator' => 'gt',
                'threshold_min' => 14,
                'threshold_max' => null,
                'severity' => 'warning',
                'badge_label' => 'นอนนาน > 14 วัน',
                'badge_icon' => 'tabler:calendar-exclamation',
                'play_sound' => false,
                'notify_line' => false,
                'is_active' => true,
                'sort_order' => 35,
            ],

            // หมวดคำสำคัญทางคลินิก (Clinical Keywords)
            [
                'category' => 'keyword',
                'rule_name' => 'ใส่ท่อหลอดลม / เครื่องช่วยหายใจ (On TT / ET / Ventilator)',
                'target_field' => 'clinical_text',
                'operator' => 'contains_any',
                'threshold_min' => null,
                'threshold_max' => null,
                'keyword_text' => 'on TT, on ET, ETT, Ventilator, Bird, High flow, HFNC',
                'severity' => 'warning',
                'badge_label' => 'On TT / ช่วยหายใจ',
                'badge_icon' => 'tabler:lungs-filled',
                'play_sound' => false,
                'notify_line' => false,
                'is_active' => true,
                'sort_order' => 40,
            ],
            [
                'category' => 'keyword',
                'rule_name' => 'นัดผ่าตัด / เตรียมส่งห้องผ่าตัด (Set OR)',
                'target_field' => 'clinical_text',
                'operator' => 'contains_any',
                'threshold_min' => null,
                'threshold_max' => null,
                'keyword_text' => 'set OR, ส่ง OR, นัดผ่าตัด',
                'severity' => 'info',
                'badge_label' => 'เตรียมผ่าตัด (OR)',
                'badge_icon' => 'tabler:scalpel',
                'play_sound' => false,
                'notify_line' => false,
                'is_active' => true,
                'sort_order' => 41,
            ],
            [
                'category' => 'keyword',
                'rule_name' => 'เฝ้าระวังโรคติดเชื้อทางเดินหายใจ / แยกโรค',
                'target_field' => 'clinical_text',
                'operator' => 'contains_any',
                'threshold_min' => null,
                'threshold_max' => null,
                'keyword_text' => 'FLU, RSV, ATK, COVID, TB, Isolation, แยกโรค',
                'severity' => 'warning',
                'badge_label' => 'เฝ้าระวังติดเชื้อ',
                'badge_icon' => 'tabler:shield-exclamation',
                'play_sound' => false,
                'notify_line' => false,
                'is_active' => true,
                'sort_order' => 42,
            ],
        ];

        foreach ($defaultRules as $rule) {
            DB::table('ipd_monitor_rules')->insert(array_merge([
                'ward_code' => null,
                'lab_item_query' => null,
                'keyword_text' => null,
                'created_by' => null,
                'created_at' => $now,
                'updated_at' => $now,
            ], $rule));
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('ipd_monitor_acknowledgements');
        Schema::dropIfExists('ipd_monitor_rules');
        Schema::dropIfExists('ipd_monitor_settings');
    }
};
