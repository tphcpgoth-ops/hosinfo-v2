<?php

namespace App\Http\Controllers;

use App\Models\DebtCollectionLetter;
use App\Models\DebtCollectionLetterItem;
use App\Models\DebtCollectionSetting;
use App\Models\Department;
use App\Models\User;
use App\Services\ThaiQrPayloadService;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Inertia\Inertia;

class DebtCollectionController extends Controller
{
    private function assertDebtAccess(Request $request): User
    {
        $user = $request->user();
        if (!$user || !$user->isDebtStaff()) {
            abort(403, 'เฉพาะผู้ดูแลระบบ หรือเจ้าหน้าที่กลุ่มงานการเงินและบัญชี/งานจัดเก็บรายได้ที่ได้รับสิทธิ์เท่านั้น');
        }
        return $user;
    }

    private function hosxpApiBaseUrl(): string
    {
        return rtrim((string) env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800'), '/');
    }

    private function getSettingsSnapshot(): array
    {
        $map = DebtCollectionSetting::getAllMap();

        return [
            'header_emblem_type' => $map['header_emblem_type'] ?? 'hospital_logo',
            'doc_prefix' => $map['doc_prefix'] ?? 'พจ 0033.301/',
            'doc_next_number' => (int) ($map['doc_next_number'] ?? 1),
            'hospital_department_name' => $map['hospital_department_name'] ?? 'กลุ่มงานการเงินและบัญชี โรงพยาบาลสมเด็จพระยุพราชตะพานหิน',
            'hospital_address' => $map['hospital_address'] ?? 'ถนนชมฐีระเวช ตำบลตะพานหิน อำเภอตะพานหิน จังหวัดพิจิตร 66110',
            'contact_phone' => $map['contact_phone'] ?? '056-621-355 ต่อ งานการเงินและบัญชี',
            'contact_line_id' => $map['contact_line_id'] ?? '',
            'signer_name' => $map['signer_name'] ?? '',
            'signer_position' => $map['signer_position'] ?? 'ผู้อำนวยการโรงพยาบาลสมเด็จพระยุพราชตะพานหิน',
            'signer_acting_for' => $map['signer_acting_for'] ?? '',
            'due_days_round_1' => (int) ($map['due_days_round_1'] ?? 30),
            'due_days_round_2' => (int) ($map['due_days_round_2'] ?? 15),
            'due_days_round_3' => (int) ($map['due_days_round_3'] ?? 15),
            'qr_enabled' => ($map['qr_enabled'] ?? '1') === '1',
            'qr_mode' => $map['qr_mode'] ?? 'bill_payment_tag30',
            'biller_id' => $map['biller_id'] ?? '',
            'biller_suffix' => $map['biller_suffix'] ?? '00',
            'promptpay_id' => $map['promptpay_id'] ?? '',
            'merchant_name' => $map['merchant_name'] ?? 'TAPHANHIN CROWN PRINCE',
            'bank_name' => $map['bank_name'] ?? 'ธนาคารกรุงไทย สาขาตะพานหิน',
            'bank_account_no' => $map['bank_account_no'] ?? '',
            'bank_account_name' => $map['bank_account_name'] ?? 'เงินบำรุงโรงพยาบาลสมเด็จพระยุพราชตะพานหิน',
            'slip_verify_url' => $map['slip_verify_url'] ?? '',
            'allowed_department_ids' => DebtCollectionSetting::getAllowedDepartmentIds(),
            'allowed_user_ids' => DebtCollectionSetting::getAllowedUserIds(),
        ];
    }

    private function isQrReady(array $settings, ThaiQrPayloadService $qrService): bool
    {
        if (empty($settings['qr_enabled'])) {
            return false;
        }
        $test = $qrService->generatePayload([
            'qr_mode' => $settings['qr_mode'],
            'biller_id' => $settings['biller_id'],
            'biller_suffix' => $settings['biller_suffix'],
            'promptpay_id' => $settings['promptpay_id'],
            'ref1' => '000000001',
            'ref2' => '690001',
            'amount' => 1.00,
            'merchant_name' => $settings['merchant_name'],
        ]);
        return (bool) ($test['valid'] ?? false);
    }

    /**
     * หน้าหลัก: ตรวจสอบลูกหนี้ค่ารักษาพยาบาลค้างชำระจาก HOSxP & Aging Dashboard
     */
    public function index(Request $request, ThaiQrPayloadService $qrService)
    {
        $this->assertDebtAccess($request);
        $settings = $this->getSettingsSnapshot();

        $activeLetters = DebtCollectionLetter::query()
            ->where('status', '!=', 'cancelled')
            ->get(['id', 'followup_round', 'status', 'total_debt_amount', 'paid_amount']);

        $letterStats = [
            'total_letters' => $activeLetters->count(),
            'round_1_count' => $activeLetters->where('followup_round', 1)->count(),
            'round_2_count' => $activeLetters->where('followup_round', 2)->count(),
            'round_3_count' => $activeLetters->where('followup_round', '>=', 3)->count(),
            'sent_post_count' => $activeLetters->whereIn('status', ['sent_post', 'delivered'])->count(),
            'paid_count' => $activeLetters->where('status', 'paid')->count(),
            'paid_total_amount' => round((float) $activeLetters->where('status', 'paid')->sum('total_debt_amount'), 2),
            'pending_letter_amount' => round((float) $activeLetters->whereNotIn('status', ['paid', 'written_off'])->sum('total_debt_amount'), 2),
        ];

        $today = Carbon::today();
        $defaultStart = $today->copy()->subYear()->startOfMonth()->format('Y-m-d');

        return Inertia::render('debt-collections/index', [
            'settings' => $settings,
            'qrReady' => $this->isQrReady($settings, $qrService),
            'letterStats' => $letterStats,
            'hospitalName' => config('hospital.name', 'โรงพยาบาลสมเด็จพระยุพราชตะพานหิน'),
            'defaultFilters' => [
                'source_mode' => $request->input('source_mode', 'arrear'),
                'patient_type' => $request->input('patient_type', 'ALL'),
                'start_date' => $request->input('start_date', $defaultStart),
                'end_date' => $request->input('end_date', $today->format('Y-m-d')),
                'min_amount' => (float) $request->input('min_amount', 1),
                'min_aging_days' => (int) $request->input('min_aging_days', 0),
                'search' => (string) $request->input('search', ''),
            ],
        ]);
    }

    /**
     * API Proxy ดึงข้อมูลหนี้ค้างชำระจาก HOSxP พร้อมจับคู่ประวัติการออกหนังสือติดตามหนี้ใน hosinfo_v2
     */
    public function fetchOutstanding(Request $request)
    {
        $this->assertDebtAccess($request);
        $apiUrl = $this->hosxpApiBaseUrl();

        $queryParams = [
            'source_mode' => $request->input('source_mode', 'arrear'),
            'patient_type' => $request->input('patient_type', 'ALL'),
            'start_date' => $request->input('start_date'),
            'end_date' => $request->input('end_date'),
            'min_amount' => (float) $request->input('min_amount', 1),
            'min_aging_days' => (int) $request->input('min_aging_days', 0),
            'search' => trim((string) $request->input('search', '')),
            'exclude_claim_pttype' => $request->boolean('exclude_claim_pttype', true),
            'limit' => (int) $request->input('limit', 600),
        ];

        try {
            $res = Http::timeout(15)->get($apiUrl . '/api/v1/finance-debt/outstanding', $queryParams);
            if (!$res->successful()) {
                return response()->json([
                    'success' => false,
                    'hosxp_offline' => true,
                    'message' => 'ไม่สามารถเชื่อมต่อฐานข้อมูล HOSxP ผ่าน API ได้ในขณะนี้ (HTTP ' . $res->status() . ') กรุณาตรวจสอบการเชื่อมต่อเครือข่ายโรงพยาบาล/VPN หรือใช้ปุ่ม "ออกหนังสือแบบกรอกข้อมูลเอง"',
                    'summary' => null,
                    'data' => [],
                ]);
            }

            $payload = $res->json();
            $items = $payload['data'] ?? [];

            // ดึงประวัติหนังสือติดตามหนี้ล่าสุดของแต่ละ HN เพื่อแจ้งสถานะว่าเคยออกครั้งที่ 1/2/3 ไปแล้วหรือยัง
            $hns = collect($items)->pluck('hn')->filter()->unique()->values()->all();
            $latestByHn = [];

            if (!empty($hns)) {
                $letters = DebtCollectionLetter::query()
                    ->whereIn('hn', $hns)
                    ->where('status', '!=', 'cancelled')
                    ->orderByDesc('followup_round')
                    ->orderByDesc('issue_date')
                    ->orderByDesc('id')
                    ->get([
                        'id',
                        'hn',
                        'official_doc_no',
                        'letter_ref_no',
                        'issue_date',
                        'due_date',
                        'followup_round',
                        'status',
                        'total_debt_amount',
                        'postal_tracking_no',
                    ]);

                foreach ($letters as $lt) {
                    if (!isset($latestByHn[$lt->hn])) {
                        $duePassed = $lt->due_date ? Carbon::parse($lt->due_date)->lt(Carbon::today()) : false;
                        $nextRound = $lt->status === 'paid' ? 1 : min(3, ((int) $lt->followup_round) + 1);
                        $latestByHn[$lt->hn] = [
                            'letter_id' => $lt->id,
                            'official_doc_no' => $lt->official_doc_no,
                            'letter_ref_no' => $lt->letter_ref_no,
                            'issue_date' => $lt->issue_date?->format('Y-m-d'),
                            'due_date' => $lt->due_date?->format('Y-m-d'),
                            'followup_round' => (int) $lt->followup_round,
                            'status' => $lt->status,
                            'due_passed' => $duePassed,
                            'suggested_next_round' => $nextRound,
                            'postal_tracking_no' => $lt->postal_tracking_no,
                        ];
                    }
                }
            }

            $enriched = array_map(function ($row) use ($latestByHn) {
                $hn = (string) ($row['hn'] ?? '');
                $row['letter_history'] = $latestByHn[$hn] ?? null;
                return $row;
            }, $items);

            return response()->json([
                'success' => true,
                'hosxp_offline' => false,
                'summary' => $payload['summary'] ?? null,
                'data' => $enriched,
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'hosxp_offline' => true,
                'message' => 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ HOSxP (' . $apiUrl . ') ได้ในขณะนี้ โปรดตรวจสอบเครือข่าย/VPN โรงพยาบาล หรือคลิกปุ่ม "ออกหนังสือแบบกรอกข้อมูลเอง" เพื่อสร้างและพิมพ์หนังสือพร้อม QR Code ได้ทันที',
                'summary' => null,
                'data' => [],
            ]);
        }
    }

    /**
     * API Proxy ดึงรายละเอียดหมวดค่ารักษาพยาบาลราย VN/AN จาก HOSxP (opitemrece + income)
     */
    public function fetchExpenseBreakdown(Request $request)
    {
        $this->assertDebtAccess($request);
        $vn = trim((string) $request->input('vn', ''));
        $an = trim((string) $request->input('an', ''));

        if ($vn === '' && $an === '') {
            return response()->json(['success' => false, 'categories' => []], 422);
        }

        try {
            $res = Http::timeout(10)->get($this->hosxpApiBaseUrl() . '/api/v1/finance-debt/expense-breakdown', [
                'vn' => $vn ?: null,
                'an' => $an ?: null,
            ]);
            if ($res->successful()) {
                return response()->json([
                    'success' => true,
                    ...$res->json(),
                ]);
            }
        } catch (\Exception $e) {
            // fallback
        }

        return response()->json([
            'success' => false,
            'categories' => [],
            'message' => 'ไม่สามารถดึงหมวดค่าใช้จ่ายจาก HOSxP ได้ในขณะนี้',
        ]);
    }

    /**
     * ออกหนังสือติดตามหนี้ (รองรับทั้งออกรายบุคคล, ออกแบบรวมยอดราย HN, ออกแบบกลุ่ม Batch หลายราย และออกแบบกรอกข้อมูลเอง)
     */
    public function issueLetters(Request $request, ThaiQrPayloadService $qrService)
    {
        $actor = $this->assertDebtAccess($request);

        $validated = $request->validate([
            'issue_date' => 'required|date',
            'followup_round' => 'nullable|integer|min:1|max:3',
            'auto_increment_round' => 'nullable|boolean',
            'header_emblem_type' => 'nullable|string|in:garuda,hospital_logo,none',
            'patients' => 'required|array|min:1|max:200',
            'patients.*.hn' => 'required|string|max:30',
            'patients.*.cid' => 'nullable|string|max:20',
            'patients.*.patient_name' => 'required|string|max:255',
            'patients.*.recipient_name' => 'nullable|string|max:255',
            'patients.*.recipient_address' => 'nullable|string|max:1000',
            'patients.*.postal_code' => 'nullable|string|max:15',
            'patients.*.patient_phone' => 'nullable|string|max:100',
            'patients.*.followup_round' => 'nullable|integer|min:1|max:3',
            'patients.*.items' => 'required|array|min:1',
            'patients.*.items.*.source_type' => 'nullable|string|max:30',
            'patients.*.items.*.arrear_id' => 'nullable|string|max:50',
            'patients.*.items.*.vn' => 'nullable|string|max:30',
            'patients.*.items.*.an' => 'nullable|string|max:30',
            'patients.*.items.*.patient_type' => 'nullable|string|in:OPD,IPD',
            'patients.*.items.*.service_date' => 'nullable|date',
            'patients.*.items.*.discharge_date' => 'nullable|date',
            'patients.*.items.*.pttype_code' => 'nullable|string|max:15',
            'patients.*.items.*.pttype_name' => 'nullable|string|max:255',
            'patients.*.items.*.total_income' => 'nullable|numeric|min:0',
            'patients.*.items.*.paid_amount' => 'nullable|numeric|min:0',
            'patients.*.items.*.debt_amount' => 'required|numeric|min:0.01',
            'patients.*.items.*.expense_breakdown' => 'nullable|array',
        ], [
            'patients.required' => 'กรุณาเลือกรายชื่อผู้ป่วยที่ต้องการออกหนังสือติดตามหนี้อย่างน้อย 1 ราย',
        ]);

        $settings = $this->getSettingsSnapshot();
        $issueDate = Carbon::parse($validated['issue_date']);
        $autoNextRound = (bool) ($validated['auto_increment_round'] ?? true);
        $forcedRound = isset($validated['followup_round']) ? (int) $validated['followup_round'] : null;
        $emblemType = $validated['header_emblem_type'] ?? $settings['header_emblem_type'];

        $createdIds = [];

        DB::transaction(function () use (
            $validated,
            $settings,
            $issueDate,
            $autoNextRound,
            $forcedRound,
            $emblemType,
            $actor,
            $qrService,
            &$createdIds
        ) {
            $nextRunning = max(1, (int) DebtCollectionSetting::getValue('doc_next_number', 1));
            $beShortYear = substr((string) ($issueDate->year + 543), -2);
            $monthDigits = $issueDate->format('m');

            foreach ($validated['patients'] as $pData) {
                $hn = trim((string) $pData['hn']);

                // ค้นหาหนังสือฉบับก่อนหน้าของ HN นี้ (ถ้ามี) เพื่ออ้างอิงอัตโนมัติในครั้งที่ 2 หรือ 3
                $prevLetter = DebtCollectionLetter::query()
                    ->where('hn', $hn)
                    ->whereNotIn('status', ['cancelled', 'paid'])
                    ->orderByDesc('followup_round')
                    ->orderByDesc('issue_date')
                    ->orderByDesc('id')
                    ->first();

                if (!empty($pData['followup_round'])) {
                    $round = (int) $pData['followup_round'];
                } elseif ($forcedRound !== null && !$autoNextRound) {
                    $round = $forcedRound;
                } elseif ($prevLetter) {
                    $round = min(3, ((int) $prevLetter->followup_round) + 1);
                } else {
                    $round = $forcedRound ?? 1;
                }

                $dueDays = match ($round) {
                    2 => max(1, (int) $settings['due_days_round_2']),
                    3 => max(1, (int) $settings['due_days_round_3']),
                    default => max(1, (int) $settings['due_days_round_1']),
                };
                $dueDate = $issueDate->copy()->addDays($dueDays);

                $officialDocNo = trim($settings['doc_prefix']) . str_pad((string) $nextRunning, 4, '0', STR_PAD_LEFT);

                // สร้างรหัสอ้างอิงตัวเลขล้วนสำหรับ Ref.2 (เช่น 69120001) ไม่ซ้ำในตาราง
                $seq = $nextRunning;
                do {
                    $letterRefNo = $beShortYear . $monthDigits . str_pad((string) $seq, 4, '0', STR_PAD_LEFT);
                    $exists = DebtCollectionLetter::where('letter_ref_no', $letterRefNo)->exists();
                    if ($exists) {
                        $seq++;
                    }
                } while ($exists);

                $nextRunning++;

                $totalDebt = 0.0;
                foreach ($pData['items'] as $it) {
                    $totalDebt += (float) $it['debt_amount'];
                }
                $totalDebt = round($totalDebt, 2);

                $ref1Digits = preg_replace('/[^A-Za-z0-9]/', '', $hn) ?: '000000000';
                $qrRes = $qrService->generatePayload([
                    'qr_mode' => $settings['qr_mode'],
                    'biller_id' => $settings['biller_id'],
                    'biller_suffix' => $settings['biller_suffix'],
                    'promptpay_id' => $settings['promptpay_id'],
                    'ref1' => $ref1Digits,
                    'ref2' => $letterRefNo,
                    'amount' => $totalDebt,
                    'merchant_name' => $settings['merchant_name'],
                ]);

                $letter = DebtCollectionLetter::create([
                    'letter_ref_no' => $letterRefNo,
                    'official_doc_no' => $officialDocNo,
                    'issue_date' => $issueDate->format('Y-m-d'),
                    'due_date' => $dueDate->format('Y-m-d'),
                    'followup_round' => $round,
                    'previous_letter_id' => ($round > 1 && $prevLetter) ? $prevLetter->id : null,
                    'hn' => $hn,
                    'cid' => trim((string) ($pData['cid'] ?? '')) ?: null,
                    'patient_name' => trim((string) $pData['patient_name']),
                    'recipient_name' => trim((string) ($pData['recipient_name'] ?? '')) ?: trim((string) $pData['patient_name']),
                    'recipient_address' => trim((string) ($pData['recipient_address'] ?? '')) ?: null,
                    'postal_code' => trim((string) ($pData['postal_code'] ?? '')) ?: null,
                    'patient_phone' => trim((string) ($pData['patient_phone'] ?? '')) ?: null,
                    'total_debt_amount' => $totalDebt,
                    'qr_mode' => $settings['qr_mode'],
                    'qr_ref1' => $ref1Digits,
                    'qr_ref2' => $letterRefNo,
                    'qr_payload' => ($qrRes['valid'] ?? false) ? $qrRes['payload'] : null,
                    'header_emblem_type' => $emblemType,
                    'signer_name' => $settings['signer_name'] ?: null,
                    'signer_position' => $settings['signer_position'] ?: null,
                    'signer_acting_for' => $settings['signer_acting_for'] ?: null,
                    'status' => 'printed',
                    'created_by' => $actor->id,
                ]);

                foreach ($pData['items'] as $it) {
                    DebtCollectionLetterItem::create([
                        'letter_id' => $letter->id,
                        'source_type' => $it['source_type'] ?? 'rcpt_arrear',
                        'arrear_id' => !empty($it['arrear_id']) ? (string) $it['arrear_id'] : null,
                        'vn' => !empty($it['vn']) ? (string) $it['vn'] : null,
                        'an' => !empty($it['an']) ? (string) $it['an'] : null,
                        'patient_type' => $it['patient_type'] ?? (!empty($it['an']) ? 'IPD' : 'OPD'),
                        'service_date' => !empty($it['service_date']) ? $it['service_date'] : null,
                        'discharge_date' => !empty($it['discharge_date']) ? $it['discharge_date'] : null,
                        'pttype_code' => $it['pttype_code'] ?? null,
                        'pttype_name' => $it['pttype_name'] ?? null,
                        'total_income' => round((float) ($it['total_income'] ?? $it['debt_amount']), 2),
                        'paid_amount' => round((float) ($it['paid_amount'] ?? 0), 2),
                        'debt_amount' => round((float) $it['debt_amount'], 2),
                        'expense_breakdown' => !empty($it['expense_breakdown']) ? $it['expense_breakdown'] : null,
                    ]);
                }

                $createdIds[] = $letter->id;
            }

            DebtCollectionSetting::setMany(['doc_next_number' => (string) $nextRunning]);
        });

        if (count($createdIds) === 1) {
            return redirect()
                ->route('debt-collections.letters.print', ['id' => $createdIds[0]])
                ->with('success', 'สร้างหนังสือติดตามหนี้พร้อม QR Code เรียบร้อยแล้ว');
        }

        return redirect()
            ->route('debt-collections.letters.batch-print', ['ids' => implode(',', $createdIds)])
            ->with('success', 'สร้างหนังสือติดตามหนี้แบบกลุ่มจำนวน ' . count($createdIds) . ' ฉบับเรียบร้อยแล้ว');
    }

    /**
     * หน้าทะเบียนคุมหนังสือติดตามหนี้ & ติดตามผลการจัดส่งไปรษณีย์/การชำระเงิน
     */
    public function lettersIndex(Request $request)
    {
        $this->assertDebtAccess($request);

        $query = DebtCollectionLetter::with(['items', 'previousLetter:id,official_doc_no,issue_date,followup_round', 'creator:id,name'])
            ->orderByDesc('issue_date')
            ->orderByDesc('id');

        if ($request->filled('search')) {
            $kw = trim((string) $request->input('search'));
            $query->where(function ($q) use ($kw) {
                $q->where('hn', 'like', "%{$kw}%")
                    ->orWhere('patient_name', 'like', "%{$kw}%")
                    ->orWhere('official_doc_no', 'like', "%{$kw}%")
                    ->orWhere('letter_ref_no', 'like', "%{$kw}%")
                    ->orWhere('postal_tracking_no', 'like', "%{$kw}%");
            });
        }

        if ($request->filled('followup_round')) {
            $query->where('followup_round', (int) $request->input('followup_round'));
        }

        if ($request->filled('status')) {
            $query->where('status', (string) $request->input('status'));
        }

        if ($request->filled('start_date')) {
            $query->whereDate('issue_date', '>=', $request->input('start_date'));
        }

        if ($request->filled('end_date')) {
            $query->whereDate('issue_date', '<=', $request->input('end_date'));
        }

        $letters = $query->limit(500)->get();

        $stats = [
            'total' => $letters->count(),
            'total_amount' => round((float) $letters->where('status', '!=', 'cancelled')->sum('total_debt_amount'), 2),
            'printed' => $letters->where('status', 'printed')->count(),
            'sent_post' => $letters->whereIn('status', ['sent_post', 'delivered'])->count(),
            'returned_mail' => $letters->where('status', 'returned_mail')->count(),
            'paid' => $letters->where('status', 'paid')->count(),
            'paid_amount' => round((float) $letters->where('status', 'paid')->sum('total_debt_amount'), 2),
        ];

        return Inertia::render('debt-collections/letters', [
            'letters' => $letters,
            'stats' => $stats,
            'filters' => [
                'search' => (string) $request->input('search', ''),
                'followup_round' => (string) $request->input('followup_round', ''),
                'status' => (string) $request->input('status', ''),
                'start_date' => (string) $request->input('start_date', ''),
                'end_date' => (string) $request->input('end_date', ''),
            ],
        ]);
    }

    /**
     * หน้าพิมพ์หนังสือติดตามหนี้ราชการขนาด A4 พร้อม QR Code และโหมดพิมพ์ซองจดหมาย (รองรับทั้งพิมพ์เดี่ยวและ Batch)
     */
    public function printLetters(Request $request, ThaiQrPayloadService $qrService, ?int $id = null)
    {
        $this->assertDebtAccess($request);
        $settings = $this->getSettingsSnapshot();

        $ids = [];
        if ($id !== null) {
            $ids = [$id];
        } elseif ($request->filled('ids')) {
            $ids = array_values(array_filter(array_map('intval', explode(',', (string) $request->input('ids')))));
        }

        if (empty($ids)) {
            return redirect()->route('debt-collections.letters')->with('error', 'ไม่พบรายการหนังสือที่ต้องการพิมพ์');
        }

        $letters = DebtCollectionLetter::with([
            'items',
            'previousLetter:id,official_doc_no,issue_date,followup_round',
            'creator:id,name',
        ])
            ->whereIn('id', $ids)
            ->orderBy('id')
            ->get();

        if ($letters->isEmpty()) {
            return redirect()->route('debt-collections.letters')->with('error', 'ไม่พบข้อมูลหนังสือติดตามหนี้');
        }

        // คำนวณ QR Payload สดจากค่าตั้งค่าปัจจุบัน (กรณีเพิ่งอัปเดต Biller ID หรือ PromptPay ID) พร้อมคำอ่านเงินบาทไทย
        $preparedLetters = $letters->map(function (DebtCollectionLetter $lt) use ($settings, $qrService) {
            $ref1 = $lt->qr_ref1 ?: (preg_replace('/[^A-Za-z0-9]/', '', $lt->hn) ?: '000000000');
            $ref2 = $lt->qr_ref2 ?: $lt->letter_ref_no;

            $qrRes = $qrService->generatePayload([
                'qr_mode' => $settings['qr_mode'],
                'biller_id' => $settings['biller_id'],
                'biller_suffix' => $settings['biller_suffix'],
                'promptpay_id' => $settings['promptpay_id'],
                'ref1' => $ref1,
                'ref2' => $ref2,
                'amount' => (float) $lt->total_debt_amount,
                'merchant_name' => $settings['merchant_name'],
            ]);

            if (($qrRes['valid'] ?? false) && $qrRes['payload'] !== $lt->qr_payload) {
                $lt->update([
                    'qr_mode' => $settings['qr_mode'],
                    'qr_ref1' => $qrRes['ref1'],
                    'qr_ref2' => $qrRes['ref2'],
                    'qr_payload' => $qrRes['payload'],
                ]);
            }

            $arr = $lt->toArray();
            $arr['baht_text'] = $qrService->bahtText((float) $lt->total_debt_amount);
            $arr['qr_valid'] = (bool) ($qrRes['valid'] ?? false);
            $arr['qr_payload'] = ($qrRes['valid'] ?? false) ? $qrRes['payload'] : ($lt->qr_payload ?? '');
            $arr['qr_error'] = $qrRes['error'] ?? null;
            return $arr;
        });

        $signableUsers = User::where('is_active', 1)
            ->orderBy('name')
            ->get(['id', 'name', 'role', 'signature_image']);

        return Inertia::render('debt-collections/print', [
            'letters' => $preparedLetters,
            'settings' => $settings,
            'hospitalName' => config('hospital.name', 'โรงพยาบาลสมเด็จพระยุพราชตะพานหิน'),
            'initialViewMode' => $request->input('mode', 'letter'), // letter | envelope
            'signableUsers' => $signableUsers,
        ]);
    }

    /**
     * อัปเดตข้อมูลหนังสือติดตามหนี้ หรือบันทึกสถานะการจัดส่งไปรษณีย์ / การชำระเงิน
     */
    public function updateLetter(Request $request, int $id, ThaiQrPayloadService $qrService)
    {
        $this->assertDebtAccess($request);
        $letter = DebtCollectionLetter::findOrFail($id);

        $validated = $request->validate([
            'official_doc_no' => 'nullable|string|max:100',
            'issue_date' => 'nullable|date',
            'due_date' => 'nullable|date',
            'followup_round' => 'nullable|integer|min:1|max:3',
            'recipient_name' => 'nullable|string|max:255',
            'recipient_address' => 'nullable|string|max:1000',
            'postal_code' => 'nullable|string|max:15',
            'patient_phone' => 'nullable|string|max:100',
            'total_debt_amount' => 'nullable|numeric|min:0.01',
            'header_emblem_type' => 'nullable|string|in:garuda,hospital_logo,none',
            'custom_subject' => 'nullable|string|max:255',
            'custom_body' => 'nullable|string|max:5000',
            'signer_name' => 'nullable|string|max:255',
            'signer_position' => 'nullable|string|max:255',
            'signer_acting_for' => 'nullable|string|max:255',
            'status' => 'nullable|string|in:printed,sent_post,delivered,returned_mail,contacted,installment,paid,written_off,cancelled',
            'postal_tracking_no' => 'nullable|string|max:100',
            'sent_post_date' => 'nullable|date',
            'paid_amount' => 'nullable|numeric|min:0',
            'hosxp_rcpt_no' => 'nullable|string|max:100',
            'note' => 'nullable|string|max:2000',
        ]);

        $updates = array_filter($validated, fn ($v) => $v !== null);

        if (isset($validated['status']) && $validated['status'] === 'paid' && !$letter->paid_at) {
            $updates['paid_at'] = now();
            if (!isset($validated['paid_amount'])) {
                $updates['paid_amount'] = $letter->total_debt_amount;
            }
        }

        if (isset($validated['status']) && $validated['status'] === 'sent_post' && empty($validated['sent_post_date']) && !$letter->sent_post_date) {
            $updates['sent_post_date'] = Carbon::today()->format('Y-m-d');
        }

        // หากมีการปรับยอดหนี้รวม ให้คำนวณ QR Payload ใหม่ทันที
        if (isset($validated['total_debt_amount'])) {
            $settings = $this->getSettingsSnapshot();
            $qrRes = $qrService->generatePayload([
                'qr_mode' => $settings['qr_mode'],
                'biller_id' => $settings['biller_id'],
                'biller_suffix' => $settings['biller_suffix'],
                'promptpay_id' => $settings['promptpay_id'],
                'ref1' => $letter->qr_ref1 ?: $letter->hn,
                'ref2' => $letter->qr_ref2 ?: $letter->letter_ref_no,
                'amount' => (float) $validated['total_debt_amount'],
                'merchant_name' => $settings['merchant_name'],
            ]);
            if ($qrRes['valid'] ?? false) {
                $updates['qr_payload'] = $qrRes['payload'];
            }
        }

        $letter->update($updates);

        return back()->with('success', "บันทึกข้อมูลหนังสือ {$letter->official_doc_no} เรียบร้อยแล้ว");
    }

    /**
     * ซิงค์ตรวจสอบสถานะการชำระเงินจริงจากฐานข้อมูล HOSxP สำหรับหนังสือที่ยังค้างชำระ
     */
    public function reconcileWithHosxp(Request $request)
    {
        $this->assertDebtAccess($request);

        $targetLetterId = $request->input('letter_id');
        $lettersQuery = DebtCollectionLetter::with('items')
            ->whereNotIn('status', ['paid', 'cancelled', 'written_off']);

        if ($targetLetterId) {
            $lettersQuery->where('id', (int) $targetLetterId);
        }

        $openLetters = $lettersQuery->limit(200)->get();
        if ($openLetters->isEmpty()) {
            return back()->with('success', 'ไม่มีรายการหนังสือค้างชำระที่ต้องตรวจสอบ');
        }

        $checkPayload = [];
        foreach ($openLetters as $lt) {
            foreach ($lt->items as $it) {
                $checkPayload[] = [
                    'item_id' => $it->id,
                    'source_type' => $it->source_type,
                    'arrear_id' => $it->arrear_id,
                    'vn' => $it->vn,
                    'an' => $it->an,
                    'hn' => $lt->hn,
                ];
            }
        }

        if (empty($checkPayload)) {
            return back()->with('error', 'ไม่พบรายการ Visit/AN ย่อยสำหรับตรวจสอบกับ HOSxP');
        }

        try {
            $res = Http::timeout(15)->post(
                $this->hosxpApiBaseUrl() . '/api/v1/finance-debt/reconcile-check',
                ['items' => array_slice($checkPayload, 0, 500)]
            );

            if (!$res->successful()) {
                return back()->with('error', 'ไม่สามารถเชื่อมต่อ HOSxP API เพื่อซิงค์ยอดชำระได้ในขณะนี้');
            }

            $resultMap = collect($res->json('results') ?? [])->keyBy('item_id');
            $clearedLettersCount = 0;

            foreach ($openLetters as $lt) {
                $allCleared = $lt->items->isNotEmpty();
                $latestRcpt = '';

                foreach ($lt->items as $it) {
                    $r = $resultMap->get($it->id);
                    if ($r) {
                        $isCleared = (bool) ($r['is_cleared'] ?? false);
                        $rcptNo = (string) ($r['hosxp_rcpt_no'] ?? '');
                        if ($rcptNo !== '') {
                            $latestRcpt = $rcptNo;
                        }
                        $it->update([
                            'is_cleared_in_hosxp' => $isCleared,
                            'hosxp_rcpt_no' => $rcptNo ?: $it->hosxp_rcpt_no,
                            'last_checked_at' => now(),
                        ]);
                        if (!$isCleared) {
                            $allCleared = false;
                        }
                    } else {
                        $allCleared = false;
                    }
                }

                if ($allCleared) {
                    $lt->update([
                        'status' => 'paid',
                        'paid_at' => now(),
                        'paid_amount' => $lt->total_debt_amount,
                        'hosxp_rcpt_no' => $latestRcpt ?: $lt->hosxp_rcpt_no,
                    ]);
                    $clearedLettersCount++;
                }
            }

            return back()->with(
                'success',
                "ตรวจสอบข้อมูลกับ HOSxP สำเร็จ (" . count($openLetters) . " ฉบับ) — พบชำระเสร็จสิ้นแล้ว {$clearedLettersCount} ฉบับ"
            );
        } catch (\Exception $e) {
            return back()->with('error', 'ไม่สามารถเชื่อมต่อฐานข้อมูล HOSxP ได้ในขณะนี้ โปรดตรวจสอบเครือข่าย/VPN โรงพยาบาล');
        }
    }

    /**
     * หน้าตั้งค่าระบบหนังสือติดตามหนี้, บัญชี Thai QR Payment & สิทธิ์เจ้าหน้าที่การเงิน
     */
    public function settings(Request $request)
    {
        $this->assertDebtAccess($request);

        $settings = $this->getSettingsSnapshot();
        $departments = Department::orderBy('dp_name')->get(['id', 'dp_name']);
        $users = User::where('is_active', 1)->orderBy('name')->get(['id', 'name', 'role', 'department_id', 'signature_image']);

        return Inertia::render('debt-collections/settings', [
            'settings' => $settings,
            'departments' => $departments,
            'users' => $users,
            'isAdmin' => $request->user()->role === 'admin',
            'hospitalName' => config('hospital.name', 'โรงพยาบาลสมเด็จพระยุพราชตะพานหิน'),
        ]);
    }

    /**
     * บันทึกการตั้งค่าระบบติดตามหนี้และบัญชี QR Code
     */
    public function saveSettings(Request $request)
    {
        $user = $this->assertDebtAccess($request);

        $validated = $request->validate([
            'header_emblem_type' => 'required|string|in:garuda,hospital_logo,none',
            'doc_prefix' => 'required|string|max:60',
            'doc_next_number' => 'required|integer|min:1|max:999999',
            'hospital_department_name' => 'required|string|max:255',
            'hospital_address' => 'required|string|max:500',
            'contact_phone' => 'required|string|max:150',
            'contact_line_id' => 'nullable|string|max:100',
            'signer_name' => 'nullable|string|max:255',
            'signer_position' => 'required|string|max:255',
            'signer_acting_for' => 'nullable|string|max:255',
            'due_days_round_1' => 'required|integer|min:1|max:365',
            'due_days_round_2' => 'required|integer|min:1|max:365',
            'due_days_round_3' => 'required|integer|min:1|max:365',
            'qr_enabled' => 'required|boolean',
            'qr_mode' => 'required|string|in:bill_payment_tag30,promptpay_tag29',
            'biller_id' => 'nullable|string|max:30',
            'biller_suffix' => 'nullable|string|max:5',
            'promptpay_id' => 'nullable|string|max:30',
            'merchant_name' => 'nullable|string|max:40',
            'bank_name' => 'nullable|string|max:255',
            'bank_account_no' => 'nullable|string|max:60',
            'bank_account_name' => 'nullable|string|max:255',
            'slip_verify_url' => 'nullable|string|max:500',
            'allowed_department_ids' => 'nullable|array',
            'allowed_department_ids.*' => 'integer',
            'allowed_user_ids' => 'nullable|array',
            'allowed_user_ids.*' => 'integer',
        ]);

        $pairs = [
            'header_emblem_type' => $validated['header_emblem_type'],
            'doc_prefix' => trim($validated['doc_prefix']),
            'doc_next_number' => (string) $validated['doc_next_number'],
            'hospital_department_name' => trim($validated['hospital_department_name']),
            'hospital_address' => trim($validated['hospital_address']),
            'contact_phone' => trim($validated['contact_phone']),
            'contact_line_id' => trim((string) ($validated['contact_line_id'] ?? '')),
            'signer_name' => trim((string) ($validated['signer_name'] ?? '')),
            'signer_position' => trim($validated['signer_position']),
            'signer_acting_for' => trim((string) ($validated['signer_acting_for'] ?? '')),
            'due_days_round_1' => (string) $validated['due_days_round_1'],
            'due_days_round_2' => (string) $validated['due_days_round_2'],
            'due_days_round_3' => (string) $validated['due_days_round_3'],
            'qr_enabled' => $validated['qr_enabled'] ? '1' : '0',
            'qr_mode' => $validated['qr_mode'],
            'biller_id' => preg_replace('/\D/', '', (string) ($validated['biller_id'] ?? '')),
            'biller_suffix' => preg_replace('/\D/', '', (string) ($validated['biller_suffix'] ?? '00')) ?: '00',
            'promptpay_id' => preg_replace('/\D/', '', (string) ($validated['promptpay_id'] ?? '')),
            'merchant_name' => trim((string) ($validated['merchant_name'] ?? 'TAPHANHIN CROWN PRINCE')),
            'bank_name' => trim((string) ($validated['bank_name'] ?? '')),
            'bank_account_no' => trim((string) ($validated['bank_account_no'] ?? '')),
            'bank_account_name' => trim((string) ($validated['bank_account_name'] ?? '')),
            'slip_verify_url' => trim((string) ($validated['slip_verify_url'] ?? '')),
        ];

        // เฉพาะผู้ดูแลระบบ (Admin) แก้ไขสิทธิ์หน่วยงาน/รายบุคคลได้
        if ($user->role === 'admin') {
            $pairs['allowed_department_ids'] = array_values(array_map('intval', $validated['allowed_department_ids'] ?? []));
            $pairs['allowed_user_ids'] = array_values(array_map('intval', $validated['allowed_user_ids'] ?? []));
        }

        DebtCollectionSetting::setMany($pairs);

        return back()->with('success', 'บันทึกการตั้งค่าระบบติดตามหนี้และบัญชี Thai QR Payment เรียบร้อยแล้ว');
    }

    /**
     * API จำลองสร้างรหัส EMVCo QR Payload สำหรับทดสอบสแกนด้วยแอปธนาคารในหน้าตั้งค่า
     */
    public function previewQr(Request $request, ThaiQrPayloadService $qrService)
    {
        $this->assertDebtAccess($request);

        $res = $qrService->generatePayload([
            'qr_mode' => $request->input('qr_mode', 'bill_payment_tag30'),
            'biller_id' => $request->input('biller_id', ''),
            'biller_suffix' => $request->input('biller_suffix', '00'),
            'promptpay_id' => $request->input('promptpay_id', ''),
            'ref1' => $request->input('ref1', '000256972'),
            'ref2' => $request->input('ref2', '69120001'),
            'amount' => (float) $request->input('amount', 1.00),
            'merchant_name' => $request->input('merchant_name', 'TAPHANHIN CROWN PRINCE'),
        ]);

        return response()->json($res);
    }
}
