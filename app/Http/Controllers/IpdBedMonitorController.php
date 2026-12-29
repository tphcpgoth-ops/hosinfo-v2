<?php

namespace App\Http\Controllers;

use App\Models\Department;
use App\Models\IpdMonitorAcknowledgement;
use App\Models\IpdMonitorRule;
use App\Models\IpdMonitorSetting;
use App\Models\User;
use App\Services\JwtService;
use App\Services\LineOaMessagingService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

class IpdBedMonitorController extends Controller
{
    /**
     * ตรวจสอบสิทธิ์การตั้งค่ากฎแจ้งเตือนและตั้งค่าหอผู้ป่วย (จำกัดเฉพาะ Admin และ Head เท่านั้น)
     */
    private function assertAdminOrHead(Request $request): User
    {
        $user = $request->user();
        if (!$user || !in_array($user->role, ['admin', 'head'], true)) {
            abort(403, 'เฉพาะผู้ดูแลระบบ (Admin) หรือหัวหน้าหน่วยงาน (Head) เท่านั้นที่สามารถแก้ไขการตั้งค่าแจ้งเตือนได้');
        }
        return $user;
    }

    private function canManage(Request $request): bool
    {
        $user = $request->user();
        return $user && in_array($user->role, ['admin', 'head'], true);
    }

    /**
     * หากตึกนั้นยังไม่เคยแยกชุดกฎของตนเอง ให้คัดลอกจากกฎมาตรฐาน (ward_code = null) มาเป็นของตึกนั้นก่อนแก้ไข
     */
    private function ensureWardRulesInitialized(string $wardCode): void
    {
        if (IpdMonitorRule::where('ward_code', $wardCode)->exists()) {
            return;
        }

        $defaults = IpdMonitorRule::whereNull('ward_code')->orderBy('sort_order')->orderBy('id')->get();
        foreach ($defaults as $tpl) {
            IpdMonitorRule::create([
                'ward_code' => $wardCode,
                'category' => $tpl->category,
                'rule_name' => $tpl->rule_name,
                'target_field' => $tpl->target_field,
                'lab_item_query' => $tpl->lab_item_query,
                'operator' => $tpl->operator,
                'threshold_min' => $tpl->threshold_min,
                'threshold_max' => $tpl->threshold_max,
                'keyword_text' => $tpl->keyword_text,
                'severity' => $tpl->severity,
                'badge_label' => $tpl->badge_label,
                'badge_icon' => $tpl->badge_icon,
                'play_sound' => $tpl->play_sound,
                'notify_line' => $tpl->notify_line,
                'is_active' => $tpl->is_active,
                'sort_order' => $tpl->sort_order,
            ]);
        }
    }

    private function resolveWardSetting(string $wardCode): IpdMonitorSetting
    {
        $setting = IpdMonitorSetting::where('ward_code', $wardCode)->first();
        if ($setting) {
            return $setting;
        }

        $default = IpdMonitorSetting::where('ward_code', 'DEFAULT')->first();
        return IpdMonitorSetting::create([
            'ward_code' => $wardCode,
            'refresh_interval_sec' => $default?->refresh_interval_sec ?? 30,
            'theme_mode' => $default?->theme_mode ?? 'dark',
            'sound_enabled' => $default?->sound_enabled ?? true,
            'sort_critical_first' => $default?->sort_critical_first ?? true,
            'show_empty_beds' => $default?->show_empty_beds ?? true,
            'privacy_mask_name' => $default?->privacy_mask_name ?? false,
            'grid_density' => $default?->grid_density ?? 'standard',
            'auto_rotate_sec' => $default?->auto_rotate_sec ?? 0,
            'line_notify_enabled' => false,
            'line_notify_department_ids' => [],
            'line_notify_user_ids' => [],
            'line_cooldown_minutes' => 180,
        ]);
    }

    /**
     * โหลดการตั้งค่า กฎการแจ้งเตือน รายการรับทราบแจ้งเตือน และต่ออายุ JWT Token สำหรับหน้าจอ Live Monitor
     */
    public function getConfig(Request $request, LineOaMessagingService $lineService)
    {
        $wardCode = trim((string) $request->query('ward', '03')) ?: '03';
        $setting = $this->resolveWardSetting($wardCode);

        $hasWardRules = IpdMonitorRule::where('ward_code', $wardCode)->exists();
        $rules = IpdMonitorRule::where('ward_code', $hasWardRules ? $wardCode : null)
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get();

        // ล้างรายการ Ack ที่หมดอายุเกิน 24 ชั่วโมงโดยอัตโนมัติแบบเบาเครื่อง
        IpdMonitorAcknowledgement::where('expires_at', '<', now()->subHours(24))->delete();

        $activeAcks = IpdMonitorAcknowledgement::where('ward_code', $wardCode)
            ->where('action_type', 'ack')
            ->where('expires_at', '>=', now())
            ->pluck('expires_at', 'alert_signature');

        $canManage = $this->canManage($request);
        $departments = [];
        $lineLinkedUsers = [];

        if ($canManage) {
            $departments = Department::active()->orderBy('dp_name')->get(['id', 'dp_name']);
            $lineLinkedUsers = User::with('department:id,dp_name')
                ->where('is_active', 1)
                ->whereNotNull('line_user_id')
                ->where('line_user_id', '!=', '')
                ->orderBy('name')
                ->get(['id', 'name', 'role', 'department_id', 'line_display_name']);
        }

        return response()->json([
            'ward_code' => $wardCode,
            'is_customized_rules' => $hasWardRules,
            'can_manage' => $canManage,
            'line_oa_configured' => $lineService->isConfigured(),
            'api_token' => JwtService::generateToken(),
            'settings' => $setting,
            'rules' => $rules,
            'acknowledged_signatures' => $activeAcks,
            'departments' => $departments,
            'line_linked_users' => $lineLinkedUsers,
        ]);
    }

    /**
     * บันทึกการตั้งค่าหน้าจอมอนิเตอร์และการส่งแจ้งเตือน LINE OA รายตึก (เฉพาะ Admin / Head)
     */
    public function saveSettings(Request $request)
    {
        $actor = $this->assertAdminOrHead($request);

        $validated = $request->validate([
            'ward_code' => 'required|string|max:20',
            'refresh_interval_sec' => 'required|integer|min:10|max:600',
            'theme_mode' => 'required|in:dark,light',
            'sound_enabled' => 'required|boolean',
            'sort_critical_first' => 'required|boolean',
            'show_empty_beds' => 'required|boolean',
            'privacy_mask_name' => 'required|boolean',
            'grid_density' => 'required|in:compact,standard,large',
            'auto_rotate_sec' => 'required|integer|min:0|max:300',
            'line_notify_enabled' => 'required|boolean',
            'line_notify_department_ids' => 'nullable|array',
            'line_notify_department_ids.*' => 'integer|exists:departments,id',
            'line_notify_user_ids' => 'nullable|array',
            'line_notify_user_ids.*' => 'integer|exists:users,id',
            'line_cooldown_minutes' => 'required|integer|min:5|max:1440',
        ]);

        $setting = IpdMonitorSetting::updateOrCreate(
            ['ward_code' => $validated['ward_code']],
            [
                'refresh_interval_sec' => $validated['refresh_interval_sec'],
                'theme_mode' => $validated['theme_mode'],
                'sound_enabled' => $validated['sound_enabled'],
                'sort_critical_first' => $validated['sort_critical_first'],
                'show_empty_beds' => $validated['show_empty_beds'],
                'privacy_mask_name' => $validated['privacy_mask_name'],
                'grid_density' => $validated['grid_density'],
                'auto_rotate_sec' => $validated['auto_rotate_sec'],
                'line_notify_enabled' => $validated['line_notify_enabled'],
                'line_notify_department_ids' => array_values(array_map('intval', $validated['line_notify_department_ids'] ?? [])),
                'line_notify_user_ids' => array_values(array_map('intval', $validated['line_notify_user_ids'] ?? [])),
                'line_cooldown_minutes' => $validated['line_cooldown_minutes'],
                'updated_by' => $actor->id,
            ]
        );

        return response()->json([
            'success' => true,
            'message' => 'บันทึกการตั้งค่าหน้าจอมอนิเตอร์และ LINE OA เรียบร้อยแล้ว',
            'settings' => $setting,
        ]);
    }

    /**
     * เพิ่มรายการแจ้งเตือนใหม่ที่กำหนดเองสำหรับตึก (เฉพาะ Admin / Head)
     */
    public function storeRule(Request $request)
    {
        $actor = $this->assertAdminOrHead($request);

        $validated = $request->validate([
            'ward_code' => 'required|string|max:20',
            'category' => 'required|in:vital,lab,status,keyword',
            'rule_name' => 'required|string|max:255',
            'target_field' => 'required|string|max:80',
            'lab_item_query' => 'nullable|string|max:150',
            'operator' => 'required|in:gte,gt,lte,lt,outside_range,between,contains_any,boolean_true',
            'threshold_min' => 'nullable|numeric',
            'threshold_max' => 'nullable|numeric',
            'keyword_text' => 'nullable|string|max:500',
            'severity' => 'required|in:critical,warning,info',
            'badge_label' => 'nullable|string|max:120',
            'badge_icon' => 'nullable|string|max:80',
            'play_sound' => 'required|boolean',
            'notify_line' => 'required|boolean',
            'is_active' => 'required|boolean',
        ]);

        $wardCode = $validated['ward_code'];
        $this->ensureWardRulesInitialized($wardCode);

        $maxOrder = (int) IpdMonitorRule::where('ward_code', $wardCode)->max('sort_order');

        $rule = IpdMonitorRule::create([
            'ward_code' => $wardCode,
            'category' => $validated['category'],
            'rule_name' => $validated['rule_name'],
            'target_field' => $validated['target_field'],
            'lab_item_query' => $validated['lab_item_query'] ?? null,
            'operator' => $validated['operator'],
            'threshold_min' => $validated['threshold_min'] ?? null,
            'threshold_max' => $validated['threshold_max'] ?? null,
            'keyword_text' => $validated['keyword_text'] ?? null,
            'severity' => $validated['severity'],
            'badge_label' => $validated['badge_label'] ?: mb_substr($validated['rule_name'], 0, 35),
            'badge_icon' => $validated['badge_icon'] ?: 'tabler:alert-triangle',
            'play_sound' => $validated['play_sound'],
            'notify_line' => $validated['notify_line'],
            'is_active' => $validated['is_active'],
            'sort_order' => $maxOrder + 1,
            'created_by' => $actor->id,
        ]);

        return response()->json([
            'success' => true,
            'message' => 'เพิ่มรายการแจ้งเตือนใหม่เรียบร้อยแล้ว',
            'rule' => $rule,
            'rules' => IpdMonitorRule::where('ward_code', $wardCode)->orderBy('sort_order')->orderBy('id')->get(),
        ]);
    }

    /**
     * แก้ไขรายการแจ้งเตือน (เฉพาะ Admin / Head)
     */
    public function updateRule(Request $request, int $id)
    {
        $this->assertAdminOrHead($request);

        $validated = $request->validate([
            'ward_code' => 'required|string|max:20',
            'category' => 'required|in:vital,lab,status,keyword',
            'rule_name' => 'required|string|max:255',
            'target_field' => 'required|string|max:80',
            'lab_item_query' => 'nullable|string|max:150',
            'operator' => 'required|in:gte,gt,lte,lt,outside_range,between,contains_any,boolean_true',
            'threshold_min' => 'nullable|numeric',
            'threshold_max' => 'nullable|numeric',
            'keyword_text' => 'nullable|string|max:500',
            'severity' => 'required|in:critical,warning,info',
            'badge_label' => 'nullable|string|max:120',
            'badge_icon' => 'nullable|string|max:80',
            'play_sound' => 'required|boolean',
            'notify_line' => 'required|boolean',
            'is_active' => 'required|boolean',
        ]);

        $wardCode = $validated['ward_code'];
        $existing = IpdMonitorRule::findOrFail($id);

        if ($existing->ward_code === null) {
            $this->ensureWardRulesInitialized($wardCode);
            $existing = IpdMonitorRule::where('ward_code', $wardCode)
                ->where('rule_name', $existing->rule_name)
                ->where('target_field', $existing->target_field)
                ->firstOrFail();
        }

        $existing->update([
            'category' => $validated['category'],
            'rule_name' => $validated['rule_name'],
            'target_field' => $validated['target_field'],
            'lab_item_query' => $validated['lab_item_query'] ?? null,
            'operator' => $validated['operator'],
            'threshold_min' => $validated['threshold_min'] ?? null,
            'threshold_max' => $validated['threshold_max'] ?? null,
            'keyword_text' => $validated['keyword_text'] ?? null,
            'severity' => $validated['severity'],
            'badge_label' => $validated['badge_label'] ?: mb_substr($validated['rule_name'], 0, 35),
            'badge_icon' => $validated['badge_icon'] ?: 'tabler:alert-triangle',
            'play_sound' => $validated['play_sound'],
            'notify_line' => $validated['notify_line'],
            'is_active' => $validated['is_active'],
        ]);

        return response()->json([
            'success' => true,
            'message' => 'อัปเดตรายการแจ้งเตือนเรียบร้อยแล้ว',
            'rules' => IpdMonitorRule::where('ward_code', $wardCode)->orderBy('sort_order')->orderBy('id')->get(),
        ]);
    }

    /**
     * สลับเปิด/ปิดใช้งานกฎ หรือสวิตช์เสียง / LINE OA อย่างรวดเร็ว (เฉพาะ Admin / Head)
     */
    public function toggleRule(Request $request, int $id)
    {
        $this->assertAdminOrHead($request);

        $validated = $request->validate([
            'ward_code' => 'required|string|max:20',
            'field' => 'required|in:is_active,play_sound,notify_line',
            'value' => 'required|boolean',
        ]);

        $wardCode = $validated['ward_code'];
        $rule = IpdMonitorRule::findOrFail($id);

        if ($rule->ward_code === null) {
            $this->ensureWardRulesInitialized($wardCode);
            $rule = IpdMonitorRule::where('ward_code', $wardCode)
                ->where('rule_name', $rule->rule_name)
                ->where('target_field', $rule->target_field)
                ->firstOrFail();
        }

        $rule->update([$validated['field'] => $validated['value']]);

        return response()->json([
            'success' => true,
            'rules' => IpdMonitorRule::where('ward_code', $wardCode)->orderBy('sort_order')->orderBy('id')->get(),
        ]);
    }

    /**
     * ลบรายการแจ้งเตือนออกจากตึก (เฉพาะ Admin / Head)
     */
    public function destroyRule(Request $request, int $id)
    {
        $this->assertAdminOrHead($request);
        $wardCode = trim((string) $request->query('ward_code', '03'));

        $rule = IpdMonitorRule::findOrFail($id);
        if ($rule->ward_code === null) {
            $this->ensureWardRulesInitialized($wardCode);
            $rule = IpdMonitorRule::where('ward_code', $wardCode)
                ->where('rule_name', $rule->rule_name)
                ->where('target_field', $rule->target_field)
                ->first();
        }

        if ($rule && $rule->ward_code !== null) {
            $rule->delete();
        }

        return response()->json([
            'success' => true,
            'rules' => IpdMonitorRule::where('ward_code', $wardCode)->orderBy('sort_order')->orderBy('id')->get(),
        ]);
    }

    /**
     * รีเซ็ตกฎของตึกกลับเป็นค่ามาตรฐานโรงพยาบาล (เฉพาะ Admin / Head)
     */
    public function resetWardRules(Request $request)
    {
        $this->assertAdminOrHead($request);
        $wardCode = trim((string) $request->input('ward_code', '03'));

        IpdMonitorRule::where('ward_code', $wardCode)->delete();
        $rules = IpdMonitorRule::whereNull('ward_code')->orderBy('sort_order')->orderBy('id')->get();

        return response()->json([
            'success' => true,
            'message' => 'รีเซ็ตรายการแจ้งเตือนกลับเป็นค่ามาตรฐานเริ่มต้นเรียบร้อยแล้ว',
            'rules' => $rules,
        ]);
    }

    /**
     * กดรับทราบแจ้งเตือนบนการ์ดเตียงเพื่อหยุดไฟกะพริบ/เสียงเตือนชั่วคราว (Acknowledge)
     */
    public function acknowledgeAlert(Request $request)
    {
        $validated = $request->validate([
            'ward_code' => 'required|string|max:20',
            'an' => 'required|string|max:20',
            'bedno' => 'nullable|string|max:30',
            'signatures' => 'required|array|min:1',
            'signatures.*' => 'string|max:190',
            'mute_minutes' => 'nullable|integer|min:10|max:720',
        ]);

        $minutes = (int) ($validated['mute_minutes'] ?? 60);
        $expiresAt = now()->addMinutes($minutes);

        foreach ($validated['signatures'] as $sig) {
            IpdMonitorAcknowledgement::updateOrCreate(
                [
                    'ward_code' => $validated['ward_code'],
                    'action_type' => 'ack',
                    'alert_signature' => $sig,
                ],
                [
                    'an' => $validated['an'],
                    'bedno' => $validated['bedno'] ?? null,
                    'actor_id' => $request->user()?->id,
                    'expires_at' => $expiresAt,
                ]
            );
        }

        $activeAcks = IpdMonitorAcknowledgement::where('ward_code', $validated['ward_code'])
            ->where('action_type', 'ack')
            ->where('expires_at', '>=', now())
            ->pluck('expires_at', 'alert_signature');

        return response()->json([
            'success' => true,
            'acknowledged_signatures' => $activeAcks,
        ]);
    }

    /**
     * ส่งแจ้งเตือนผู้ป่วยวิกฤต/ค่าผิดปกติเข้า LINE OA ของแพทย์และพยาบาลที่ผูกบัญชีไว้ (พร้อมระบบป้องกันส่งซ้ำ Cooldown)
     */
    public function dispatchLineAlerts(Request $request, LineOaMessagingService $lineService)
    {
        $validated = $request->validate([
            'ward_code' => 'required|string|max:20',
            'ward_name' => 'required|string|max:120',
            'alerts' => 'required|array|min:1|max:20',
            'alerts.*.an' => 'required|string|max:20',
            'alerts.*.bedno' => 'required|string|max:40',
            'alerts.*.patient_name' => 'required|string|max:150',
            'alerts.*.age_y' => 'nullable|integer',
            'alerts.*.doctor_name' => 'nullable|string|max:150',
            'alerts.*.vitals_summary' => 'nullable|string|max:250',
            'alerts.*.signature' => 'required|string|max:190',
            'alerts.*.items' => 'required|array|min:1',
            'alerts.*.items.*' => 'string|max:200',
        ]);

        $wardCode = $validated['ward_code'];
        $setting = $this->resolveWardSetting($wardCode);

        if (!$setting->line_notify_enabled || !$lineService->isConfigured()) {
            return response()->json(['sent' => 0, 'reason' => 'disabled_or_unconfigured']);
        }

        $recipients = $this->resolveLineRecipients($setting);
        if ($recipients->isEmpty()) {
            return response()->json(['sent' => 0, 'reason' => 'no_recipients']);
        }

        $cooldownMins = max(5, (int) ($setting->line_cooldown_minutes ?: 180));
        $monitorUrl = rtrim(config('app.url', $request->getSchemeAndHttpHost()), '/') . "/hosinfo/ipd?ward={$wardCode}&monitor=1";
        $sentAlerts = 0;

        foreach ($validated['alerts'] as $al) {
            $sig = $al['signature'];
            $lockKey = "ipd_line_alert:{$wardCode}:{$sig}";

            if (!Cache::add($lockKey, true, now()->addSeconds(30))) {
                continue;
            }

            $alreadySent = IpdMonitorAcknowledgement::where('ward_code', $wardCode)
                ->where('action_type', 'line_sent')
                ->where('alert_signature', $sig)
                ->where('expires_at', '>=', now())
                ->exists();

            if ($alreadySent) {
                continue;
            }

            // บันทึก Cooldown ก่อนส่งเพื่อป้องกันหลายหน้าจอส่งซ้ำพร้อมกัน
            IpdMonitorAcknowledgement::create([
                'ward_code' => $wardCode,
                'an' => $al['an'],
                'bedno' => $al['bedno'],
                'action_type' => 'line_sent',
                'alert_signature' => $sig,
                'expires_at' => now()->addMinutes($cooldownMins),
            ]);

            $flex = $this->buildBedAlertFlexCard(
                wardName: $validated['ward_name'],
                bedno: $al['bedno'],
                patientName: $al['patient_name'],
                an: $al['an'],
                ageY: $al['age_y'] ?? null,
                doctorName: $al['doctor_name'] ?? '-',
                vitalsSummary: $al['vitals_summary'] ?? '-',
                alertItems: $al['items'],
                monitorUrl: $monitorUrl
            );

            foreach ($recipients as $user) {
                $lineService->pushMessages(
                    (string) $user->line_user_id,
                    [$flex],
                    null,
                    $user->id,
                    'user',
                    'ipd_bed_alert',
                    "แจ้งเตือนเตียง {$al['bedno']} ({$validated['ward_name']}) AN {$al['an']}"
                );
            }

            $sentAlerts++;
        }

        return response()->json(['sent' => $sentAlerts, 'recipients_count' => $recipients->count()]);
    }

    /**
     * ทดสอบส่งการ์ดแจ้งเตือนมอนิเตอร์เตียงผู้ป่วยในเข้า LINE OA ของแพทย์/พยาบาลที่ตั้งค่าไว้ (เฉพาะ Admin / Head)
     */
    public function testLineAlert(Request $request, LineOaMessagingService $lineService)
    {
        $actor = $this->assertAdminOrHead($request);
        $wardCode = trim((string) $request->input('ward_code', '03'));
        $wardName = trim((string) $request->input('ward_name', "ตึก {$wardCode}"));

        if (!$lineService->isConfigured()) {
            return response()->json([
                'success' => false,
                'message' => 'ยังไม่ได้ตั้งค่า LINE OA Channel Access Token ในเมนูตั้งค่า LINE OA สมาชิก',
            ], 422);
        }

        $setting = $this->resolveWardSetting($wardCode);
        $recipients = $this->resolveLineRecipients($setting);

        // หากยังไม่ได้เลือกรายชื่อ แต่ตัวผู้กดทดสอบผูก LINE ไว้แล้ว ให้ทดสอบส่งหาผู้กดได้
        if ($recipients->isEmpty() && !empty($actor->line_user_id)) {
            $recipients = collect([$actor]);
        }

        if ($recipients->isEmpty()) {
            return response()->json([
                'success' => false,
                'message' => 'กรุณาเลือกหน่วยงานหรือรายชื่อแพทย์/พยาบาลที่ผูกบัญชี LINE OA อย่างน้อย 1 ท่าน แล้วกดบันทึกก่อนทดสอบ',
            ], 422);
        }

        $monitorUrl = rtrim(config('app.url', $request->getSchemeAndHttpHost()), '/') . "/hosinfo/ipd?ward={$wardCode}&monitor=1";
        $flex = $this->buildBedAlertFlexCard(
            wardName: $wardName,
            bedno: 'TEST-01',
            patientName: 'ผู้ป่วยทดสอบระบบมอนิเตอร์เตียง',
            an: '000000000',
            ageY: 65,
            doctorName: $actor->name,
            vitalsSummary: 'T 39.2°C • PR 132 • RR 26 • BP 88/54 • SpO2 91% (MEWS 7)',
            alertItems: ['[ทดสอบ] อุณหภูมิวิกฤต 39.2°C', '[ทดสอบ] ความดันต่ำวิกฤต SBP 88 mmHg'],
            monitorUrl: $monitorUrl
        );

        $sentCount = 0;
        foreach ($recipients as $user) {
            $ok = $lineService->pushMessages(
                (string) $user->line_user_id,
                [$flex],
                null,
                $user->id,
                'user',
                'ipd_bed_alert_test',
                "ทดสอบแจ้งเตือน IPD Bed Monitor ({$wardName}) ถึง {$user->name}"
            );
            if ($ok) {
                $sentCount++;
            }
        }

        return response()->json([
            'success' => $sentCount > 0,
            'message' => $sentCount > 0
                ? "ส่งการ์ดทดสอบแจ้งเตือนเตียงเข้า LINE OA สำเร็จ ({$sentCount} ท่าน)"
                : 'ส่งข้อความไม่สำเร็จ กรุณาตรวจสอบ Channel Access Token',
        ]);
    }

    private function resolveLineRecipients(IpdMonitorSetting $setting)
    {
        $deptIds = $setting->line_notify_department_ids ?? [];
        $userIds = $setting->line_notify_user_ids ?? [];

        if (empty($deptIds) && empty($userIds)) {
            return collect();
        }

        return User::where('is_active', 1)
            ->whereNotNull('line_user_id')
            ->where('line_user_id', '!=', '')
            ->where(function ($q) use ($deptIds, $userIds) {
                if (!empty($userIds)) {
                    $q->whereIn('id', $userIds);
                }
                if (!empty($deptIds)) {
                    $q->orWhereIn('department_id', $deptIds);
                }
            })
            ->get(['id', 'name', 'line_user_id']);
    }

    private function buildBedAlertFlexCard(
        string $wardName,
        string $bedno,
        string $patientName,
        string $an,
        ?int $ageY,
        string $doctorName,
        string $vitalsSummary,
        array $alertItems,
        string $monitorUrl
    ): array {
        $bulletLines = implode("\n", array_map(fn ($i) => "• {$i}", $alertItems));
        $ageText = $ageY !== null ? " ({$ageY} ปี)" : '';

        $bubble = [
            'type' => 'bubble',
            'size' => 'mega',
            'header' => [
                'type' => 'box',
                'layout' => 'vertical',
                'backgroundColor' => '#DC2626',
                'paddingAll' => '14px',
                'contents' => [
                    [
                        'type' => 'text',
                        'text' => "🚨 แจ้งเตือนเตียงผู้ป่วยใน ({$wardName})",
                        'color' => '#FFFFFF',
                        'weight' => 'bold',
                        'size' => 'md',
                        'wrap' => true,
                    ],
                    [
                        'type' => 'text',
                        'text' => "เตียง {$bedno} • AN {$an}",
                        'color' => '#FEE2E2',
                        'weight' => 'bold',
                        'size' => 'sm',
                    ],
                ],
            ],
            'body' => [
                'type' => 'box',
                'layout' => 'vertical',
                'spacing' => 'sm',
                'paddingAll' => '15px',
                'contents' => [
                    [
                        'type' => 'text',
                        'text' => "{$patientName}{$ageText}",
                        'weight' => 'bold',
                        'size' => 'md',
                        'color' => '#111827',
                        'wrap' => true,
                    ],
                    [
                        'type' => 'text',
                        'text' => "แพทย์เจ้าของไข้: {$doctorName}",
                        'size' => 'sm',
                        'color' => '#4B5563',
                        'wrap' => true,
                    ],
                    ['type' => 'separator', 'margin' => 'md'],
                    [
                        'type' => 'box',
                        'layout' => 'vertical',
                        'margin' => 'md',
                        'backgroundColor' => '#FEF2F2',
                        'cornerRadius' => '8px',
                        'paddingAll' => '10px',
                        'contents' => [
                            [
                                'type' => 'text',
                                'text' => 'รายการความผิดปกติที่ตรวจพบ:',
                                'size' => 'sm',
                                'weight' => 'bold',
                                'color' => '#991B1B',
                                'wrap' => true,
                            ],
                            [
                                'type' => 'text',
                                'text' => $bulletLines,
                                'size' => 'sm',
                                'weight' => 'bold',
                                'color' => '#DC2626',
                                'margin' => 'xs',
                                'wrap' => true,
                            ],
                        ],
                    ],
                    [
                        'type' => 'text',
                        'text' => "V/S ล่าสุด: {$vitalsSummary}",
                        'size' => 'sm',
                        'color' => '#374151',
                        'margin' => 'md',
                        'wrap' => true,
                    ],
                    [
                        'type' => 'text',
                        'text' => 'เวลาแจ้งเตือน: ' . now()->format('d/m/') . (now()->year + 543) . ' ' . now()->format('H:i น.'),
                        'size' => 'xs',
                        'color' => '#9CA3AF',
                        'margin' => 'xs',
                        'wrap' => true,
                    ],
                ],
            ],
        ];

        if (preg_match('/^https?:\/\//i', $monitorUrl)) {
            $bubble['footer'] = [
                'type' => 'box',
                'layout' => 'vertical',
                'paddingAll' => '12px',
                'contents' => [
                    [
                        'type' => 'button',
                        'style' => 'primary',
                        'height' => 'sm',
                        'color' => '#DC2626',
                        'action' => [
                            'type' => 'uri',
                            'label' => 'ดูหน้าจอมอนิเตอร์',
                            'uri' => $monitorUrl,
                        ],
                    ],
                ],
            ];
        }

        return [
            'type' => 'flex',
            'altText' => mb_substr("🚨 แจ้งเตือน {$wardName} เตียง {$bedno}: {$patientName}", 0, 390),
            'contents' => $bubble,
        ];
    }
}
