<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        // 1. เพิ่มฟิลด์เชื่อมต่อ LINE OA ในตาราง users
        Schema::table('users', function (Blueprint $table) {
            if (!Schema::hasColumn('users', 'line_user_id')) {
                $table->string('line_user_id', 100)->nullable()->index()->after('is_active');
                $table->string('line_display_name')->nullable()->after('line_user_id');
                $table->timestamp('line_linked_at')->nullable()->after('line_display_name');
                $table->string('line_link_code', 20)->nullable()->index()->after('line_linked_at');
                $table->timestamp('line_link_expires_at')->nullable()->after('line_link_code');
            }
        });

        // 2. ตารางตั้งค่าระบบงานโสตศิลป์ & LINE OA
        Schema::create('media_settings', function (Blueprint $table) {
            $table->id();
            $table->string('key', 100)->unique();
            $table->text('value')->nullable();
            $table->timestamps();
        });

        // 3. ตารางหมวดหมู่งานโสตศิลป์
        Schema::create('media_categories', function (Blueprint $table) {
            $table->id();
            $table->string('code', 50)->unique();
            $table->string('name');
            $table->string('description', 500)->nullable();
            $table->string('work_mode', 20)->default('production'); // production | event
            $table->unsignedSmallInteger('default_sla_days')->default(5);
            $table->string('icon', 80)->default('tabler:palette');
            $table->string('color', 30)->default('primary');
            $table->unsignedSmallInteger('sort_order')->default(1);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        // 4. ตารางใบสั่งงานโสตศิลป์
        Schema::create('media_job_requests', function (Blueprint $table) {
            $table->id();
            $table->string('job_number', 40)->unique();
            $table->foreignId('requester_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('department_id')->nullable()->constrained('departments')->nullOnDelete();
            $table->string('contact_phone', 120)->nullable();
            $table->foreignId('category_id')->constrained('media_categories');

            $table->string('title');
            $table->text('description')->nullable();
            $table->json('spec_details')->nullable();

            $table->string('requested_urgency', 20)->default('normal'); // normal | urgent | critical
            $table->string('approved_urgency', 20)->nullable();
            $table->text('urgency_reason')->nullable();

            $table->date('due_date')->index();
            $table->dateTime('event_start_at')->nullable()->index();
            $table->dateTime('event_end_at')->nullable();
            $table->string('location')->nullable();

            $table->string('status', 30)->default('pending')->index();
            // pending | queued | in_progress | delivered | revision | completed | cancelled
            $table->integer('queue_order')->default(9999)->index();
            $table->foreignId('assigned_to')->nullable()->constrained('users')->nullOnDelete();
            $table->text('staff_note')->nullable();
            $table->unsignedSmallInteger('revision_count')->default(0);

            $table->dateTime('accepted_by_staff_at')->nullable();
            $table->dateTime('started_at')->nullable();
            $table->dateTime('first_delivered_at')->nullable();
            $table->dateTime('last_delivered_at')->nullable();
            $table->dateTime('completed_at')->nullable();
            $table->timestamps();
        });

        // 5. ตารางไฟล์แนบและลิงก์ส่งมอบผลงาน
        Schema::create('media_job_attachments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('job_id')->constrained('media_job_requests')->cascadeOnDelete();
            $table->string('attachment_type', 30); // request_file | request_link | delivery_file | delivery_link
            $table->unsignedSmallInteger('revision_round')->default(0);
            $table->string('file_name');
            $table->string('file_path_or_url', 1000);
            $table->unsignedBigInteger('file_size')->nullable();
            $table->string('mime_type', 120)->nullable();
            $table->foreignId('uploaded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        // 6. ตารางบันทึกประวัติสถานะและการแก้ไข (Audit & Revision Timeline)
        Schema::create('media_job_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('job_id')->constrained('media_job_requests')->cascadeOnDelete();
            $table->foreignId('actor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('action', 60);
            $table->string('from_status', 30)->nullable();
            $table->string('to_status', 30)->nullable();
            $table->text('note')->nullable();
            $table->timestamps();
        });

        // 7. ตารางประเมินความพึงพอใจเมื่อรับมอบงาน
        Schema::create('media_job_evaluations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('job_id')->unique()->constrained('media_job_requests')->cascadeOnDelete();
            $table->foreignId('evaluator_id')->nullable()->constrained('users')->nullOnDelete();
            $table->unsignedTinyInteger('rating_speed');
            $table->unsignedTinyInteger('rating_quality');
            $table->unsignedTinyInteger('rating_service');
            $table->decimal('overall_rating', 3, 2);
            $table->text('comment')->nullable();
            $table->timestamps();
        });

        // 8. ตารางประวัติการส่งแจ้งเตือนผ่าน LINE OA
        Schema::create('media_line_notifications', function (Blueprint $table) {
            $table->id();
            $table->foreignId('job_id')->nullable()->constrained('media_job_requests')->nullOnDelete();
            $table->foreignId('recipient_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('target_type', 20)->default('user'); // user | group
            $table->string('target_line_id', 120)->nullable();
            $table->string('event_type', 60);
            $table->string('message_summary', 500)->nullable();
            $table->string('status', 20)->default('sent'); // sent | failed | skipped
            $table->text('error_message')->nullable();
            $table->timestamps();
        });

        // Seed ข้อมูลหมวดหมู่งานโสตศิลป์เริ่มต้น
        $now = now();
        DB::table('media_categories')->insert([
            [
                'code' => 'graphic',
                'name' => 'ออกแบบสื่อกราฟิก / โปสเตอร์ / ไวนิล / สิ่งพิมพ์',
                'description' => 'ออกแบบโปสเตอร์ ป้ายไวนิล Infographic แบนเนอร์เว็บไซต์ หรือสื่อประชาสัมพันธ์',
                'work_mode' => 'production',
                'default_sla_days' => 5,
                'icon' => 'tabler:palette',
                'color' => 'primary',
                'sort_order' => 1,
                'is_active' => true,
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'code' => 'photo_video',
                'name' => 'ถ่ายภาพนิ่ง / ถ่ายวิดีโอกิจกรรม / พิธีการ',
                'description' => 'นัดหมายเจ้าหน้าที่ถ่ายภาพนิ่งหรือบันทึกวิดีโอในงานประชุม โครงการ หรือพิธีการ',
                'work_mode' => 'event',
                'default_sla_days' => 3,
                'icon' => 'tabler:camera',
                'color' => 'info',
                'sort_order' => 2,
                'is_active' => true,
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'code' => 'video_editing',
                'name' => 'ตัดต่อวิดีโอ / สื่อการสอนสุขภาพ / คลิปประชาสัมพันธ์',
                'description' => 'ตัดต่อคลิปวิดีโอ ใส่ซับไตเติล กราฟิกประกอบ หรือสื่อให้ความรู้ผู้ป่วย',
                'work_mode' => 'production',
                'default_sla_days' => 7,
                'icon' => 'tabler:movie',
                'color' => 'danger',
                'sort_order' => 3,
                'is_active' => true,
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'code' => 'sound_av',
                'name' => 'ติดตั้งและควบคุมระบบเสียง / ห้องประชุม / Live / Zoom',
                'description' => 'เตรียมไมโครโฟน เครื่องเสียง โปรเจคเตอร์ ระบบประชุมทางไกล หรือถ่ายทอดสด',
                'work_mode' => 'event',
                'default_sla_days' => 2,
                'icon' => 'tabler:microphone-2',
                'color' => 'warning',
                'sort_order' => 4,
                'is_active' => true,
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'code' => 'print_other',
                'name' => 'จัดทำเกียรติบัตร / ป้ายชื่อ / สติ๊กเกอร์ / อื่น ๆ',
                'description' => 'จัดทำใบประกาศนียบัตร ป้ายชื่อวิทยากร สติ๊กเกอร์ หรืองานโสตทัศนศึกษาอื่น ๆ',
                'work_mode' => 'production',
                'default_sla_days' => 4,
                'icon' => 'tabler:certificate',
                'color' => 'success',
                'sort_order' => 5,
                'is_active' => true,
                'created_at' => $now,
                'updated_at' => $now,
            ],
        ]);

        // Seed ค่าเริ่มต้นสำหรับหน่วยงานโสตศิลป์ (ID 705 = งานโสตศิลป์ หากมีในระบบ)
        $avDeptIds = DB::table('departments')
            ->where('dp_name', 'like', '%โสต%')
            ->pluck('id')
            ->map(fn ($id) => (int) $id)
            ->values()
            ->all();

        if (empty($avDeptIds)) {
            $avDeptIds = [705];
        }

        DB::table('media_settings')->insert([
            ['key' => 'staff_department_ids', 'value' => json_encode($avDeptIds), 'created_at' => $now, 'updated_at' => $now],
            ['key' => 'block_new_if_unaccepted_count', 'value' => '0', 'created_at' => $now, 'updated_at' => $now], // 0 = แจ้งเตือนแต่ไม่บล็อก, >0 = บล็อกเมื่อค้างตรวจรับถึงจำนวนนี้
            ['key' => 'line_oa_enabled', 'value' => '1', 'created_at' => $now, 'updated_at' => $now],
            ['key' => 'line_oa_channel_access_token', 'value' => '', 'created_at' => $now, 'updated_at' => $now],
            ['key' => 'line_oa_channel_secret', 'value' => '', 'created_at' => $now, 'updated_at' => $now],
            ['key' => 'line_oa_staff_group_id', 'value' => '', 'created_at' => $now, 'updated_at' => $now],
            ['key' => 'line_oa_add_friend_url', 'value' => '', 'created_at' => $now, 'updated_at' => $now],
            ['key' => 'line_oa_bot_basic_id', 'value' => '', 'created_at' => $now, 'updated_at' => $now],
        ]);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('media_line_notifications');
        Schema::dropIfExists('media_job_evaluations');
        Schema::dropIfExists('media_job_logs');
        Schema::dropIfExists('media_job_attachments');
        Schema::dropIfExists('media_job_requests');
        Schema::dropIfExists('media_categories');
        Schema::dropIfExists('media_settings');

        Schema::table('users', function (Blueprint $table) {
            if (Schema::hasColumn('users', 'line_user_id')) {
                $table->dropColumn([
                    'line_user_id',
                    'line_display_name',
                    'line_linked_at',
                    'line_link_code',
                    'line_link_expires_at',
                ]);
            }
        });
    }
};
