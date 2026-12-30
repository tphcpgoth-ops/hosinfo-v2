<?php

namespace App\Http\Controllers;

use App\Models\Department;
use App\Models\ReplicateMonitorEvent;
use App\Models\ReplicateMonitorSetting;
use App\Models\User;
use App\Services\LineOaMessagingService;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Http;
use Inertia\Inertia;

class ReplicateMonitorController extends Controller
{
    private function assertMonitorAccess(Request $request): User
    {
        $user = $request->user();
        if (!$user || !$user->isReplicateMonitorStaff()) {
            abort(403, 'เฉพาะผู้ดูแลระบบ (Admin) หรือเจ้าหน้าที่กลุ่มงานสุขภาพดิจิทัลที่ได้รับสิทธิ์เท่านั้น');
        }
        return $user;
    }

    private function hosxpApiBaseUrl(): string
    {
        return rtrim((string) env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800'), '/');
    }

    public function getSettingsSnapshot(): array
    {
        $map = ReplicateMonitorSetting::getAllMap();

        return [
            'line_alert_enabled' => ($map['line_alert_enabled'] ?? '1') === '1',
            'warn_threshold' => max(1, (int) ($map['warn_threshold'] ?? 3)),
            'critical_threshold' => max(1, (int) ($map['critical_threshold'] ?? 10)),
            'cooldown_minutes' => max(1, (int) ($map['cooldown_minutes'] ?? 15)),
            'notify_admins' => ($map['notify_admins'] ?? '1') === '1',
            'notify_department_ids' => ReplicateMonitorSetting::getIntArray('notify_department_ids'),
            'notify_user_ids' => ReplicateMonitorSetting::getIntArray('notify_user_ids'),
            'allowed_department_ids' => ReplicateMonitorSetting::getIntArray('allowed_department_ids'),
            'allowed_user_ids' => ReplicateMonitorSetting::getIntArray('allowed_user_ids'),
            'announce_text' => $map['announce_text']
                ?? 'ระบบ Server Monitor เพื่อตรวจสอบสถานะการสำรองข้อมูล HOSxP ระหว่างเครื่องหลัก (10.10.10.10) กับเครื่องสำรอง (10.10.10.20)',
            'confirm_strikes' => max(1, (int) ($map['confirm_strikes'] ?? 3)),
            'consecutive_failures' => max(0, (int) ($map['consecutive_failures'] ?? 0)),
            'consecutive_recoveries' => max(0, (int) ($map['consecutive_recoveries'] ?? 0)),
            'last_alert_state' => $map['last_alert_state'] ?? 'OK',
            'last_alert_sent_at' => $map['last_alert_sent_at'] ?? '',
        ];
    }

    /**
     * หน้าหลัก Live Replicate Server Monitor (รองรับทั้งโหมดปกติและโหมดเต็มจอ NOC/TV ?fullscreen=1)
     */
    public function index(Request $request, LineOaMessagingService $lineService)
    {
        $this->assertMonitorAccess($request);
        $settings = $this->getSettingsSnapshot();

        $departments = Department::orderBy('dp_name')->get(['id', 'dp_name']);
        $users = User::where('is_active', 1)
            ->orderBy('name')
            ->get(['id', 'name', 'role', 'department_id', 'line_user_id', 'line_display_name']);

        $recentEvents = ReplicateMonitorEvent::query()
            ->orderByDesc('id')
            ->limit(25)
            ->get();

        return Inertia::render('replicate-monitor/index', [
            'settings' => $settings,
            'departments' => $departments,
            'users' => $users,
            'recentEvents' => $recentEvents,
            'lineConfigured' => $lineService->isConfigured(),
            'isAdmin' => $request->user()->role === 'admin',
            'hospitalName' => config('hospital.name', 'โรงพยาบาลสมเด็จพระยุพราชตะพานหิน'),
            'initialFullscreen' => $request->boolean('fullscreen', false),
        ]);
    }

    /**
     * API ดึงสถานะเปรียบเทียบสดจาก hosxp-api-py314 พร้อมตรวจเงื่อนไขส่งแจ้งเตือน LINE OA อัตโนมัติ
     */
    public function fetchStatus(Request $request, LineOaMessagingService $lineService)
    {
        $this->assertMonitorAccess($request);

        $mode = $request->input('mode', 'today') === 'full' ? 'full' : 'today';
        $force = $request->boolean('force', false);

        $result = $this->pullAndEvaluateSnapshot($mode, $force, $lineService);
        return response()->json($result);
    }

    /**
     * ฟังก์ชันกลางสำหรับดึงข้อมูลเปรียบเทียบจาก FastAPI และประเมินการแจ้งเตือน LINE OA (เรียกใช้ได้ทั้งจากเว็บและ Artisan Scheduler)
     */
    public function pullAndEvaluateSnapshot(
        string $mode,
        bool $force,
        LineOaMessagingService $lineService
    ): array {
        $settings = $this->getSettingsSnapshot();
        $apiUrl = $this->hosxpApiBaseUrl();
        $timeout = $mode === 'full' ? 60 : 24;

        try {
            $res = Http::retry(2, 350, throw: false)
                ->timeout($timeout)
                ->get($apiUrl . '/api/v1/replicate-monitor/status', [
                    'mode' => $mode,
                    'force' => $force ? 'true' : 'false',
                    'warn_threshold' => $settings['warn_threshold'],
                    'critical_threshold' => $settings['critical_threshold'],
                ]);

            if (!$res->successful()) {
                return [
                    'success' => false,
                    'api_offline' => true,
                    'overall_status' => 'OFFLINE',
                    'overall_message' => 'ไม่สามารถเชื่อมต่อบริการ hosxp-api-py314 (' . $apiUrl . ') HTTP ' . $res->status(),
                ];
            }

            $snapshot = $res->json();
            $this->evaluateLineAlertFromSnapshot($snapshot, $settings, $lineService);

            return [
                'success' => true,
                'api_offline' => false,
                ...$snapshot,
            ];
        } catch (\Exception $e) {
            return [
                'success' => false,
                'api_offline' => true,
                'overall_status' => 'OFFLINE',
                'overall_message' => 'ไม่สามารถติดต่อบริการ hosxp-api-py314 (' . $apiUrl . ') ได้ในขณะนี้',
            ];
        }
    }

    private function resolveLineRecipients(array $settings): Collection
    {
        $includeAdmins = !empty($settings['notify_admins']);
        $deptIds = $settings['notify_department_ids'] ?? [];
        $userIds = $settings['notify_user_ids'] ?? [];

        if (!$includeAdmins && empty($deptIds) && empty($userIds)) {
            return collect();
        }

        return User::where('is_active', 1)
            ->whereNotNull('line_user_id')
            ->where('line_user_id', '!=', '')
            ->where(function ($q) use ($includeAdmins, $deptIds, $userIds) {
                $added = false;
                if ($includeAdmins) {
                    $q->where('role', 'admin');
                    $added = true;
                }
                if (!empty($deptIds)) {
                    $added ? $q->orWhereIn('department_id', $deptIds) : $q->whereIn('department_id', $deptIds);
                    $added = true;
                }
                if (!empty($userIds)) {
                    $added ? $q->orWhereIn('id', $userIds) : $q->whereIn('id', $userIds);
                }
            })
            ->get(['id', 'name', 'line_user_id']);
    }

    private function evaluateLineAlertFromSnapshot(
        array $snapshot,
        array $settings,
        LineOaMessagingService $lineService
    ): void {
        $overall = (string) ($snapshot['overall_status'] ?? 'OK');
        $prevState = (string) ($settings['last_alert_state'] ?? 'OK');
        $lastSentStr = (string) ($settings['last_alert_sent_at'] ?? '');
        $cooldownMins = max(1, (int) ($settings['cooldown_minutes'] ?? 15));
        $requiredStrikes = max(1, (int) ($settings['confirm_strikes'] ?? 3));
        $failStreak = max(0, (int) ($settings['consecutive_failures'] ?? 0));
        $okStreak = max(0, (int) ($settings['consecutive_recoveries'] ?? 0));
        $ovstDiff = (int) ($snapshot['ovst_diff'] ?? 0);
        $maxDiff = (int) ($snapshot['max_abs_diff'] ?? 0);
        $msg = (string) ($snapshot['overall_message'] ?? '');

        // Anti-Flapping / Hysteresis: ต้องตรวจพบผิดปกติติดต่อกันครบ $requiredStrikes ครั้ง (เช่น 3 รอบติดกัน) ก่อนยืนยันส่งแจ้งเตือน
        if (in_array($overall, ['CRITICAL', 'OFFLINE'], true)) {
            $failStreak++;
            ReplicateMonitorSetting::setMany([
                'consecutive_failures' => (string) $failStreak,
                'consecutive_recoveries' => '0',
            ]);

            if ($failStreak < $requiredStrikes) {
                return;
            }

            $cooldownPassed = true;
            if ($lastSentStr !== '') {
                try {
                    $lastDt = Carbon::parse($lastSentStr);
                    $cooldownPassed = $lastDt->diffInMinutes(now()) >= $cooldownMins;
                } catch (\Exception $e) {
                    $cooldownPassed = true;
                }
            }

            // เคารพ Cooldown เสมอ แม้จะเพิ่งสลับสถานะ เพื่อป้องกันการส่ง LINE รัวสลับไปมา
            if ($prevState !== 'ALERT' && $cooldownPassed) {
                $sentCount = 0;
                if (!empty($settings['line_alert_enabled']) && $lineService->isConfigured()) {
                    $recipients = $this->resolveLineRecipients($settings);
                    if ($recipients->isNotEmpty()) {
                        $flex = $this->buildReplicateFlexCard(
                            isRecovery: false,
                            title: $overall === 'OFFLINE'
                                ? '🚨 เซิร์ฟเวอร์ฐานข้อมูลขาดการเชื่อมต่อ!'
                                : '🚨 Replicate Server ข้อมูลตามหลังเกินเกณฑ์!',
                            snapshot: $snapshot
                        );
                        foreach ($recipients as $u) {
                            $ok = $lineService->pushMessages(
                                (string) $u->line_user_id,
                                [$flex],
                                null,
                                $u->id,
                                'user',
                                'replicate_alert',
                                "แจ้งเตือน Replicate Monitor ({$overall}) ถึง {$u->name}"
                            );
                            if ($ok) {
                                $sentCount++;
                            }
                        }
                    }
                }

                ReplicateMonitorEvent::create([
                    'event_type' => $overall === 'OFFLINE' ? 'alert_offline' : 'alert_lag',
                    'overall_status' => $overall,
                    'ovst_diff' => $ovstDiff,
                    'max_abs_diff' => $maxDiff,
                    'summary_message' => $msg,
                    'line_sent_count' => $sentCount,
                    'details' => [
                        'main_online' => $snapshot['main_server']['online'] ?? null,
                        'main_error' => $snapshot['main_server']['error'] ?? null,
                        'replicate_online' => $snapshot['replicate_server']['online'] ?? null,
                        'replicate_error' => $snapshot['replicate_server']['error'] ?? null,
                    ],
                ]);

                ReplicateMonitorSetting::setMany([
                    'last_alert_state' => 'ALERT',
                    'last_alert_sent_at' => now()->toDateTimeString(),
                ]);
            } elseif ($prevState === 'ALERT' && $cooldownPassed) {
                $sentCount = 0;
                if (!empty($settings['line_alert_enabled']) && $lineService->isConfigured()) {
                    $recipients = $this->resolveLineRecipients($settings);
                    if ($recipients->isNotEmpty()) {
                        $flex = $this->buildReplicateFlexCard(
                            isRecovery: false,
                            title: $overall === 'OFFLINE'
                                ? '🚨 [เตือนซ้ำ] ฐานข้อมูลยังขาดการเชื่อมต่อ'
                                : '🚨 [เตือนซ้ำ] Replicate ยังตามหลังเกินเกณฑ์',
                            snapshot: $snapshot
                        );
                        foreach ($recipients as $u) {
                            if ($lineService->pushMessages((string) $u->line_user_id, [$flex], null, $u->id, 'user', 'replicate_alert_repeat', "เตือนซ้ำ Replicate Monitor ถึง {$u->name}")) {
                                $sentCount++;
                            }
                        }
                    }
                }
                ReplicateMonitorSetting::setMany([
                    'last_alert_sent_at' => now()->toDateTimeString(),
                ]);
            }
        } elseif ($overall === 'OK') {
            $okStreak++;
            ReplicateMonitorSetting::setMany([
                'consecutive_failures' => '0',
                'consecutive_recoveries' => (string) $okStreak,
            ]);

            // ต้องกลับมา OK ติดต่อกันอย่างน้อย 2 รอบ จึงยืนยันว่าหายดีจริงและส่งแจ้ง Recovery
            if ($prevState === 'ALERT' && $okStreak >= 2) {
                $sentCount = 0;
                if (!empty($settings['line_alert_enabled']) && $lineService->isConfigured()) {
                    $recipients = $this->resolveLineRecipients($settings);
                    if ($recipients->isNotEmpty()) {
                        $flex = $this->buildReplicateFlexCard(
                            isRecovery: true,
                            title: '✅ Replicate Server กลับมาซิงค์ปกติแล้ว',
                            snapshot: $snapshot
                        );
                        foreach ($recipients as $u) {
                            $ok = $lineService->pushMessages(
                                (string) $u->line_user_id,
                                [$flex],
                                null,
                                $u->id,
                                'user',
                                'replicate_recovered',
                                "แจ้งสถานะ Replicate กลับมาปกติ ถึง {$u->name}"
                            );
                            if ($ok) {
                                $sentCount++;
                            }
                        }
                    }
                }

                ReplicateMonitorEvent::create([
                    'event_type' => 'recovered',
                    'overall_status' => 'OK',
                    'ovst_diff' => $ovstDiff,
                    'max_abs_diff' => $maxDiff,
                    'summary_message' => 'ระบบ Replicate ระหว่างเครื่องหลักและเครื่องสำรองกลับมาซิงค์ตรงกันตามปกติแล้ว',
                    'line_sent_count' => $sentCount,
                ]);

                ReplicateMonitorSetting::setMany([
                    'last_alert_state' => 'OK',
                ]);
            }
        }
    }

    /**
     * บันทึกการตั้งค่าระบบ Replicate Monitor & เกณฑ์แจ้งเตือน LINE OA
     */
    public function saveSettings(Request $request)
    {
        $user = $this->assertMonitorAccess($request);

        $validated = $request->validate([
            'line_alert_enabled' => 'required|boolean',
            'warn_threshold' => 'required|integer|min:1|max:10000',
            'critical_threshold' => 'required|integer|min:1|max:100000',
            'cooldown_minutes' => 'required|integer|min:1|max:1440',
            'notify_admins' => 'required|boolean',
            'notify_department_ids' => 'nullable|array',
            'notify_department_ids.*' => 'integer',
            'notify_user_ids' => 'nullable|array',
            'notify_user_ids.*' => 'integer',
            'allowed_department_ids' => 'nullable|array',
            'allowed_department_ids.*' => 'integer',
            'allowed_user_ids' => 'nullable|array',
            'allowed_user_ids.*' => 'integer',
            'announce_text' => 'required|string|max:500',
        ]);

        $pairs = [
            'line_alert_enabled' => $validated['line_alert_enabled'] ? '1' : '0',
            'warn_threshold' => (string) $validated['warn_threshold'],
            'critical_threshold' => (string) $validated['critical_threshold'],
            'cooldown_minutes' => (string) $validated['cooldown_minutes'],
            'notify_admins' => $validated['notify_admins'] ? '1' : '0',
            'notify_department_ids' => array_values(array_map('intval', $validated['notify_department_ids'] ?? [])),
            'notify_user_ids' => array_values(array_map('intval', $validated['notify_user_ids'] ?? [])),
            'announce_text' => trim($validated['announce_text']),
        ];

        if ($user->role === 'admin') {
            $pairs['allowed_department_ids'] = array_values(array_map('intval', $validated['allowed_department_ids'] ?? []));
            $pairs['allowed_user_ids'] = array_values(array_map('intval', $validated['allowed_user_ids'] ?? []));
        }

        ReplicateMonitorSetting::setMany($pairs);

        return back()->with('success', 'บันทึกการตั้งค่า Replicate Server Monitor & LINE OA เรียบร้อยแล้ว');
    }

    /**
     * ทดสอบส่งการ์ดแจ้งเตือน Replicate Server Monitor เข้า LINE OA
     */
    public function testLineAlert(Request $request, LineOaMessagingService $lineService)
    {
        $actor = $this->assertMonitorAccess($request);

        if (!$lineService->isConfigured()) {
            return response()->json([
                'success' => false,
                'message' => 'ยังไม่ได้ตั้งค่า LINE OA Channel Access Token ในเมนูตั้งค่า LINE OA สมาชิก',
            ], 422);
        }

        $settings = $this->getSettingsSnapshot();
        $recipients = $this->resolveLineRecipients($settings);
        if ($recipients->isEmpty() && !empty($actor->line_user_id)) {
            $recipients = collect([$actor]);
        }

        if ($recipients->isEmpty()) {
            return response()->json([
                'success' => false,
                'message' => 'ไม่พบผู้รับที่ผูกบัญชี LINE OA กรุณาผูกบัญชี LINE ในหน้าข้อมูลส่วนตัวก่อนทดสอบ',
            ], 422);
        }

        $mockSnapshot = [
            'overall_status' => 'CRITICAL',
            'overall_message' => '[ทดสอบระบบแจ้งเตือน] จำลองเหตุการณ์ Replicate Server ข้อมูลตามหลังเครื่องหลัก (-15 แถว)',
            'ovst_diff' => 15,
            'max_abs_diff' => 15,
            'main_server' => ['host' => '10.10.10.10', 'online' => true, 'latency_ms' => 18.5],
            'replicate_server' => ['host' => '10.10.10.20', 'online' => true, 'latency_ms' => 21.2],
        ];

        $flex = $this->buildReplicateFlexCard(
            isRecovery: false,
            title: '🔔 [ทดสอบ] แจ้งเตือน Replicate Monitor',
            snapshot: $mockSnapshot
        );

        $sentCount = 0;
        foreach ($recipients as $u) {
            $ok = $lineService->pushMessages(
                (string) $u->line_user_id,
                [$flex],
                null,
                $u->id,
                'user',
                'replicate_alert_test',
                "ทดสอบแจ้งเตือน Replicate Monitor ถึง {$u->name}"
            );
            if ($ok) {
                $sentCount++;
            }
        }

        ReplicateMonitorEvent::create([
            'event_type' => 'test_alert',
            'overall_status' => 'OK',
            'ovst_diff' => 0,
            'max_abs_diff' => 0,
            'summary_message' => "ทดสอบส่งแจ้งเตือน LINE OA โดย {$actor->name} (สำเร็จ {$sentCount} ท่าน)",
            'line_sent_count' => $sentCount,
        ]);

        return response()->json([
            'success' => $sentCount > 0,
            'message' => $sentCount > 0
                ? "ส่งการ์ดทดสอบ Replicate Monitor เข้า LINE OA สำเร็จ ({$sentCount} ท่าน)"
                : 'ไม่สามารถส่งข้อความได้ กรุณาตรวจสอบ Channel Access Token',
        ]);
    }

    private function buildReplicateFlexCard(bool $isRecovery, string $title, array $snapshot): array
    {
        $headerColor = $isRecovery ? '#15803D' : '#DC2626';
        $mainSrv = $snapshot['main_server'] ?? [];
        $repSrv = $snapshot['replicate_server'] ?? [];
        $mainHost = (string) ($mainSrv['host'] ?? '10.10.10.10');
        $repHost = (string) ($repSrv['host'] ?? '10.10.10.20');
        $mainStatus = !empty($mainSrv['online']) ? 'Online (' . ($mainSrv['latency_ms'] ?? '-') . ' ms)' : '❌ Offline';
        $repStatus = !empty($repSrv['online']) ? 'Online (' . ($repSrv['latency_ms'] ?? '-') . ' ms)' : '❌ Offline';
        $ovstDiff = (int) ($snapshot['ovst_diff'] ?? 0);
        $summaryMsg = (string) ($snapshot['overall_message'] ?? '-');
        $monitorUrl = rtrim((string) config('app.url', url('/')), '/') . '/replicate-monitor';

        $rows = [
            $this->flexRow('เครื่องหลัก', "{$mainHost} • {$mainStatus}"),
            $this->flexRow('เครื่องสำรอง', "{$repHost} • {$repStatus}"),
            $this->flexRow('ผลต่าง OVST', $ovstDiff === 0 ? 'ตรงกัน (0)' : "{$ovstDiff} แถว", !$isRecovery && $ovstDiff !== 0),
            $this->flexRow('เวลาตรวจพบ', now()->format('d/m/') . (now()->year + 543) . ' ' . now()->format('H:i:s น.')),
        ];

        $bubble = [
            'type' => 'bubble',
            'size' => 'mega',
            'header' => [
                'type' => 'box',
                'layout' => 'vertical',
                'backgroundColor' => $headerColor,
                'paddingAll' => '14px',
                'contents' => [
                    [
                        'type' => 'text',
                        'text' => $title,
                        'color' => '#FFFFFF',
                        'weight' => 'bold',
                        'size' => 'md',
                        'wrap' => true,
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
                        'text' => 'HOSxP Replicate Server Monitor',
                        'weight' => 'bold',
                        'size' => 'md',
                        'color' => '#111827',
                        'wrap' => true,
                    ],
                    ['type' => 'separator', 'margin' => 'md'],
                    [
                        'type' => 'box',
                        'layout' => 'vertical',
                        'margin' => 'md',
                        'spacing' => 'sm',
                        'contents' => $rows,
                    ],
                    ['type' => 'separator', 'margin' => 'md'],
                    [
                        'type' => 'text',
                        'text' => $summaryMsg,
                        'size' => 'sm',
                        'color' => $isRecovery ? '#166534' : '#991B1B',
                        'weight' => 'bold',
                        'margin' => 'md',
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
                        'color' => $headerColor,
                        'action' => [
                            'type' => 'uri',
                            'label' => 'เปิดหน้ามอนิเตอร์', // 17 ตัวอักษร ไม่เกินลิมิต 20 ของ LINE
                            'uri' => $monitorUrl,
                        ],
                    ],
                ],
            ];
        }

        return [
            'type' => 'flex',
            'altText' => mb_substr("{$title} — {$summaryMsg}", 0, 390),
            'contents' => $bubble,
        ];
    }

    private function flexRow(string $label, string $value, bool $danger = false): array
    {
        return [
            'type' => 'box',
            'layout' => 'horizontal',
            'alignItems' => 'flex-start',
            'spacing' => 'sm',
            'paddingTop' => '2px',
            'contents' => [
                [
                    'type' => 'text',
                    'text' => $label,
                    'color' => '#6B7280',
                    'size' => 'sm',
                    'flex' => 4,
                    'wrap' => true,
                ],
                [
                    'type' => 'text',
                    'text' => $value,
                    'color' => $danger ? '#DC2626' : '#111827',
                    'weight' => $danger ? 'bold' : 'regular',
                    'size' => 'sm',
                    'flex' => 7,
                    'wrap' => true,
                ],
            ],
        ];
    }
}
