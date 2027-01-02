<?php

namespace App\Http\Controllers;

use App\Models\Department;
use App\Models\DischargeFollowup;
use App\Services\JwtService;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Inertia\Inertia;

class DischargeFollowupController extends Controller
{
    /**
     * แสดงรายการผู้ป่วยในจำหน่ายย้อนหลังไม่เกิน 1 เดือน และประวัติบันทึกการโทรติดตาม
     */
    public function index(Request $request)
    {
        $query = DischargeFollowup::query()
            ->orderByDesc('call_date')
            ->orderByDesc('id');

        if ($request->filled('ward_department')) {
            $query->where('ward_department', $request->ward_department);
        }

        if ($request->filled('summary_result')) {
            $query->where('summary_result', $request->summary_result);
        }

        if ($request->filled('contact_result')) {
            $query->where('contact_result', $request->contact_result);
        }

        if ($request->filled('start_date')) {
            $query->whereDate('call_date', '>=', $request->start_date);
        }

        if ($request->filled('end_date')) {
            $query->whereDate('call_date', '<=', $request->end_date);
        }

        $followups = $query->get();

        // สถิติภาพรวมทั้งหมด (ตามตัวกรองปัจจุบัน)
        $stats = [
            'total' => $followups->count(),
            'contacted' => $followups->where('contact_result', 'contacted')->count(),
            'unreachable' => $followups->where('contact_result', 'unreachable')->count(),
            'no_problem' => $followups->where('summary_result', 'no_problem')->count(),
            'problem_found' => $followups->whereIn('summary_result', ['problem_found', 'urgent_evaluation'])->count(),
            'urgent' => $followups->where('summary_result', 'urgent_evaluation')->count(),
            'ongoing_issue' => $followups->where('resolution_status', 'ongoing')->count(),
            'referred_quality' => $followups->where('quality_center_referral', 'refer_quality_center')->count(),
        ];

        $departments = Department::active()->orderBy('dp_name')->get(['id', 'dp_name']);
        $recordedWards = DischargeFollowup::whereNotNull('ward_department')
            ->where('ward_department', '!=', '')
            ->distinct()
            ->orderBy('ward_department')
            ->pluck('ward_department');

        $today = Carbon::today();
        $minDischargeDate = $today->copy()->subMonth()->format('Y-m-d');

        return Inertia::render('discharge-followups/index', [
            'followups' => $followups,
            'stats' => $stats,
            'departments' => $departments,
            'recordedWards' => $recordedWards,
            'dischargeWindow' => [
                'min_date' => $minDischargeDate,
                'max_date' => $today->format('Y-m-d'),
            ],
            'filters' => [
                'ward_department' => $request->ward_department ?? '',
                'summary_result' => $request->summary_result ?? '',
                'contact_result' => $request->contact_result ?? '',
                'start_date' => $request->start_date ?? '',
                'end_date' => $request->end_date ?? '',
            ],
        ]);
    }

    /**
     * API ดึงรายชื่อผู้ป่วยในที่จำหน่ายแล้ว ย้อนหลังไม่เกิน 1 เดือน จาก HOSxP
     * พร้อมจับคู่สถานะการโทรเยี่ยมที่บันทึกไว้ในระบบแล้ว
     */
    public function dischargedPatients(Request $request)
    {
        $today = Carbon::today();
        $minAllowed = $today->copy()->subMonth()->startOfDay();

        $reqStart = $request->input('start_date');
        $reqEnd = $request->input('end_date');
        $ward = trim((string) $request->input('ward', ''));
        $an = trim((string) $request->input('an', ''));

        try {
            $startDt = $reqStart ? Carbon::parse($reqStart)->startOfDay() : $minAllowed->copy();
        } catch (\Exception $e) {
            $startDt = $minAllowed->copy();
        }

        try {
            $endDt = $reqEnd ? Carbon::parse($reqEnd)->startOfDay() : $today->copy();
        } catch (\Exception $e) {
            $endDt = $today->copy();
        }

        // บังคับย้อนหลังไม่เกิน 1 เดือน และไม่เกินวันปัจจุบัน
        if ($startDt->lt($minAllowed)) {
            $startDt = $minAllowed->copy();
        }
        if ($endDt->gt($today)) {
            $endDt = $today->copy();
        }
        if ($startDt->gt($endDt)) {
            $startDt = $endDt->copy();
        }

        $startDateStr = $startDt->format('Y-m-d');
        $endDateStr = $endDt->format('Y-m-d');

        $fetchResult = $this->fetchDischargedFromHosxp($startDateStr, $endDateStr, $ward, $an);
        if (!$fetchResult['success']) {
            return response()->json([
                'success' => false,
                'message' => $fetchResult['message'],
                'start_date' => $startDateStr,
                'end_date' => $endDateStr,
                'min_allowed_date' => $minAllowed->format('Y-m-d'),
                'max_allowed_date' => $today->format('Y-m-d'),
                'data' => [],
            ], 200);
        }

        $rows = $fetchResult['data'];

        // จับคู่กับประวัติการโทรติดตามที่บันทึกในระบบแล้วตาม AN (หรือ HN + วันจำหน่าย)
        $anList = collect($rows)->pluck('an')->filter()->unique()->values()->all();
        $hnList = collect($rows)->pluck('hn')->filter()->unique()->values()->all();

        $existingFollowups = collect();
        if (!empty($anList) || !empty($hnList)) {
            $existingFollowups = DischargeFollowup::query()
                ->where(function ($q) use ($anList, $hnList) {
                    if (!empty($anList)) {
                        $q->whereIn('an', $anList);
                    }
                    if (!empty($hnList)) {
                        $q->orWhereIn('hn', $hnList);
                    }
                })
                ->orderByDesc('call_date')
                ->orderByDesc('id')
                ->get(['id', 'an', 'hn', 'discharge_date', 'call_date', 'call_attempt', 'contact_result', 'summary_result', 'resolution_status']);
        }

        $byAn = $existingFollowups->whereNotNull('an')->where('an', '!=', '')->groupBy('an');
        $byHnDate = $existingFollowups->groupBy(function ($f) {
            $d = $f->discharge_date ? $f->discharge_date->format('Y-m-d') : '';
            return ($f->hn ?? '') . '|' . $d;
        });

        $enriched = array_map(function ($item) use ($byAn, $byHnDate) {
            $matches = collect();
            if (!empty($item['an']) && $byAn->has($item['an'])) {
                $matches = $byAn->get($item['an']);
            } else {
                $key = ($item['hn'] ?? '') . '|' . ($item['discharge_date'] ?? '');
                if ($byHnDate->has($key)) {
                    $matches = $byHnDate->get($key);
                }
            }

            $latest = $matches->first();
            $item['followup_count'] = $matches->count();
            $item['latest_followup'] = $latest ? [
                'id' => $latest->id,
                'call_date' => $latest->call_date ? $latest->call_date->format('Y-m-d') : null,
                'call_attempt' => $latest->call_attempt,
                'contact_result' => $latest->contact_result,
                'summary_result' => $latest->summary_result,
                'resolution_status' => $latest->resolution_status,
            ] : null;

            return $item;
        }, $rows);

        return response()->json([
            'success' => true,
            'start_date' => $startDateStr,
            'end_date' => $endDateStr,
            'min_allowed_date' => $minAllowed->format('Y-m-d'),
            'max_allowed_date' => $today->format('Y-m-d'),
            'total' => count($enriched),
            'data' => $enriched,
        ]);
    }

    /**
     * หน้าแบบฟอร์มบันทึกการโทรติดตามใหม่
     * รองรับ:
     * - ?an=XXXX (เลือกจากรายชื่อผู้ป่วยในที่จำหน่ายแล้ว)
     * - ?from=ID (โทรติดตามซ้ำต่อจากบันทึกครั้งก่อน)
     */
    public function create(Request $request)
    {
        $user = $request->user();
        $userDeptName = '';
        if ($user && $user->department_id) {
            $dept = Department::find($user->department_id);
            $userDeptName = $dept ? $dept->dp_name : '';
        }

        $prefill = null;

        if ($request->filled('an')) {
            $targetAn = trim((string) $request->input('an'));
            $today = Carbon::today();
            $minAllowed = $today->copy()->subMonth();
            $res = $this->fetchDischargedFromHosxp(
                $minAllowed->format('Y-m-d'),
                $today->format('Y-m-d'),
                '',
                $targetAn
            );
            if ($res['success'] && !empty($res['data'][0])) {
                $p = $res['data'][0];
                $prevCount = DischargeFollowup::where('an', $targetAn)->count();
                $prefill = [
                    'patient_name' => $p['patient_name'] ?? '',
                    'hn' => $p['hn'] ?? '',
                    'an' => $p['an'] ?? $targetAn,
                    'age' => $p['age'] ?? null,
                    'ward_department' => $p['ward_name'] ?? '',
                    'diagnosis' => $p['diagnosis'] ?? '',
                    'admit_reason' => $p['admit_reason'] ?? '',
                    'admit_date' => $p['admit_date'] ?? '',
                    'discharge_date' => $p['discharge_date'] ?? '',
                    'los_days' => $p['los_days'] ?? null,
                    'phone' => $p['phone'] ?? '',
                    'call_attempt' => $prevCount + 1,
                ];
            }
        } elseif ($request->filled('from')) {
            $source = DischargeFollowup::find($request->input('from'));
            if ($source) {
                $prefill = [
                    'patient_name' => $source->patient_name,
                    'hn' => $source->hn,
                    'an' => $source->an,
                    'age' => $source->age,
                    'ward_department' => $source->ward_department,
                    'diagnosis' => $source->diagnosis,
                    'admit_reason' => $source->admit_reason,
                    'admit_date' => $source->admit_date ? $source->admit_date->format('Y-m-d') : '',
                    'discharge_date' => $source->discharge_date ? $source->discharge_date->format('Y-m-d') : '',
                    'los_days' => $source->los_days,
                    'phone' => $source->phone,
                    'risk_level' => $source->risk_level,
                    'call_attempt' => ($source->call_attempt ?? 1) + 1,
                ];
            }
        }

        $departments = Department::active()->orderBy('dp_name')->get(['id', 'dp_name']);
        $today = Carbon::today();

        return Inertia::render('discharge-followups/form', [
            'mode' => 'create',
            'followup' => null,
            'prefill' => $prefill,
            'departments' => $departments,
            'dischargeWindow' => [
                'min_date' => $today->copy()->subMonth()->format('Y-m-d'),
                'max_date' => $today->format('Y-m-d'),
            ],
            'defaultRecorder' => [
                'name' => $user?->name ?? '',
                'department' => $userDeptName,
            ],
        ]);
    }

    /**
     * บันทึกข้อมูลการโทรติดตามใหม่
     */
    public function store(Request $request)
    {
        $validated = $this->validatePayload($request);
        $validated['created_by'] = $request->user()?->id;
        $validated['updated_by'] = $request->user()?->id;

        if (!empty($validated['hn']) && ctype_digit($validated['hn']) && strlen($validated['hn']) < 9) {
            $validated['hn'] = str_pad($validated['hn'], 9, '0', STR_PAD_LEFT);
        }

        DischargeFollowup::create($validated);

        return redirect()
            ->route('discharge-followups.index', ['tab' => 'records'])
            ->with('success', 'บันทึกการโทรติดตามเยี่ยมผู้ป่วยหลังจำหน่ายเรียบร้อยแล้ว');
    }

    /**
     * หน้าแสดงรายละเอียดและพิมพ์แบบฟอร์ม PDF (A4)
     */
    public function show($id)
    {
        $followup = DischargeFollowup::with('creator:id,name,signature_image')->findOrFail($id);

        $recorderSignatureUrl = null;
        $recorderName = trim((string) ($followup->recorder_name ?? ''));
        if ($recorderName !== '') {
            $matchedUser = \App\Models\User::where('name', $recorderName)
                ->whereNotNull('signature_image')
                ->first(['id', 'name', 'signature_image']);
            if ($matchedUser) {
                $recorderSignatureUrl = $matchedUser->signature_url;
            }
        }
        if (!$recorderSignatureUrl && $followup->creator && $followup->creator->signature_url) {
            if ($recorderName === '' || $recorderName === trim((string) $followup->creator->name)) {
                $recorderSignatureUrl = $followup->creator->signature_url;
            }
        }

        return Inertia::render('discharge-followups/show', [
            'followup' => $followup,
            'recorderSignatureUrl' => $recorderSignatureUrl,
        ]);
    }

    /**
     * หน้าแก้ไขข้อมูลการโทรติดตาม
     */
    public function edit(Request $request, $id)
    {
        $followup = DischargeFollowup::findOrFail($id);
        $departments = Department::active()->orderBy('dp_name')->get(['id', 'dp_name']);

        $user = $request->user();
        $userDeptName = '';
        if ($user && $user->department_id) {
            $dept = Department::find($user->department_id);
            $userDeptName = $dept ? $dept->dp_name : '';
        }

        $today = Carbon::today();

        return Inertia::render('discharge-followups/form', [
            'mode' => 'edit',
            'followup' => $followup,
            'prefill' => null,
            'departments' => $departments,
            'dischargeWindow' => [
                'min_date' => $today->copy()->subMonth()->format('Y-m-d'),
                'max_date' => $today->format('Y-m-d'),
            ],
            'defaultRecorder' => [
                'name' => $user?->name ?? '',
                'department' => $userDeptName,
            ],
        ]);
    }

    /**
     * อัปเดตข้อมูลการโทรติดตาม
     */
    public function update(Request $request, $id)
    {
        $followup = DischargeFollowup::findOrFail($id);
        $validated = $this->validatePayload($request);
        $validated['updated_by'] = $request->user()?->id;

        if (!empty($validated['hn']) && ctype_digit($validated['hn']) && strlen($validated['hn']) < 9) {
            $validated['hn'] = str_pad($validated['hn'], 9, '0', STR_PAD_LEFT);
        }

        $followup->update($validated);

        return redirect()
            ->route('discharge-followups.index', ['tab' => 'records'])
            ->with('success', 'อัปเดตข้อมูลการโทรติดตามเรียบร้อยแล้ว');
    }

    /**
     * ลบข้อมูลการโทรติดตาม
     */
    public function destroy($id)
    {
        $followup = DischargeFollowup::findOrFail($id);
        $followup->delete();

        return redirect()
            ->route('discharge-followups.index', ['tab' => 'records'])
            ->with('success', 'ลบรายการบันทึกการโทรติดตามเรียบร้อยแล้ว');
    }

    /**
     * ค้นหาข้อมูลผู้ป่วยและประวัติการจำหน่ายผู้ป่วยในล่าสุดจาก HOSxP ตาม HN
     */
    public function lookupPatient(Request $request)
    {
        $rawHn = trim((string) $request->input('hn', ''));
        if ($rawHn === '') {
            return response()->json(['success' => false, 'message' => 'กรุณาระบุเลข HN'], 400);
        }

        $hn = (ctype_digit($rawHn) && strlen($rawHn) < 9)
            ? str_pad($rawHn, 9, '0', STR_PAD_LEFT)
            : $rawHn;

        $apiUrl = rtrim(env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800'), '/');

        try {
            $token = JwtService::generateToken();

            $sql = "
                SELECT
                    p.hn,
                    CONCAT(IFNULL(p.pname, ''), IFNULL(p.fname, ''), ' ', IFNULL(p.lname, '')) AS patient_name,
                    TIMESTAMPDIFF(YEAR, p.birthday, CURDATE()) AS age_now,
                    COALESCE(NULLIF(TRIM(p.hometel), ''), NULLIF(TRIM(p.informtel), '')) AS phone,
                    i.an,
                    DATE_FORMAT(i.regdate, '%Y-%m-%d') AS admit_date,
                    DATE_FORMAT(i.dchdate, '%Y-%m-%d') AS discharge_date,
                    GREATEST(COALESCE(a.admdate, DATEDIFF(i.dchdate, i.regdate), 0), 0) AS los_days,
                    w.name AS ward_name,
                    a.age_y AS age_at_admit,
                    a.pdx,
                    COALESCE(NULLIF(TRIM(icd.tname), ''), COALESCE(TRIM(icd.name), '')) AS pdx_name,
                    COALESCE(TRIM(i.prediag), '') AS prediag,
                    COALESCE(TRIM(s.cc), '') AS cc
                FROM patient p
                LEFT JOIN ipt i ON i.an = (
                    SELECT MAX(i2.an) FROM ipt i2 WHERE i2.hn = p.hn AND i2.dchdate IS NOT NULL
                )
                LEFT JOIN an_stat a ON a.an = i.an
                LEFT JOIN ward w ON w.ward = i.ward
                LEFT JOIN icd101 icd ON icd.code = a.pdx
                LEFT JOIN opdscreen s ON s.vn = i.vn
                WHERE p.hn = :hn
                LIMIT 1
            ";

            $response = Http::withToken($token)
                ->connectTimeout(3)
                ->timeout(15)
                ->post("{$apiUrl}/api/v1/report/execute", [
                    'query' => $sql,
                    'params' => ['hn' => $hn],
                ]);

            if ($response->successful()) {
                $results = $response->json('results') ?? [];
                if (empty($results)) {
                    return response()->json([
                        'success' => false,
                        'message' => "ไม่พบข้อมูลผู้ป่วย HN: {$hn} ในฐานข้อมูล HOSxP",
                    ], 404);
                }

                $row = $results[0];
                $pdx = trim((string) ($row['pdx'] ?? ''));
                $pdxName = trim((string) ($row['pdx_name'] ?? ''));
                $diagnosis = $pdx && $pdxName ? "{$pdx} - {$pdxName}" : ($pdx ?: $pdxName);

                $prediag = trim((string) ($row['prediag'] ?? ''));
                $cc = trim((string) ($row['cc'] ?? ''));
                if ($prediag && $cc && mb_strtolower($prediag) !== mb_strtolower($cc)) {
                    $admitReason = "{$prediag} (อาการแรกรับ: {$cc})";
                } else {
                    $admitReason = $prediag ?: $cc;
                }

                $prevAttempts = !empty($row['an'])
                    ? DischargeFollowup::where('an', $row['an'])->count()
                    : DischargeFollowup::where('hn', $hn)->count();

                return response()->json([
                    'success' => true,
                    'data' => [
                        'hn' => $row['hn'] ?? $hn,
                        'an' => $row['an'] ?? '',
                        'patient_name' => trim((string) ($row['patient_name'] ?? '')),
                        'age' => $row['age_at_admit'] ?? $row['age_now'] ?? null,
                        'phone' => trim((string) ($row['phone'] ?? '')),
                        'ward_department' => trim((string) ($row['ward_name'] ?? '')),
                        'admit_date' => $row['admit_date'] ?? '',
                        'discharge_date' => $row['discharge_date'] ?? '',
                        'los_days' => isset($row['los_days']) ? (int) $row['los_days'] : null,
                        'diagnosis' => $diagnosis,
                        'admit_reason' => $admitReason,
                        'suggested_attempt' => $prevAttempts + 1,
                    ],
                ]);
            }

            return response()->json([
                'success' => false,
                'message' => 'ไม่สามารถดึงข้อมูลจาก HOSxP API ได้ กรุณากรอกข้อมูลผู้ป่วยด้วยตนเอง',
            ], 502);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'ยังไม่ได้เชื่อมต่อ HOSxP API (' . $apiUrl . ') สามารถกรอกข้อมูลผู้ป่วยด้วยตนเองได้ทันที',
            ], 503);
        }
    }

    /**
     * ดึงรายชื่อผู้ป่วยในที่จำหน่ายแล้วจาก HOSxP (รองรับทั้ง endpoint /api/v1/ipd/discharged-recent และ fallback /api/v1/report/execute)
     */
    private function fetchDischargedFromHosxp(string $startDate, string $endDate, string $ward = '', string $an = ''): array
    {
        $apiUrl = rtrim(env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800'), '/');

        try {
            // 1. ลองเรียก endpoint /api/v1/ipd/discharged-recent ก่อน
            $queryParams = [
                'start_date' => $startDate,
                'end_date' => $endDate,
            ];
            if ($ward !== '') {
                $queryParams['ward'] = $ward;
            }
            if ($an !== '') {
                $queryParams['an'] = $an;
            }

            $directRes = Http::connectTimeout(3)
                ->timeout(15)
                ->get("{$apiUrl}/api/v1/ipd/discharged-recent", $queryParams);

            if ($directRes->successful() && $directRes->json('success')) {
                return [
                    'success' => true,
                    'data' => $directRes->json('data') ?? [],
                ];
            }

            // 2. Fallback เรียกผ่าน /api/v1/report/execute (ใช้งานได้ทันทีแม้ยังไม่ได้อัปเดตฝั่ง Python API)
            $token = JwtService::generateToken();
            $params = [
                'start_date' => $startDate,
                'end_date' => $endDate,
            ];

            if ($an !== '') {
                $whereSql = 'i.an = :an';
                $params = ['an' => $an];
            } else {
                $whereSql = 'i.dchdate IS NOT NULL AND i.dchdate BETWEEN :start_date AND :end_date';
                if ($ward !== '') {
                    $whereSql .= ' AND (i.ward = :ward OR w.name = :ward)';
                    $params['ward'] = $ward;
                }
            }

            $sql = "
                SELECT
                    i.an,
                    i.hn,
                    CONCAT(COALESCE(p.pname, ''), COALESCE(p.fname, ''), ' ', COALESCE(p.lname, '')) AS patient_name,
                    COALESCE(a.age_y, TIMESTAMPDIFF(YEAR, p.birthday, COALESCE(i.regdate, CURDATE()))) AS age,
                    COALESCE(NULLIF(TRIM(p.hometel), ''), NULLIF(TRIM(p.informtel), '')) AS phone,
                    i.ward,
                    COALESCE(w.name, '') AS ward_name,
                    DATE_FORMAT(i.regdate, '%Y-%m-%d') AS admit_date,
                    COALESCE(CAST(i.regtime AS CHAR), '') AS admit_time,
                    DATE_FORMAT(i.dchdate, '%Y-%m-%d') AS discharge_date,
                    COALESCE(CAST(i.dchtime AS CHAR), '') AS discharge_time,
                    GREATEST(COALESCE(a.admdate, DATEDIFF(i.dchdate, i.regdate), 0), 0) AS los_days,
                    COALESCE(a.pdx, '') AS pdx,
                    COALESCE(NULLIF(TRIM(icd.tname), ''), COALESCE(TRIM(icd.name), '')) AS pdx_name,
                    COALESCE(a.dx0, '') AS dx0,
                    COALESCE(a.dx1, '') AS dx1,
                    COALESCE(TRIM(i.prediag), '') AS prediag,
                    COALESCE(TRIM(s.cc), '') AS cc,
                    COALESCE(dt.name, '') AS dchtype_name,
                    COALESCE(ds.name, '') AS dchstts_name
                FROM ipt i
                LEFT JOIN patient p ON p.hn = i.hn
                LEFT JOIN an_stat a ON a.an = i.an
                LEFT JOIN ward w ON w.ward = i.ward
                LEFT JOIN icd101 icd ON icd.code = a.pdx
                LEFT JOIN opdscreen s ON s.vn = i.vn
                LEFT JOIN dchtype dt ON dt.dchtype = i.dchtype
                LEFT JOIN dchstts ds ON ds.dchstts = i.dchstts
                WHERE {$whereSql}
                ORDER BY i.dchdate DESC, i.dchtime DESC, i.an DESC
                LIMIT 1000
            ";

            $execRes = Http::withToken($token)
                ->connectTimeout(3)
                ->timeout(20)
                ->post("{$apiUrl}/api/v1/report/execute", [
                    'query' => $sql,
                    'params' => (object) $params,
                ]);

            if ($execRes->successful()) {
                $rawRows = $execRes->json('results') ?? [];
                $mapped = array_map(function ($r) {
                    $pdx = trim((string) ($r['pdx'] ?? ''));
                    $pdxName = trim((string) ($r['pdx_name'] ?? ''));
                    $diagnosis = ($pdx && $pdxName) ? "{$pdx} - {$pdxName}" : ($pdx ?: $pdxName);

                    $prediag = trim((string) ($r['prediag'] ?? ''));
                    $cc = trim((string) ($r['cc'] ?? ''));
                    if ($prediag && $cc && mb_strtolower($prediag) !== mb_strtolower($cc)) {
                        $admitReason = "{$prediag} (อาการแรกรับ: {$cc})";
                    } else {
                        $admitReason = $prediag ?: $cc;
                    }

                    return [
                        'an' => $r['an'] ?? '',
                        'hn' => $r['hn'] ?? '',
                        'patient_name' => trim((string) ($r['patient_name'] ?? '')),
                        'age' => isset($r['age']) && $r['age'] !== null ? (int) $r['age'] : null,
                        'phone' => trim((string) ($r['phone'] ?? '')),
                        'ward' => $r['ward'] ?? '',
                        'ward_name' => trim((string) ($r['ward_name'] ?? '')),
                        'admit_date' => $r['admit_date'] ?? '',
                        'admit_time' => $r['admit_time'] ?? '',
                        'discharge_date' => $r['discharge_date'] ?? '',
                        'discharge_time' => $r['discharge_time'] ?? '',
                        'los_days' => (int) ($r['los_days'] ?? 0),
                        'pdx' => $pdx,
                        'pdx_name' => $pdxName,
                        'dx0' => $r['dx0'] ?? '',
                        'dx1' => $r['dx1'] ?? '',
                        'diagnosis' => $diagnosis,
                        'prediag' => $prediag,
                        'cc' => $cc,
                        'admit_reason' => $admitReason,
                        'dchtype_name' => trim((string) ($r['dchtype_name'] ?? '')),
                        'dchstts_name' => trim((string) ($r['dchstts_name'] ?? '')),
                    ];
                }, $rawRows);

                return [
                    'success' => true,
                    'data' => $mapped,
                ];
            }

            return [
                'success' => false,
                'message' => 'ไม่สามารถดึงรายชื่อผู้ป่วยในจาก HOSxP API ได้ในขณะนี้',
            ];
        } catch (\Exception $e) {
            return [
                'success' => false,
                'message' => 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ HOSxP API (' . $apiUrl . ') ได้ในขณะนี้ โปรดตรวจสอบการเชื่อมต่อเครือข่ายโรงพยาบาล หรือคลิกปุ่ม "บันทึกการโทรติดตามใหม่" เพื่อกรอกข้อมูลด้วยตนเอง',
            ];
        }
    }

    /**
     * Validate request payload according to the hospital discharge follow-up form
     */
    private function validatePayload(Request $request): array
    {
        return $request->validate([
            'patient_name' => 'required|string|max:255',
            'hn' => 'nullable|string|max:30',
            'an' => 'nullable|string|max:30',
            'age' => 'nullable|integer|min:0|max:150',
            'ward_department' => 'nullable|string|max:255',
            'diagnosis' => 'nullable|string|max:500',
            'admit_reason' => 'nullable|string',
            'admit_date' => 'nullable|date',
            'discharge_date' => 'nullable|date',
            'los_days' => 'nullable|integer|min:0|max:9999',
            'phone' => 'nullable|string|max:100',
            'risk_level' => 'nullable|string|in:high,medium,low',

            'call_date' => 'required|date',
            'call_time' => 'nullable|string|max:20',
            'call_attempt' => 'nullable|integer|min:1|max:99',
            'informant' => 'nullable|string|in:patient,relative_caregiver',

            'contact_result' => 'required|string|in:contacted,unreachable,other',
            'repeat_call_date' => 'nullable|date',
            'contact_result_other' => 'nullable|string|max:255',

            'overall_symptom' => 'nullable|string|in:improved,worsened,warning_signs',
            'medication_use' => 'nullable|string|in:correct,problem,not_assessed',
            'self_care' => 'nullable|string|in:able,problem,not_assessed',
            'appointment_adherence' => 'nullable|string|in:ready,problem,no_appointment',
            'summary_result' => 'nullable|string|in:no_problem,problem_found,urgent_evaluation,unable_to_follow',

            'problem_found_detail' => 'nullable|string',
            'actions_taken' => 'nullable|array',
            'actions_taken.*' => 'string',
            'action_other_detail' => 'nullable|string|max:255',
            'resolution_detail' => 'nullable|string',
            'resolution_status' => 'nullable|string|in:resolved,ongoing',
            'responsible_person' => 'nullable|string|max:255',
            'next_followup_date' => 'nullable|date',

            'quality_center_referral' => 'nullable|string|in:not_applicable,refer_quality_center',
            'referral_issue' => 'nullable|string',
            'referral_date' => 'nullable|date',
            'referral_time' => 'nullable|string|max:20',
            'information_receiver' => 'nullable|string|max:255',
            'receive_status' => 'nullable|string|in:acknowledged,pending_reply',
            'quality_followup_result' => 'nullable|string',

            'recorder_name' => 'nullable|string|max:255',
            'recorder_position_department' => 'nullable|string|max:255',
        ], [
            'patient_name.required' => 'กรุณาระบุชื่อ-สกุลผู้ป่วย',
            'call_date.required' => 'กรุณาระบุวันที่โทรติดตาม',
            'contact_result.required' => 'กรุณาเลือกผลการติดต่อ',
        ]);
    }
}
