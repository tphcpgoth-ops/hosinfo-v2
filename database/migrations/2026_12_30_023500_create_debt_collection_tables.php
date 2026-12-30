<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. ตารางตั้งค่าระบบติดตามหนี้ค้างชำระ หนังสือราชการ และบัญชี Thai QR Payment
        Schema::create('debt_collection_settings', function (Blueprint $table) {
            $table->id();
            $table->string('key', 100)->unique();
            $table->longText('value')->nullable();
            $table->timestamps();
        });

        // 2. ตารางทะเบียนคุมหนังสือติดตามหนี้ค้างชำระ (ครั้งที่ 1, 2, 3)
        Schema::create('debt_collection_letters', function (Blueprint $table) {
            $table->id();
            $table->string('letter_ref_no', 20)->unique(); // รหัสอ้างอิงตัวเลขล้วนสำหรับ Ref.2 ใน QR Bill Payment
            $table->string('official_doc_no', 100)->index(); // เลขที่หนังสือราชการ เช่น พจ 0033.301/0001
            $table->date('issue_date')->index();
            $table->date('due_date')->nullable();
            $table->unsignedTinyInteger('followup_round')->default(1); // 1, 2, 3
            $table->foreignId('previous_letter_id')
                ->nullable()
                ->constrained('debt_collection_letters')
                ->nullOnDelete();

            // ข้อมูลผู้ป่วยและผู้รับหนังสือ ณ วันที่ออกเอกสาร
            $table->string('hn', 20)->index();
            $table->string('cid', 20)->nullable();
            $table->string('patient_name', 255);
            $table->string('recipient_name', 255);
            $table->text('recipient_address')->nullable();
            $table->string('postal_code', 15)->nullable();
            $table->string('patient_phone', 100)->nullable();

            // ยอดหนี้และข้อมูล QR Payment
            $table->decimal('total_debt_amount', 12, 2)->default(0);
            $table->string('qr_mode', 40)->nullable(); // bill_payment_tag30 | promptpay_tag29
            $table->string('qr_ref1', 25)->nullable();
            $table->string('qr_ref2', 25)->nullable();
            $table->text('qr_payload')->nullable();

            // ข้อความปรับแต่งเฉพาะฉบับและผู้ลงนาม
            $table->string('header_emblem_type', 30)->default('hospital_logo'); // hospital_logo | garuda | none
            $table->string('custom_subject', 255)->nullable();
            $table->text('custom_body')->nullable();
            $table->string('signer_name', 255)->nullable();
            $table->string('signer_position', 255)->nullable();
            $table->string('signer_acting_for', 255)->nullable();

            // สถานะการจัดส่งและการติดตามชำระเงิน
            $table->string('status', 30)->default('printed')->index();
            // printed | sent_post | delivered | returned_mail | contacted | installment | paid | written_off | cancelled
            $table->string('postal_tracking_no', 100)->nullable();
            $table->date('sent_post_date')->nullable();
            $table->dateTime('paid_at')->nullable();
            $table->decimal('paid_amount', 12, 2)->default(0);
            $table->string('hosxp_rcpt_no', 100)->nullable();
            $table->text('note')->nullable();

            $table->foreignId('created_by')
                ->nullable()
                ->constrained('users')
                ->nullOnDelete();
            $table->timestamps();
        });

        // 3. ตารางรายการหนี้ย่อยราย Visit (OPD) / Admission (IPD) ที่ผูกในหนังสือแต่ละฉบับ
        Schema::create('debt_collection_letter_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('letter_id')
                ->constrained('debt_collection_letters')
                ->cascadeOnDelete();
            $table->string('source_type', 30)->default('rcpt_arrear'); // rcpt_arrear | vn_stat | an_stat
            $table->string('arrear_id', 50)->nullable()->index();
            $table->string('vn', 30)->nullable()->index();
            $table->string('an', 30)->nullable()->index();
            $table->string('patient_type', 10)->default('OPD'); // OPD | IPD
            $table->date('service_date')->nullable();
            $table->date('discharge_date')->nullable();
            $table->string('pttype_code', 15)->nullable();
            $table->string('pttype_name', 255)->nullable();
            $table->decimal('total_income', 12, 2)->default(0);
            $table->decimal('paid_amount', 12, 2)->default(0);
            $table->decimal('debt_amount', 12, 2)->default(0);
            $table->json('expense_breakdown')->nullable();
            $table->boolean('is_cleared_in_hosxp')->default(false);
            $table->string('hosxp_rcpt_no', 100)->nullable();
            $table->dateTime('last_checked_at')->nullable();
            $table->timestamps();
        });

        // Seed ค่าเริ่มต้นสำหรับงานการเงินและบัญชี โรงพยาบาลสมเด็จพระยุพราชตะพานหิน
        $financeDeptIds = DB::table('departments')
            ->whereIn('id', [709, 724])
            ->orWhere('dp_name', 'like', '%การเงิน%')
            ->pluck('id')
            ->map(fn ($id) => (int) $id)
            ->unique()
            ->values()
            ->all();

        $now = now();
        $defaults = [
            'header_emblem_type' => 'hospital_logo',
            'doc_prefix' => 'พจ 0033.301/',
            'doc_next_number' => '1',
            'hospital_department_name' => 'กลุ่มงานการเงินและบัญชี โรงพยาบาลสมเด็จพระยุพราชตะพานหิน',
            'hospital_address' => 'ถนนชมฐีระเวช ตำบลตะพานหิน อำเภอตะพานหิน จังหวัดพิจิตร 66110',
            'contact_phone' => '056-621-355 ต่อ งานการเงินและบัญชี',
            'contact_line_id' => '',
            'signer_name' => '',
            'signer_position' => 'ผู้อำนวยการโรงพยาบาลสมเด็จพระยุพราชตะพานหิน',
            'signer_acting_for' => '',
            'due_days_round_1' => '30',
            'due_days_round_2' => '15',
            'due_days_round_3' => '15',
            'qr_enabled' => '1',
            'qr_mode' => 'bill_payment_tag30',
            'biller_id' => '',
            'biller_suffix' => '00',
            'promptpay_id' => '',
            'merchant_name' => 'TAPHANHIN CROWN PRINCE',
            'bank_name' => 'ธนาคารกรุงไทย สาขาตะพานหิน',
            'bank_account_no' => '',
            'bank_account_name' => 'เงินบำรุงโรงพยาบาลสมเด็จพระยุพราชตะพานหิน',
            'slip_verify_url' => '',
            'allowed_department_ids' => json_encode($financeDeptIds),
            'allowed_user_ids' => json_encode([]),
        ];

        foreach ($defaults as $key => $val) {
            DB::table('debt_collection_settings')->insert([
                'key' => $key,
                'value' => $val,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('debt_collection_letter_items');
        Schema::dropIfExists('debt_collection_letters');
        Schema::dropIfExists('debt_collection_settings');
    }
};
