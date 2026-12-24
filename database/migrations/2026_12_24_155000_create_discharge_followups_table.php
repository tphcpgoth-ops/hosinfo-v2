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
        Schema::create('discharge_followups', function (Blueprint $table) {
            $table->id();

            // 1. ข้อมูลผู้ป่วย (Patient Information)
            $table->string('patient_name');
            $table->string('hn', 30)->nullable()->index();
            $table->string('an', 30)->nullable();
            $table->unsignedSmallInteger('age')->nullable();
            $table->string('ward_department')->nullable()->index();
            $table->string('diagnosis', 500)->nullable();
            $table->date('discharge_date')->nullable();
            $table->string('phone', 100)->nullable();
            $table->string('risk_level', 30)->nullable(); // high, medium, low

            $table->date('call_date')->nullable()->index();
            $table->string('call_time', 20)->nullable();
            $table->unsignedSmallInteger('call_attempt')->default(1);
            $table->string('informant', 30)->nullable(); // patient, relative_caregiver

            $table->string('contact_result', 30)->nullable()->index(); // contacted, unreachable, other
            $table->date('repeat_call_date')->nullable();
            $table->string('contact_result_other')->nullable();

            // 2. ผลการติดตามเยี่ยม (กรณีติดต่อได้)
            $table->string('overall_symptom', 30)->nullable(); // improved, worsened, warning_signs
            $table->string('medication_use', 30)->nullable(); // correct, problem, not_assessed
            $table->string('self_care', 30)->nullable(); // able, problem, not_assessed
            $table->string('appointment_adherence', 30)->nullable(); // ready, problem, no_appointment
            $table->string('summary_result', 30)->nullable()->index(); // no_problem, problem_found, urgent_evaluation, unable_to_follow

            // 3. ปัญหาที่พบและการแก้ไขเบื้องต้น (กรอกเมื่อพบปัญหา)
            $table->text('problem_found_detail')->nullable();
            $table->json('actions_taken')->nullable(); // array of action codes
            $table->string('action_other_detail')->nullable();
            $table->text('resolution_detail')->nullable();
            $table->string('resolution_status', 30)->nullable()->index(); // resolved, ongoing
            $table->string('responsible_person')->nullable();
            $table->date('next_followup_date')->nullable();

            // 4. การส่งต่อข้อมูลสู่ศูนย์คุณภาพ
            $table->string('quality_center_referral', 30)->nullable()->index(); // not_applicable, refer_quality_center
            $table->text('referral_issue')->nullable();
            $table->date('referral_date')->nullable();
            $table->string('referral_time', 20)->nullable();
            $table->string('information_receiver')->nullable();
            $table->string('receive_status', 30)->nullable(); // acknowledged, pending_reply
            $table->text('quality_followup_result')->nullable();

            $table->string('recorder_name')->nullable();
            $table->string('recorder_position_department')->nullable();

            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('discharge_followups');
    }
};
