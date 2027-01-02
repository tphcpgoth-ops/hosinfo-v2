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
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Inertia\Inertia;
use PDO;

class ReplicateMonitorController extends Controller
{
    private const MONITOR_TABLES = [
        [
            'no' => 1,
            'table' => 'ovst',
            'label_th' => 'ผู้รับบริการผู้ป่วยนอก (OPD Visit)',
            'full_sql' => "SELECT COUNT(*) AS r_count, CONCAT('vn: ', COALESCE(MAX(vn), '-')) AS last_data FROM ovst",
        ],
        [
            'no' => 2,
            'table' => 'vn_stat',
            'label_th' => 'สถิติและค่าใช้จ่ายราย Visit (OPD)',
            'full_sql' => "SELECT COUNT(*) AS r_count, CONCAT('vn: ', COALESCE(MAX(vn), '-')) AS last_data FROM vn_stat",
        ],
        [
            'no' => 3,
            'table' => 'opitemrece',
            'label_th' => 'รายการยา เวชภัณฑ์ และค่าใช้จ่าย',
            'full_sql' => "SELECT (SELECT COUNT(*) FROM opitemrece) AS r_count, (SELECT COALESCE(MAX(CONCAT(rxdate, ' ', rxtime)), '-') FROM opitemrece WHERE rxdate >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)) AS last_data",
        ],
        [
            'no' => 4,
            'table' => 'ipt',
            'label_th' => 'ทะเบียนรับผู้ป่วยใน (IPD Admit)',
            'full_sql' => "SELECT COUNT(*) AS r_count, CONCAT('an: ', COALESCE(MAX(an), '-')) AS last_data FROM ipt",
        ],
        [
            'no' => 5,
            'table' => 'an_stat',
            'label_th' => 'สถิติและค่าใช้จ่ายผู้ป่วยใน (IPD)',
            'full_sql' => "SELECT COUNT(*) AS r_count, CONCAT('an: ', COALESCE(MAX(an), '-')) AS last_data FROM an_stat",
        ],
        [
            'no' => 6,
            'table' => 'lab_head',
            'label_th' => 'ใบสั่งตรวจทางห้องปฏิบัติการ (Lab)',
            'full_sql' => "SELECT COUNT(*) AS r_count, CONCAT('OrderNo: ', COALESCE(MAX(lab_order_number), '-')) AS last_data FROM lab_head",
        ],
        [
            'no' => 7,
            'table' => 'patient',
            'label_th' => 'ทะเบียนผู้ป่วยทั้งหมดของ รพ.',
            'full_sql' => "SELECT COUNT(*) AS r_count, CAST(MAX(last_update) AS CHAR) AS last_data FROM patient",
        ],
        [
            'no' => 8,
            'table' => 'person',
            'label_th' => 'บัญชีประชากรเขตพื้นที่รับผิดชอบ',
            'full_sql' => "SELECT COUNT(*) AS r_count, CAST(MAX(last_update) AS CHAR) AS last_data FROM person",
        ],
        [
            'no' => 9,
            'table' => 'er_regist',
            'label_th' => 'ทะเบียนอุบัติเหตุและฉุกเฉิน (ER)',
            'full_sql' => "SELECT (SELECT COUNT(*) FROM er_regist) AS r_count, (SELECT COALESCE(CAST(MAX(enter_er_time) AS CHAR), '-') FROM er_regist WHERE vstdate >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)) AS last_data",
        ],
    ];

    private const COMBINED_TODAY_SQL = <<<'SQL'
SELECT
    VERSION() AS ver,
    DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s') AS srv_time,
    (SELECT COUNT(*) FROM ovst WHERE vstdate = CURDATE()) AS ovst_cnt,
    (SELECT CONCAT('vn: ', COALESCE(MAX(vn), '-')) FROM ovst) AS ovst_last,
    (SELECT COUNT(*) FROM vn_stat WHERE vstdate = CURDATE()) AS vn_stat_cnt,
    (SELECT CONCAT('vn: ', COALESCE(MAX(vn), '-')) FROM vn_stat) AS vn_stat_last,
    (SELECT COUNT(*) FROM opitemrece WHERE rxdate = CURDATE()) AS opitemrece_cnt,
    (SELECT COALESCE(MAX(CONCAT(rxdate, ' ', rxtime)), '-') FROM opitemrece WHERE rxdate = CURDATE()) AS opitemrece_last,
    (SELECT COUNT(*) FROM ipt WHERE regdate = CURDATE()) AS ipt_cnt,
    (SELECT CONCAT('an: ', COALESCE(MAX(an), '-')) FROM ipt) AS ipt_last,
    (SELECT COUNT(*) FROM an_stat WHERE regdate = CURDATE()) AS an_stat_cnt,
    (SELECT CONCAT('an: ', COALESCE(MAX(an), '-')) FROM an_stat) AS an_stat_last,
    (SELECT COUNT(*) FROM lab_head WHERE order_date = CURDATE()) AS lab_head_cnt,
    (SELECT CONCAT('OrderNo: ', COALESCE(MAX(lab_order_number), '-')) FROM lab_head) AS lab_head_last,
    (SELECT COUNT(*) FROM patient WHERE last_update >= CURDATE()) AS patient_cnt,
    (SELECT COALESCE(CAST(MAX(last_update) AS CHAR), '-') FROM patient) AS patient_last,
    (SELECT COUNT(*) FROM person WHERE last_update >= CURDATE()) AS person_cnt,
    (SELECT COALESCE(CAST(MAX(last_update) AS CHAR), '-') FROM person) AS person_last,
    (SELECT COUNT(*) FROM er_regist WHERE vstdate = CURDATE()) AS er_regist_cnt,
    (SELECT COALESCE(CAST(MAX(enter_er_time) AS CHAR), '-') FROM er_regist WHERE vstdate = CURDATE()) AS er_regist_last
SQL;

    private function assertMonitorAccess(Request $request): User
    {
        $user = $request->user();
        if (!$user || !$user->isReplicateMonitorStaff()) {
            abort(403, 'เฉพาะผู้ดูแลระบบ (Admin) หรือเจ้าหน้าที่กลุ่มงานสุขภาพดิจิทัลที่ได้รับสิทธิ์เท่านั้น');
        }
        return $user;
    }

    private function assertAdmin(Request $request): User
    {
        $user = $request->user();
        if (!$user || $user->role !== 'admin') {
            abort(403, 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถตั้งค่าการเชื่อมต่อฐานข้อมูลได้');
        }
        return $user;
    }

    private function decryptSecret(?string $encrypted): string
    {
        if (!$encrypted) {
            return '';
        }
        try {
            return Crypt::decryptString($encrypted);
        } catch (\Exception $e) {
            return '';
        }
    }

    /**
     * ดึงค่าตั้งค่าสำหรับส่งไปแสดงผลที่ Frontend (ไม่ส่งรหัสผ่านจริงออกไปยังเบราว์เซอร์)
     */
    public function getPublicSettingsSnapshot(): array
    {
        $map = ReplicateMonitorSetting::getAllMap();

        $mainHost = trim((string) ($map['main_db_host'] ?? '10.10.10.10'));
        $mainPort = max(1, (int) ($map['main_db_port'] ?? 3306));
        $mainName = trim((string) ($map['main_db_name'] ?? 'hos'));
        $mainUser = trim((string) ($map['main_db_user'] ?? ''));
        $mainPass = $this->decryptSecret($map['main_db_pass_enc'] ?? null);

        $repSameAuth = ($map['rep_use_same_auth'] ?? '1') === '1';
        $repHost = trim((string) ($map['rep_db_host'] ?? '10.10.10.20'));
        $repPort = $repSameAuth ? $mainPort : max(1, (int) ($map['rep_db_port'] ?? 3306));
        $repName = $repSameAuth ? $mainName : trim((string) ($map['rep_db_name'] ?? 'hos'));
        $repUser = $repSameAuth ? $mainUser : trim((string) ($map['rep_db_user'] ?? ''));
        $repPass = $repSameAuth ? $mainPass : $this->decryptSecret($map['rep_db_pass_enc'] ?? null);

        $dbConfigured = $mainHost !== '' && $mainName !== '' && $mainUser !== ''
            && $repHost !== '' && $repName !== '' && $repUser !== '';

        return [
            'connection_via' => ($map['connection_via'] ?? 'hosxp_api') === 'direct_pdo' ? 'direct_pdo' : 'hosxp_api',
            'hosxp_api_url' => trim((string) ($map['hosxp_api_url'] ?? 'http://127.0.0.1:8800')),
            'main_db_type' => ($map['main_db_type'] ?? 'mysql') === 'postgresql' ? 'postgresql' : 'mysql',
            'main_db_host' => $mainHost,
            'main_db_port' => $mainPort,
            'main_db_name' => $mainName,
            'main_db_user' => $mainUser,
            'has_main_db_pass' => $mainPass !== '',
            'rep_use_same_auth' => $repSameAuth,
            'rep_db_type' => ($map['rep_db_type'] ?? 'mysql') === 'postgresql' ? 'postgresql' : 'mysql',
            'rep_db_host' => $repHost,
            'rep_db_port' => max(1, (int) ($map['rep_db_port'] ?? 3306)),
            'rep_db_name' => trim((string) ($map['rep_db_name'] ?? 'hos')),
            'rep_db_user' => trim((string) ($map['rep_db_user'] ?? '')),
            'has_rep_db_pass' => $this->decryptSecret($map['rep_db_pass_enc'] ?? null) !== '',
            'db_configured' => $dbConfigured,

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
                ?? "ระบบ Server Monitor เพื่อตรวจสอบสถานะการสำรองข้อมูล HOSxP ระหว่างเครื่องหลัก ({$mainHost}) กับเครื่องสำรอง ({$repHost})",
            'confirm_strikes' => max(1, (int) ($map['confirm_strikes'] ?? 3)),
            'consecutive_failures' => max(0, (int) ($map['consecutive_failures'] ?? 0)),
            'consecutive_recoveries' => max(0, (int) ($map['consecutive_recoveries'] ?? 0)),
            'last_alert_state' => $map['last_alert_state'] ?? 'OK',
            'last_alert_sent_at' => $map['last_alert_sent_at'] ?? '',
        ];
    }

    /**
     * ถอดรหัสชุดข้อมูลการเชื่อมต่อเครื่องหลักและเครื่องสำรองจากฐานข้อมูลโดยตรง (ไม่อ่านจาก .env)
     */
    private function getResolvedDbCredentials(): array
    {
        $map = ReplicateMonitorSetting::getAllMap();

        $mainType = ($map['main_db_type'] ?? 'mysql') === 'postgresql' ? 'postgresql' : 'mysql';
        $mainHost = trim((string) ($map['main_db_host'] ?? ''));
        $mainPort = max(1, (int) ($map['main_db_port'] ?? 3306));
        $mainName = trim((string) ($map['main_db_name'] ?? 'hos'));
        $mainUser = trim((string) ($map['main_db_user'] ?? ''));
        $mainPass = $this->decryptSecret($map['main_db_pass_enc'] ?? null);

        $sameAuth = ($map['rep_use_same_auth'] ?? '1') === '1';
        $repType = $sameAuth ? $mainType : (($map['rep_db_type'] ?? 'mysql') === 'postgresql' ? 'postgresql' : 'mysql');
        $repHost = trim((string) ($map['rep_db_host'] ?? ''));
        $repPort = $sameAuth ? $mainPort : max(1, (int) ($map['rep_db_port'] ?? 3306));
        $repName = $sameAuth ? $mainName : trim((string) ($map['rep_db_name'] ?? 'hos'));
        $repUser = $sameAuth ? $mainUser : trim((string) ($map['rep_db_user'] ?? ''));
        $repPass = $sameAuth ? $mainPass : $this->decryptSecret($map['rep_db_pass_enc'] ?? null);

        $configured = $mainHost !== '' && $mainName !== '' && $mainUser !== ''
            && $repHost !== '' && $repName !== '' && $repUser !== '';

        return [
            'configured' => $configured,
            'connection_via' => ($map['connection_via'] ?? 'hosxp_api') === 'direct_pdo' ? 'direct_pdo' : 'hosxp_api',
            'hosxp_api_url' => rtrim(trim((string) ($map['hosxp_api_url'] ?? 'http://127.0.0.1:8800')), '/'),
            'main_db' => [
                'db_type' => $mainType,
                'host' => $mainHost,
                'port' => $mainPort,
                'database' => $mainName,
                'username' => $mainUser,
                'password' => $mainPass,
            ],
            'replicate_db' => [
                'db_type' => $repType,
                'host' => $repHost,
                'port' => $repPort,
                'database' => $repName,
                'username' => $repUser,
                'password' => $repPass,
            ],
        ];
    }

    /**
     * หน้าหลัก Live Replicate Server Monitor (/replicate-monitor)
     */
    public function index(Request $request, LineOaMessagingService $lineService)
    {
        $this->assertMonitorAccess($request);
        $settings = $this->getPublicSettingsSnapshot();

        $recentEvents = ReplicateMonitorEvent::query()
            ->orderByDesc('id')
            ->limit(25)
            ->get();

        return Inertia::render('replicate-monitor/index', [
            'settings' => $settings,
            'recentEvents' => $recentEvents,
            'lineConfigured' => $lineService->isConfigured(),
            'isAdmin' => $request->user()->role === 'admin',
            'hospitalName' => config('hospital.name', 'โรงพยาบาลสมเด็จพระยุพราชตะพานหิน'),
            'initialFullscreen' => $request->boolean('fullscreen', false),
        ]);
    }

    /**
     * หน้าเพจสำหรับผู้ดูแลระบบ (Admin) ตั้งค่าการเชื่อมต่อ Server Main & Replicate และตั้งค่าแจ้งเตือน LINE OA
     */
    public function adminSettings(Request $request, LineOaMessagingService $lineService)
    {
        $this->assertAdmin($request);
        $settings = $this->getPublicSettingsSnapshot();

        $departments = Department::orderBy('dp_name')->get(['id', 'dp_name']);
        $users = User::where('is_active', 1)
            ->orderBy('name')
            ->get(['id', 'name', 'role', 'department_id', 'line_user_id', 'line_display_name']);

        return Inertia::render('replicate-monitor/settings', [
            'settings' => $settings,
            'departments' => $departments,
            'users' => $users,
            'lineConfigured' => $lineService->isConfigured(),
            'hospitalName' => config('hospital.name', 'โรงพยาบาลสมเด็จพระยุพราชตะพานหิน'),
        ]);
    }

    /**
     * บันทึกการตั้งค่าเชื่อมต่อเครื่อง Main / Replicate และการแจ้งเตือน (เฉพาะ Admin)
     */
    public function saveSettings(Request $request)
    {
        $this->assertAdmin($request);

        $validated = $request->validate([
            'connection_via' => 'required|string|in:hosxp_api,direct_pdo',
            'hosxp_api_url' => 'nullable|string|max:255',
            'main_db_type' => 'required|string|in:mysql,postgresql',
            'main_db_host' => 'required|string|max:150',
            'main_db_port' => 'required|integer|min:1|max:65535',
            'main_db_name' => 'required|string|max:100',
            'main_db_user' => 'required|string|max:100',
            'main_db_password' => 'nullable|string|max:255',

            'rep_use_same_auth' => 'required|boolean',
            'rep_db_type' => 'nullable|string|in:mysql,postgresql',
            'rep_db_host' => 'required|string|max:150',
            'rep_db_port' => 'nullable|integer|min:1|max:65535',
            'rep_db_name' => 'nullable|string|max:100',
            'rep_db_user' => 'nullable|string|max:100',
            'rep_db_password' => 'nullable|string|max:255',

            'line_alert_enabled' => 'required|boolean',
            'warn_threshold' => 'required|integer|min:1|max:10000',
            'critical_threshold' => 'required|integer|min:1|max:100000',
            'cooldown_minutes' => 'required|integer|min:1|max:1440',
            'confirm_strikes' => 'nullable|integer|min:1|max:20',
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
        ], [
            'main_db_host.required' => 'กรุณาระบุ IP หรือ Hostname ของเครื่องแม่ข่ายหลัก (Main Server)',
            'main_db_user.required' => 'กรุณาระบุ Username สำหรับเชื่อมต่อฐานข้อมูลหลัก',
            'rep_db_host.required' => 'กรุณาระบุ IP หรือ Hostname ของเครื่องแม่ข่ายสำรอง (Replicate Server)',
        ]);

        $pairs = [
            'connection_via' => $validated['connection_via'],
            'hosxp_api_url' => rtrim(trim((string) ($validated['hosxp_api_url'] ?? 'http://127.0.0.1:8800')), '/'),
            'main_db_type' => $validated['main_db_type'],
            'main_db_host' => trim($validated['main_db_host']),
            'main_db_port' => (string) $validated['main_db_port'],
            'main_db_name' => trim($validated['main_db_name']),
            'main_db_user' => trim($validated['main_db_user']),

            'rep_use_same_auth' => $validated['rep_use_same_auth'] ? '1' : '0',
            'rep_db_type' => $validated['rep_db_type'] ?? $validated['main_db_type'],
            'rep_db_host' => trim($validated['rep_db_host']),
            'rep_db_port' => (string) ($validated['rep_db_port'] ?? $validated['main_db_port']),
            'rep_db_name' => trim((string) ($validated['rep_db_name'] ?? $validated['main_db_name'])),
            'rep_db_user' => trim((string) ($validated['rep_db_user'] ?? $validated['main_db_user'])),

            'line_alert_enabled' => $validated['line_alert_enabled'] ? '1' : '0',
            'warn_threshold' => (string) $validated['warn_threshold'],
            'critical_threshold' => (string) $validated['critical_threshold'],
            'cooldown_minutes' => (string) $validated['cooldown_minutes'],
            'confirm_strikes' => (string) ($validated['confirm_strikes'] ?? 3),
            'notify_admins' => $validated['notify_admins'] ? '1' : '0',
            'notify_department_ids' => array_values(array_map('intval', $validated['notify_department_ids'] ?? [])),
            'notify_user_ids' => array_values(array_map('intval', $validated['notify_user_ids'] ?? [])),
            'allowed_department_ids' => array_values(array_map('intval', $validated['allowed_department_ids'] ?? [])),
            'allowed_user_ids' => array_values(array_map('intval', $validated['allowed_user_ids'] ?? [])),
            'announce_text' => trim($validated['announce_text']),
            // รีเซ็ตตัวนับการสะดุดเมื่อบันทึกการตั้งค่าใหม่
            'consecutive_failures' => '0',
        ];

        // เข้ารหัสรหัสผ่านฐานข้อมูลใหม่เฉพาะเมื่อมีการกรอกค่าเข้ามา (หากเว้นว่างจะคงรหัสผ่านเดิมที่บันทึกไว้)
        if ($request->filled('main_db_password')) {
            $pairs['main_db_pass_enc'] = Crypt::encryptString((string) $validated['main_db_password']);
        }
        if ($request->filled('rep_db_password')) {
            $pairs['rep_db_pass_enc'] = Crypt::encryptString((string) $validated['rep_db_password']);
        }

        ReplicateMonitorSetting::setMany($pairs);

        return back()->with('success', 'บันทึกการตั้งค่าเชื่อมต่อเครื่อง Main / Replicate และการแจ้งเตือนเรียบร้อยแล้ว');
    }

    /**
     * ทดสอบการเชื่อมต่อฐานข้อมูลเครื่อง Main และ Replicate สดจากหน้าตั้งค่า Admin
     */
    public function testConnection(Request $request)
    {
        $this->assertAdmin($request);
        $savedMap = ReplicateMonitorSetting::getAllMap();

        $via = $request->input('connection_via', 'hosxp_api') === 'direct_pdo' ? 'direct_pdo' : 'hosxp_api';
        $apiUrl = rtrim(trim((string) $request->input('hosxp_api_url', $savedMap['hosxp_api_url'] ?? 'http://127.0.0.1:8800')), '/');

        $mainPass = $request->filled('main_db_password')
            ? (string) $request->input('main_db_password')
            : $this->decryptSecret($savedMap['main_db_pass_enc'] ?? null);

        $mainCfg = [
            'db_type' => $request->input('main_db_type', 'mysql') === 'postgresql' ? 'postgresql' : 'mysql',
            'host' => trim((string) $request->input('main_db_host', '')),
            'port' => max(1, (int) $request->input('main_db_port', 3306)),
            'database' => trim((string) $request->input('main_db_name', 'hos')),
            'username' => trim((string) $request->input('main_db_user', '')),
            'password' => $mainPass,
        ];

        $sameAuth = $request->boolean('rep_use_same_auth', true);
        $repPass = $sameAuth
            ? $mainPass
            : ($request->filled('rep_db_password')
                ? (string) $request->input('rep_db_password')
                : $this->decryptSecret($savedMap['rep_db_pass_enc'] ?? null));

        $repCfg = [
            'db_type' => $sameAuth
                ? $mainCfg['db_type']
                : ($request->input('rep_db_type', 'mysql') === 'postgresql' ? 'postgresql' : 'mysql'),
            'host' => trim((string) $request->input('rep_db_host', '')),
            'port' => $sameAuth ? $mainCfg['port'] : max(1, (int) $request->input('rep_db_port', 3306)),
            'database' => $sameAuth ? $mainCfg['database'] : trim((string) $request->input('rep_db_name', 'hos')),
            'username' => $sameAuth ? $mainCfg['username'] : trim((string) $request->input('rep_db_user', '')),
            'password' => $repPass,
        ];

        if ($via === 'direct_pdo') {
            return response()->json([
                'success' => true,
                'via' => 'direct_pdo',
                'main_server' => $this->testPdoSingleNode($mainCfg),
                'replicate_server' => $this->testPdoSingleNode($repCfg),
            ]);
        }

        try {
            $res = Http::timeout(15)->post($apiUrl . '/api/v1/replicate-monitor/test-connection', [
                'main_db' => $mainCfg,
                'replicate_db' => $repCfg,
            ]);
            if ($res->successful()) {
                return response()->json([
                    'success' => true,
                    'via' => 'hosxp_api',
                    ...$res->json(),
                ]);
            }
            return response()->json([
                'success' => false,
                'message' => 'ไม่สามารถติดต่อ HOSxP API Gateway (' . $apiUrl . ') HTTP ' . $res->status(),
            ], 422);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'ไม่สามารถเชื่อมต่อ HOSxP API Gateway (' . $apiUrl . '): ' . $e->getMessage(),
            ], 422);
        }
    }

    /**
     * API ดึงสถานะเปรียบเทียบสดตามค่าเชื่อมต่อที่ตั้งไว้ในหน้า Admin (ไม่อ่านจาก .env)
     */
    public function fetchStatus(Request $request, LineOaMessagingService $lineService)
    {
        $this->assertMonitorAccess($request);

        $mode = $request->input('mode', 'today') === 'full' ? 'full' : 'today';
        $force = $request->boolean('force', false);

        $result = $this->pullAndEvaluateSnapshot($mode, $force, $lineService);
        return response()->json($result);
    }

    public function pullAndEvaluateSnapshot(
        string $mode,
        bool $force,
        LineOaMessagingService $lineService
    ): array {
        $creds = $this->getResolvedDbCredentials();
        if (!$creds['configured']) {
            return [
                'success' => false,
                'not_configured' => true,
                'overall_status' => 'NOT_CONFIGURED',
                'overall_message' => 'ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูล Main และ Replicate — กรุณาตั้งค่าในหน้าตั้งค่าผู้ดูแลระบบ (Admin)',
                'checked_at' => now()->format('Y-m-d H:i:s'),
                'mode' => $mode,
                'ovst_diff' => 0,
                'max_abs_diff' => 0,
                'mismatched_tables_count' => 0,
                'mismatched_last_data_count' => 0,
                'main_server' => [
                    'host' => $creds['main_db']['host'] ?: 'ยังไม่ระบุ',
                    'database' => $creds['main_db']['database'] ?: 'hos',
                    'online' => false,
                    'version' => '',
                    'server_time' => '',
                    'latency_ms' => 0,
                ],
                'replicate_server' => [
                    'host' => $creds['replicate_db']['host'] ?: 'ยังไม่ระบุ',
                    'database' => $creds['replicate_db']['database'] ?: 'hos',
                    'online' => false,
                    'version' => '',
                    'server_time' => '',
                    'latency_ms' => 0,
                ],
                'tables' => [],
            ];
        }

        $settings = $this->getPublicSettingsSnapshot();

        if ($creds['connection_via'] === 'direct_pdo') {
            $snapshot = $this->compareViaDirectPdo(
                $creds['main_db'],
                $creds['replicate_db'],
                $mode,
                $force,
                $settings['warn_threshold'],
                $settings['critical_threshold']
            );
            $this->evaluateLineAlertFromSnapshot($snapshot, $settings, $lineService);
            return [
                'success' => true,
                'api_offline' => false,
                ...$snapshot,
            ];
        }

        $apiUrl = $creds['hosxp_api_url'];
        $timeout = $mode === 'full' ? 60 : 24;

        try {
            $res = Http::retry(2, 350, throw: false)
                ->timeout($timeout)
                ->post($apiUrl . '/api/v1/replicate-monitor/compare', [
                    'main_db' => $creds['main_db'],
                    'replicate_db' => $creds['replicate_db'],
                    'mode' => $mode,
                    'force' => $force,
                    'warn_threshold' => $settings['warn_threshold'],
                    'critical_threshold' => $settings['critical_threshold'],
                ]);

            if (!$res->successful()) {
                return [
                    'success' => false,
                    'api_offline' => true,
                    'overall_status' => 'OFFLINE',
                    'overall_message' => 'ไม่สามารถเชื่อมต่อบริการ HOSxP API Gateway (' . $apiUrl . ') HTTP ' . $res->status(),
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
                'overall_message' => 'ไม่สามารถติดต่อบริการ HOSxP API Gateway (' . $apiUrl . ') ได้ในขณะนี้',
            ];
        }
    }

    /**
     * โหมดเชื่อมต่อฐานข้อมูลโดยตรงผ่าน PHP PDO (ไม่ต้องพึ่งบริการ Python API และไม่ต้องตั้งค่าใน .env)
     */
    private function createPdoConnection(array $cfg): PDO
    {
        $host = $cfg['host'];
        $port = (int) $cfg['port'];
        $db = $cfg['database'];
        if (($cfg['db_type'] ?? 'mysql') === 'postgresql') {
            $dsn = "pgsql:host={$host};port={$port};dbname={$db}";
        } else {
            $dsn = "mysql:host={$host};port={$port};dbname={$db};charset=utf8mb4";
        }

        return new PDO($dsn, $cfg['username'], $cfg['password'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_TIMEOUT => 8,
            PDO::ATTR_PERSISTENT => true,
        ]);
    }

    private function testPdoSingleNode(array $cfg): array
    {
        $t0 = microtime(true);
        if ($cfg['host'] === '' || $cfg['username'] === '') {
            return [
                'online' => false,
                'host' => $cfg['host'],
                'port' => $cfg['port'],
                'database' => $cfg['database'],
                'version' => '',
                'server_time' => '',
                'latency_ms' => 0,
                'error' => 'กรุณาระบุ Host และ Username',
            ];
        }

        try {
            $pdo = $this->createPdoConnection($cfg);
            $stmt = $pdo->query("SELECT VERSION() AS ver, CURRENT_TIMESTAMP AS srv_time");
            $row = $stmt ? $stmt->fetch() : [];
            $ms = round((microtime(true) - $t0) * 1000, 1);

            return [
                'online' => true,
                'host' => $cfg['host'],
                'port' => $cfg['port'],
                'database' => $cfg['database'],
                'version' => (string) ($row['ver'] ?? ''),
                'server_time' => substr((string) ($row['srv_time'] ?? ''), 0, 19),
                'latency_ms' => $ms,
                'error' => null,
            ];
        } catch (\Exception $e) {
            $ms = round((microtime(true) - $t0) * 1000, 1);
            return [
                'online' => false,
                'host' => $cfg['host'],
                'port' => $cfg['port'],
                'database' => $cfg['database'],
                'version' => '',
                'server_time' => '',
                'latency_ms' => $ms,
                'error' => $e->getMessage(),
            ];
        }
    }

    private function collectPdoNodeSnapshot(array $cfg, string $mode): array
    {
        $t0 = microtime(true);
        $hostLabel = ((int) $cfg['port'] !== 3306) ? "{$cfg['host']}:{$cfg['port']}" : $cfg['host'];

        try {
            $pdo = $this->createPdoConnection($cfg);
            $estKey = 'rep_est_' . md5("{$cfg['host']}:{$cfg['port']}:{$cfg['database']}");
            $estMap = Cache::remember($estKey, 300, function () use ($pdo) {
                $st = $pdo->query("
                    SELECT table_name, COALESCE(table_rows, 0) AS est_rows
                    FROM information_schema.tables
                    WHERE table_schema = DATABASE()
                      AND table_name IN ('ovst','vn_stat','opitemrece','ipt','an_stat','lab_head','patient','person','er_regist')
                ");
                $m = [];
                foreach (($st ? $st->fetchAll() : []) as $r) {
                    $m[(string) $r['table_name']] = (int) ($r['est_rows'] ?? 0);
                }
                return $m;
            });

            $tableData = [];
            if ($mode === 'today') {
                $row = $pdo->query(self::COMBINED_TODAY_SQL)->fetch() ?: [];
                $ver = (string) ($row['ver'] ?? '');
                $srvTime = (string) ($row['srv_time'] ?? '');
                foreach (self::MONITOR_TABLES as $item) {
                    $tbl = $item['table'];
                    $tableData[$tbl] = [
                        'count' => (int) ($row["{$tbl}_cnt"] ?? 0),
                        'estimated_total' => $estMap[$tbl] ?? 0,
                        'last_data' => (string) ($row["{$tbl}_last"] ?? '-'),
                    ];
                }
            } else {
                $meta = $pdo->query("SELECT VERSION() AS ver, DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s') AS srv_time")->fetch() ?: [];
                $ver = (string) ($meta['ver'] ?? '');
                $srvTime = (string) ($meta['srv_time'] ?? '');
                foreach (self::MONITOR_TABLES as $item) {
                    $tbl = $item['table'];
                    $r = $pdo->query($item['full_sql'])->fetch() ?: [];
                    $tableData[$tbl] = [
                        'count' => (int) ($r['r_count'] ?? 0),
                        'estimated_total' => $estMap[$tbl] ?? 0,
                        'last_data' => (string) ($r['last_data'] ?? '-'),
                    ];
                }
            }

            return [
                'host' => $hostLabel,
                'database' => $cfg['database'],
                'online' => true,
                'error' => null,
                'version' => $ver,
                'server_time' => $srvTime,
                'latency_ms' => round((microtime(true) - $t0) * 1000, 1),
                'tables' => $tableData,
            ];
        } catch (\Exception $e) {
            return [
                'host' => $hostLabel,
                'database' => $cfg['database'],
                'online' => false,
                'error' => $e->getMessage(),
                'version' => '',
                'server_time' => '',
                'latency_ms' => round((microtime(true) - $t0) * 1000, 1),
                'tables' => [],
            ];
        }
    }

    private function compareViaDirectPdo(
        array $mainCfg,
        array $repCfg,
        string $mode,
        bool $force,
        int $warnThreshold,
        int $critThreshold
    ): array {
        $cacheKey = 'rep_pdo_snap_' . md5(json_encode([$mainCfg['host'], $repCfg['host'], $mode]));
        if (!$force && Cache::has($cacheKey)) {
            $cached = Cache::get($cacheKey);
            $cached['cached'] = true;
            return $cached;
        }

        $mainSnap = $this->collectPdoNodeSnapshot($mainCfg, $mode);
        $repSnap = $this->collectPdoNodeSnapshot($repCfg, $mode);

        $rowsComparison = [];
        $maxAbsDiff = 0;
        $laggingTables = [];
        $mismatchedLast = 0;

        foreach (self::MONITOR_TABLES as $item) {
            $tbl = $item['table'];
            $mInfo = $mainSnap['tables'][$tbl] ?? [];
            $rInfo = $repSnap['tables'][$tbl] ?? [];

            $mCnt = $mainSnap['online'] ? ($mInfo['count'] ?? 0) : null;
            $rCnt = $repSnap['online'] ? ($rInfo['count'] ?? 0) : null;
            $mLast = $mainSnap['online'] ? ($mInfo['last_data'] ?? '-') : '-';
            $rLast = $repSnap['online'] ? ($rInfo['last_data'] ?? '-') : '-';

            $diff = null;
            $statusCode = 'OFFLINE';
            $statusText = 'เชื่อมต่อไม่ได้';

            if ($mCnt !== null && $rCnt !== null) {
                $diff = $mCnt - $rCnt;
                $absDiff = abs($diff);
                if ($absDiff > $maxAbsDiff) {
                    $maxAbsDiff = $absDiff;
                }

                if ($diff === 0) {
                    $statusCode = 'OK';
                    $statusText = 'OK';
                } elseif ($diff > 0) {
                    $laggingTables[] = "{$tbl} (-{$diff})";
                    $statusCode = $diff > $critThreshold ? 'CRITICAL' : ($diff >= $warnThreshold ? 'WARN' : 'SYNCING');
                    $statusText = 'น้อยกว่า ' . number_format($diff);
                } else {
                    $over = abs($diff);
                    $laggingTables[] = "{$tbl} (+{$over})";
                    $statusCode = $over >= $warnThreshold ? 'WARN' : 'SYNCING';
                    $statusText = 'มากกว่า ' . number_format($over);
                }

                if ($mLast !== $rLast && $mLast !== '-' && $rLast !== '-') {
                    $mismatchedLast++;
                }
            }

            $rowsComparison[] = [
                'no' => $item['no'],
                'table' => $tbl,
                'label_th' => $item['label_th'],
                'main_count' => $mCnt,
                'main_estimated_total' => $mInfo['estimated_total'] ?? 0,
                'main_last_data' => $mLast,
                'replicate_count' => $rCnt,
                'replicate_estimated_total' => $rInfo['estimated_total'] ?? 0,
                'replicate_last_data' => $rLast,
                'last_data_matched' => ($mainSnap['online'] && $repSnap['online']) ? ($mLast === $rLast) : false,
                'diff' => $diff,
                'status_code' => $statusCode,
                'status_text' => $statusText,
            ];
        }

        $ovstRow = collect($rowsComparison)->firstWhere('table', 'ovst');
        $ovstDiff = (int) ($ovstRow['diff'] ?? 0);

        if (!$mainSnap['online'] || !$repSnap['online']) {
            $overallStatus = 'OFFLINE';
            if (!$mainSnap['online'] && !$repSnap['online']) {
                $overallMessage = "ไม่สามารถเชื่อมต่อทั้งเครื่องหลัก ({$mainSnap['host']}) และเครื่องสำรอง ({$repSnap['host']})";
            } elseif (!$mainSnap['online']) {
                $overallMessage = "ไม่สามารถเชื่อมต่อเครื่องแม่ข่ายหลัก ({$mainSnap['host']}): {$mainSnap['error']}";
            } else {
                $overallMessage = "ไม่สามารถเชื่อมต่อเครื่องแม่ข่ายสำรอง ({$repSnap['host']}): {$repSnap['error']}";
            }
        } elseif ($ovstDiff > $critThreshold || $maxAbsDiff > ($critThreshold * 5)) {
            $overallStatus = 'CRITICAL';
            $overallMessage = 'แจ้งเตือนวิกฤต! ข้อมูลเครื่องสำรองตามหลังเครื่องหลักเกินเกณฑ์ (' . implode(', ', array_slice($laggingTables, 0, 4)) . ')';
        } elseif ($maxAbsDiff >= $warnThreshold) {
            $overallStatus = 'WARNING';
            $overallMessage = 'กำลังซิงค์ข้อมูล / มีผลต่างเล็กน้อย (' . implode(', ', array_slice($laggingTables, 0, 4)) . ')';
        } else {
            $overallStatus = 'OK';
            $overallMessage = 'ระบบสำรองข้อมูล HOSxP ระหว่างเครื่องหลักและเครื่องสำรองทำงานปกติ (Online & In Sync)';
        }

        $result = [
            'checked_at' => now()->format('Y-m-d H:i:s'),
            'mode' => $mode,
            'cached' => false,
            'overall_status' => $overallStatus,
            'overall_message' => $overallMessage,
            'ovst_diff' => $ovstDiff,
            'max_abs_diff' => $maxAbsDiff,
            'mismatched_tables_count' => count($laggingTables),
            'mismatched_last_data_count' => $mismatchedLast,
            'main_server' => [
                'host' => $mainSnap['host'],
                'database' => $mainSnap['database'],
                'online' => $mainSnap['online'],
                'version' => $mainSnap['version'],
                'server_time' => $mainSnap['server_time'],
                'latency_ms' => $mainSnap['latency_ms'],
                'error' => $mainSnap['error'],
            ],
            'replicate_server' => [
                'host' => $repSnap['host'],
                'database' => $repSnap['database'],
                'online' => $repSnap['online'],
                'version' => $repSnap['version'],
                'server_time' => $repSnap['server_time'],
                'latency_ms' => $repSnap['latency_ms'],
                'error' => $repSnap['error'],
            ],
            'tables' => $rowsComparison,
        ];

        if ($mainSnap['online'] && $repSnap['online']) {
            Cache::put($cacheKey, $result, $mode === 'full' ? 15 : 3);
        }

        return $result;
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
        if ($overall === 'NOT_CONFIGURED') {
            return;
        }

        $prevState = (string) ($settings['last_alert_state'] ?? 'OK');
        $lastSentStr = (string) ($settings['last_alert_sent_at'] ?? '');
        $cooldownMins = max(1, (int) ($settings['cooldown_minutes'] ?? 15));
        $requiredStrikes = max(1, (int) ($settings['confirm_strikes'] ?? 3));
        $failStreak = max(0, (int) ($settings['consecutive_failures'] ?? 0));
        $okStreak = max(0, (int) ($settings['consecutive_recoveries'] ?? 0));
        $ovstDiff = (int) ($snapshot['ovst_diff'] ?? 0);
        $maxDiff = (int) ($snapshot['max_abs_diff'] ?? 0);
        $msg = (string) ($snapshot['overall_message'] ?? '');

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
                            $lineService->pushMessages(
                                (string) $u->line_user_id,
                                [$flex],
                                null,
                                $u->id,
                                'user',
                                'replicate_alert_repeat',
                                "เตือนซ้ำ Replicate Monitor ถึง {$u->name}"
                            );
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
     * ทดสอบส่งการ์ดแจ้งเตือน Replicate Server Monitor เข้า LINE OA
     */
    public function testLineAlert(Request $request, LineOaMessagingService $lineService)
    {
        $actor = $this->assertAdmin($request);

        if (!$lineService->isConfigured()) {
            return response()->json([
                'success' => false,
                'message' => 'ยังไม่ได้ตั้งค่า LINE OA Channel Access Token ในเมนูตั้งค่า LINE OA สมาชิก',
            ], 422);
        }

        $settings = $this->getPublicSettingsSnapshot();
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
            'main_server' => ['host' => $settings['main_db_host'] ?: '10.10.10.10', 'online' => true, 'latency_ms' => 18.5],
            'replicate_server' => ['host' => $settings['rep_db_host'] ?: '10.10.10.20', 'online' => true, 'latency_ms' => 21.2],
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
        $mainHost = (string) ($mainSrv['host'] ?? '-');
        $repHost = (string) ($repSrv['host'] ?? '-');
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
                            'label' => 'เปิดหน้ามอนิเตอร์',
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
