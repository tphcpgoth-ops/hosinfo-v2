<?php

namespace App\Http\Controllers;

use App\Jobs\SendMediaJobLineNotificationJob;
use App\Models\Department;
use App\Models\MediaCategory;
use App\Models\MediaJobAttachment;
use App\Models\MediaJobEvaluation;
use App\Models\MediaJobLog;
use App\Models\MediaJobRequest;
use App\Models\MediaLineNotification;
use App\Models\MediaSetting;
use App\Models\User;
use App\Services\LineOaMessagingService;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Inertia\Inertia;

class MediaJobController extends Controller
{
    /**
     * หน้าหลักของผู้ขอรับบริการ: งานของฉัน / งานค้างของหน่วยงาน / คิวงานรวม
     */
    public function index(Request $request)
    {
        $user = $request->user();
        $isStaff = $user->isMediaStaff();

        // คำนวณลำดับคิวปัจจุบันของใบงานที่อยู่ในคิวทั้งหมด
        $queueMap = $this->buildActiveQueueRankMap();

        // งานทั้งหมดของผู้ขอเอง และของหน่วยงานผู้ขอ
        $myJobs = MediaJobRequest::with(['category', 'department', 'assignee', 'evaluation'])
            ->where('requester_id', $user->id)
            ->orderByDesc('id')
            ->get()
            ->map(fn ($j) => $this->appendQueueRank($j, $queueMap));

        $deptJobs = collect();
        if ($user->department_id) {
            $deptJobs = MediaJobRequest::with(['requester', 'category', 'department', 'assignee', 'evaluation'])
                ->where('department_id', $user->department_id)
                ->orderByDesc('id')
                ->limit(100)
                ->get()
                ->map(fn ($j) => $this->appendQueueRank($j, $queueMap));
        }

        // คิวงานรวมของทั้งโรงพยาบาล (แสดงความโปร่งใสของลำดับคิว)
        $publicQueue = MediaJobRequest::with(['requester:id,name', 'category', 'department', 'assignee:id,name'])
            ->whereIn('status', ['pending', 'queued', 'in_progress', 'revision', 'delivered'])
            ->orderByRaw("FIELD(status, 'in_progress', 'revision', 'queued', 'pending', 'delivered')")
            ->orderBy('queue_order')
            ->orderBy('due_date')
            ->orderBy('id')
            ->limit(150)
            ->get()
            ->map(fn ($j) => $this->appendQueueRank($j, $queueMap));

        $unacceptedJobs = $myJobs->where('status', 'delivered')->values();

        return Inertia::render('media-jobs/index', [
            'isStaff' => $isStaff,
            'myJobs' => $myJobs,
            'deptJobs' => $deptJobs,
            'publicQueue' => $publicQueue,
            'unacceptedJobs' => $unacceptedJobs,
            'categories' => MediaCategory::where('is_active', true)->orderBy('sort_order')->get(),
            'lineStatus' => $this->getUserLineStatus($user),
        ]);
    }

    /**
     * หน้าแบบฟอร์มสร้างใบสั่งงานโสตศิลป์ใหม่
     */
    public function create(Request $request)
    {
        $user = $request->user();
        $categories = MediaCategory::where('is_active', true)->orderBy('sort_order')->get();
        $departments = Department::active()->orderBy('dp_name')->get(['id', 'dp_name']);

        $myActiveJobs = MediaJobRequest::with(['category'])
            ->where('requester_id', $user->id)
            ->whereIn('status', ['pending', 'queued', 'in_progress', 'revision', 'delivered'])
            ->orderByDesc('id')
            ->get();

        $unacceptedCount = $myActiveJobs->where('status', 'delivered')->count();
        $blockThreshold = (int) MediaSetting::getValue('block_new_if_unaccepted_count', '0');
        $isBlockedByUnaccepted = $blockThreshold > 0 && $unacceptedCount >= $blockThreshold;

        return Inertia::render('media-jobs/create', [
            'categories' => $categories,
            'departments' => $departments,
            'myActiveJobs' => $myActiveJobs,
            'unacceptedCount' => $unacceptedCount,
            'blockThreshold' => $blockThreshold,
            'isBlockedByUnaccepted' => $isBlockedByUnaccepted,
            'lineStatus' => $this->getUserLineStatus($user),
        ]);
    }

    /**
     * บันทึกใบสั่งงานโสตศิลป์ใหม่
     */
    public function store(Request $request)
    {
        $user = $request->user();

        $blockThreshold = (int) MediaSetting::getValue('block_new_if_unaccepted_count', '0');
        if ($blockThreshold > 0) {
            $unaccepted = MediaJobRequest::where('requester_id', $user->id)
                ->where('status', 'delivered')
                ->count();
            if ($unaccepted >= $blockThreshold) {
                return back()->withErrors([
                    'title' => "ท่านมีงานที่ส่งมอบแล้วแต่ยังไม่ได้กดตรวจรับ/ประเมินจำนวน {$unaccepted} งาน กรุณากดตรวจรับงานเดิมก่อนสั่งงานใหม่",
                ])->withInput();
            }
        }

        $validated = $request->validate([
            'category_id' => 'required|exists:media_categories,id',
            'department_id' => 'nullable|exists:departments,id',
            'contact_phone' => 'required|string|max:120',
            'title' => 'required|string|max:255',
            'description' => 'nullable|string',
            'spec_details' => 'nullable|array',
            'requested_urgency' => 'required|in:normal,urgent,critical',
            'urgency_reason' => 'nullable|string|max:1000',
            'due_date' => 'required|date',
            'event_date' => 'nullable|date',
            'event_start_time' => 'nullable|string|max:10',
            'event_end_time' => 'nullable|string|max:10',
            'location' => 'nullable|string|max:255',
            'reference_links' => 'nullable|array',
            'reference_links.*' => 'nullable|string|max:1000',
            'files.*' => 'nullable|file|max:25600', // สูงสุดไฟล์ละ 25 MB
        ], [
            'category_id.required' => 'กรุณาเลือกประเภทงานโสตศิลป์',
            'contact_phone.required' => 'กรุณาระบุเบอร์โทรศัพท์/ช่องทางติดต่อกลับ',
            'title.required' => 'กรุณาระบุหัวข้อ/ชื่องาน',
            'due_date.required' => 'กรุณาระบุวันที่ต้องการใช้งาน',
        ]);

        if (in_array($validated['requested_urgency'], ['urgent', 'critical'], true) && empty(trim((string) ($validated['urgency_reason'] ?? '')))) {
            return back()->withErrors([
                'urgency_reason' => 'กรณีเลือกงานด่วนหรือด่วนที่สุด กรุณาระบุเหตุผลความจำเป็นเร่งด่วน',
            ])->withInput();
        }

        $eventStartAt = null;
        $eventEndAt = null;
        if (!empty($validated['event_date'])) {
            $startTime = !empty($validated['event_start_time']) ? $validated['event_start_time'] : '08:30';
            $eventStartAt = "{$validated['event_date']} {$startTime}:00";
            if (!empty($validated['event_end_time'])) {
                $eventEndAt = "{$validated['event_date']} {$validated['event_end_time']}:00";
            }
        }

        $jobNumber = $this->generateJobNumber();
        $nextQueueOrder = (int) (MediaJobRequest::whereIn('status', ['queued', 'in_progress', 'revision'])->max('queue_order') ?? 0) + 10;

        $job = MediaJobRequest::create([
            'job_number' => $jobNumber,
            'requester_id' => $user->id,
            'department_id' => $validated['department_id'] ?? $user->department_id,
            'contact_phone' => $validated['contact_phone'],
            'category_id' => $validated['category_id'],
            'title' => $validated['title'],
            'description' => $validated['description'] ?? null,
            'spec_details' => $validated['spec_details'] ?? null,
            'requested_urgency' => $validated['requested_urgency'],
            'urgency_reason' => $validated['urgency_reason'] ?? null,
            'due_date' => $validated['due_date'],
            'event_start_at' => $eventStartAt,
            'event_end_at' => $eventEndAt,
            'location' => $validated['location'] ?? null,
            'status' => 'pending',
            'queue_order' => $nextQueueOrder,
        ]);

        // บันทึกไฟล์แนบบรีฟงาน
        if ($request->hasFile('files')) {
            foreach ($request->file('files') as $file) {
                if (!$file) {
                    continue;
                }
                $path = $file->store("media-jobs/{$job->id}/brief", 'public');
                MediaJobAttachment::create([
                    'job_id' => $job->id,
                    'attachment_type' => 'request_file',
                    'revision_round' => 0,
                    'file_name' => $file->getClientOriginalName(),
                    'file_path_or_url' => '/storage/' . $path,
                    'file_size' => $file->getSize(),
                    'mime_type' => $file->getClientMimeType(),
                    'uploaded_by' => $user->id,
                ]);
            }
        }

        // บันทึกลิงก์อ้างอิง
        if (!empty($validated['reference_links']) && is_array($validated['reference_links'])) {
            foreach ($validated['reference_links'] as $idx => $link) {
                $cleanLink = trim((string) $link);
                if ($cleanLink === '') {
                    continue;
                }
                MediaJobAttachment::create([
                    'job_id' => $job->id,
                    'attachment_type' => 'request_link',
                    'revision_round' => 0,
                    'file_name' => 'ลิงก์อ้างอิง #' . ($idx + 1),
                    'file_path_or_url' => $cleanLink,
                    'uploaded_by' => $user->id,
                ]);
            }
        }

        MediaJobLog::create([
            'job_id' => $job->id,
            'actor_id' => $user->id,
            'action' => 'created',
            'from_status' => null,
            'to_status' => 'pending',
            'note' => "สร้างใบสั่งงานโสตศิลป์ ({$job->job_number})",
        ]);

        $this->dispatchLineEvent($job->id, 'job_created');

        return redirect()
            ->route('media-jobs.show', $job->id)
            ->with('success', "สร้างใบสั่งงานเลขที่ {$job->job_number} เรียบร้อยแล้ว");
    }

    /**
     * หน้ารายละเอียดใบงาน การส่งมอบงาน การรับมอบงาน ประเมินผล และตรวจสอบงานค้างของผู้ขอ
     */
    public function show(Request $request, $id)
    {
        $user = $request->user();
        $isStaff = $user->isMediaStaff();

        $job = MediaJobRequest::with([
            'requester.department',
            'department',
            'category',
            'assignee',
            'attachments.uploader:id,name',
            'logs.actor:id,name',
            'evaluation.evaluator:id,name',
            'lineNotifications',
        ])->findOrFail($id);

        $queueMap = $this->buildActiveQueueRankMap();
        $queueRank = $queueMap[$job->id] ?? null;

        // สรุปงานค้างของผู้ขอคนนี้ และหน่วยงานของผู้ขอคนนี้ (ตามโจทย์ "ดูงานค้างของคนขอ")
        $requesterPendingJobs = MediaJobRequest::with(['category', 'assignee:id,name'])
            ->where('requester_id', $job->requester_id)
            ->whereIn('status', ['pending', 'queued', 'in_progress', 'revision', 'delivered'])
            ->orderBy('due_date')
            ->get(['id', 'job_number', 'title', 'category_id', 'status', 'due_date', 'assigned_to']);

        $deptPendingCount = 0;
        if ($job->department_id) {
            $deptPendingCount = MediaJobRequest::where('department_id', $job->department_id)
                ->whereIn('status', ['pending', 'queued', 'in_progress', 'revision', 'delivered'])
                ->count();
        }

        $requesterBacklog = [
            'total_active' => $requesterPendingJobs->count(),
            'unaccepted_delivered' => $requesterPendingJobs->where('status', 'delivered')->count(),
            'in_queue' => $requesterPendingJobs->whereIn('status', ['pending', 'queued', 'in_progress', 'revision'])->count(),
            'department_active' => $deptPendingCount,
            'items' => $requesterPendingJobs,
        ];

        $staffList = $this->getMediaStaffUsers();

        return Inertia::render('media-jobs/show', [
            'job' => $job,
            'queueRank' => $queueRank,
            'isStaff' => $isStaff,
            'canAcceptOrRevise' => $user->id === $job->requester_id || $isStaff,
            'requesterBacklog' => $requesterBacklog,
            'staffList' => $staffList,
            'lineStatus' => $this->getUserLineStatus($user),
        ]);
    }

    /**
     * หน้าพิมพ์เอกสารสรุปการรับงานโสตศิลป์ขนาด A4 (สำหรับแนบเป็นหลักฐานประกอบการจัดซื้อวัสดุในการจัดทำงาน)
     */
    public function printSummary(Request $request, $id)
    {
        $job = MediaJobRequest::with([
            'requester.department',
            'department',
            'category',
            'assignee',
            'attachments',
            'logs.actor:id,name,signature_image',
        ])->findOrFail($id);

        // หาชื่อผู้รับงานจากผู้รับผิดชอบที่มอบหมาย หรือจากประวัติผู้กดรับงานเข้าคิว
        $acceptedLog = $job->logs->firstWhere('action', 'accepted_into_queue');
        $defaultReceiverName = $job->assignee?->name
            ?: ($acceptedLog?->actor?->name ?: '');

        $signableUsers = User::where('is_active', 1)
            ->orderBy('name')
            ->get(['id', 'name', 'role', 'department_id', 'signature_image']);

        return Inertia::render('media-jobs/print', [
            'job' => $job,
            'hospitalName' => config('hospital.name', 'โรงพยาบาลสมเด็จพระยุพราชตะพานหิน'),
            'defaultReceiverName' => $defaultReceiverName,
            'staffList' => $this->getMediaStaffUsers(),
            'signableUsers' => $signableUsers,
        ]);
    }

    /**
     * เจ้าหน้าที่โสตศิลป์: รับงานเข้าคิว + อนุมัติระดับความเร่งด่วน + มอบหมายผู้รับผิดชอบ
     */
    public function acceptIntoQueue(Request $request, $id)
    {
        $user = $request->user();
        if (!$user->isMediaStaff()) {
            abort(403, 'เฉพาะเจ้าหน้าที่โสตศิลป์หรือผู้ดูแลระบบเท่านั้น');
        }

        $job = MediaJobRequest::findOrFail($id);

        $validated = $request->validate([
            'approved_urgency' => 'required|in:normal,urgent,critical',
            'assigned_to' => 'nullable|exists:users,id',
            'due_date' => 'nullable|date',
            'place_at_top' => 'nullable|boolean',
            'staff_note' => 'nullable|string|max:1000',
        ]);

        $prevStatus = $job->status;

        if (!empty($validated['place_at_top'])) {
            $minOrder = (int) (MediaJobRequest::whereIn('status', ['queued', 'in_progress', 'revision'])->min('queue_order') ?? 10);
            $queueOrder = $minOrder - 10;
        } else {
            $urgencyBase = match ($validated['approved_urgency']) {
                'critical' => 1000,
                'urgent' => 5000,
                default => 10000,
            };
            $maxSameTier = (int) (MediaJobRequest::whereIn('status', ['queued', 'in_progress', 'revision'])
                ->where('queue_order', '>=', $urgencyBase)
                ->where('queue_order', '<', $urgencyBase + 3999)
                ->max('queue_order') ?? $urgencyBase);
            $queueOrder = $maxSameTier + 10;
        }

        $job->update([
            'approved_urgency' => $validated['approved_urgency'],
            'assigned_to' => $validated['assigned_to'] ?: $user->id,
            'due_date' => $validated['due_date'] ?: $job->due_date,
            'status' => 'queued',
            'queue_order' => $queueOrder,
            'staff_note' => $validated['staff_note'] ?? $job->staff_note,
            'accepted_by_staff_at' => $job->accepted_by_staff_at ?: now(),
        ]);

        MediaJobLog::create([
            'job_id' => $job->id,
            'actor_id' => $user->id,
            'action' => 'queued',
            'from_status' => $prevStatus,
            'to_status' => 'queued',
            'note' => $validated['staff_note'] ?: 'รับงานเข้าสู่คิวงานโสตศิลป์เรียบร้อยแล้ว',
        ]);

        $this->dispatchLineEvent($job->id, 'job_queued', $validated['staff_note'] ?? null);

        return back()->with('success', "รับใบงาน {$job->job_number} เข้าสู่คิวเรียบร้อยแล้ว พร้อมแจ้งเตือน LINE OA ให้ผู้ขอ");
    }

    /**
     * เจ้าหน้าที่โสตศิลป์: อัปเดตสถานะงาน (กำลังดำเนินการ / ยกเลิก / เปลี่ยนผู้รับผิดชอบ)
     */
    public function updateStatus(Request $request, $id)
    {
        $user = $request->user();
        if (!$user->isMediaStaff()) {
            abort(403, 'เฉพาะเจ้าหน้าที่โสตศิลป์หรือผู้ดูแลระบบเท่านั้น');
        }

        $job = MediaJobRequest::findOrFail($id);

        $validated = $request->validate([
            'status' => 'required|in:pending,queued,in_progress,cancelled',
            'assigned_to' => 'nullable|exists:users,id',
            'approved_urgency' => 'nullable|in:normal,urgent,critical',
            'staff_note' => 'nullable|string|max:1000',
        ]);

        $prevStatus = $job->status;
        $updates = [
            'status' => $validated['status'],
            'staff_note' => $validated['staff_note'] ?? $job->staff_note,
        ];

        if (array_key_exists('assigned_to', $validated) && $validated['assigned_to']) {
            $updates['assigned_to'] = $validated['assigned_to'];
        }
        if (!empty($validated['approved_urgency'])) {
            $updates['approved_urgency'] = $validated['approved_urgency'];
        }
        if ($validated['status'] === 'in_progress' && !$job->started_at) {
            $updates['started_at'] = now();
        }

        $job->update($updates);

        MediaJobLog::create([
            'job_id' => $job->id,
            'actor_id' => $user->id,
            'action' => 'status_changed',
            'from_status' => $prevStatus,
            'to_status' => $validated['status'],
            'note' => $validated['staff_note'] ?: "เปลี่ยนสถานะเป็น {$validated['status']}",
        ]);

        if ($validated['status'] === 'in_progress') {
            $this->dispatchLineEvent($job->id, 'job_in_progress', $validated['staff_note'] ?? null);
        } elseif ($validated['status'] === 'cancelled') {
            $this->dispatchLineEvent($job->id, 'job_cancelled', $validated['staff_note'] ?? null);
        } elseif ($validated['status'] === 'queued') {
            $this->dispatchLineEvent($job->id, 'job_queued', $validated['staff_note'] ?? null);
        }

        return back()->with('success', 'อัปเดตสถานะใบงานและส่งแจ้งเตือน LINE OA เรียบร้อยแล้ว');
    }

    /**
     * เจ้าหน้าที่โสตศิลป์: ส่งมอบผลงาน (แนบไฟล์ผลงาน และ/หรือ ลิงก์ดาวน์โหลด)
     */
    public function deliverJob(Request $request, $id)
    {
        $user = $request->user();
        if (!$user->isMediaStaff()) {
            abort(403, 'เฉพาะเจ้าหน้าที่โสตศิลป์หรือผู้ดูแลระบบเท่านั้น');
        }

        $job = MediaJobRequest::findOrFail($id);

        $validated = $request->validate([
            'staff_note' => 'nullable|string|max:1500',
            'delivery_links' => 'nullable|array',
            'delivery_links.*' => 'nullable|string|max:1000',
            'delivery_files.*' => 'nullable|file|max:51200', // สูงสุดไฟล์ละ 50 MB
        ]);

        $prevStatus = $job->status;
        $round = $job->revision_count;

        if ($request->hasFile('delivery_files')) {
            foreach ($request->file('delivery_files') as $file) {
                if (!$file) {
                    continue;
                }
                $path = $file->store("media-jobs/{$job->id}/delivery", 'public');
                MediaJobAttachment::create([
                    'job_id' => $job->id,
                    'attachment_type' => 'delivery_file',
                    'revision_round' => $round,
                    'file_name' => $file->getClientOriginalName(),
                    'file_path_or_url' => '/storage/' . $path,
                    'file_size' => $file->getSize(),
                    'mime_type' => $file->getClientMimeType(),
                    'uploaded_by' => $user->id,
                ]);
            }
        }

        if (!empty($validated['delivery_links']) && is_array($validated['delivery_links'])) {
            foreach ($validated['delivery_links'] as $idx => $link) {
                $clean = trim((string) $link);
                if ($clean === '') {
                    continue;
                }
                MediaJobAttachment::create([
                    'job_id' => $job->id,
                    'attachment_type' => 'delivery_link',
                    'revision_round' => $round,
                    'file_name' => 'ลิงก์ผลงาน #' . ($idx + 1),
                    'file_path_or_url' => $clean,
                    'uploaded_by' => $user->id,
                ]);
            }
        }

        $now = now();
        $job->update([
            'status' => 'delivered',
            'assigned_to' => $job->assigned_to ?: $user->id,
            'staff_note' => $validated['staff_note'] ?: 'ดำเนินการจัดทำและส่งมอบผลงานเรียบร้อยแล้ว กรุณาตรวจสอบและกดรับมอบงาน',
            'first_delivered_at' => $job->first_delivered_at ?: $now,
            'last_delivered_at' => $now,
        ]);

        MediaJobLog::create([
            'job_id' => $job->id,
            'actor_id' => $user->id,
            'action' => 'delivered',
            'from_status' => $prevStatus,
            'to_status' => 'delivered',
            'note' => $validated['staff_note'] ?: 'ส่งมอบผลงานให้ผู้ขอตรวจสอบ',
        ]);

        $this->dispatchLineEvent($job->id, 'job_delivered', $validated['staff_note'] ?? null);

        return back()->with('success', 'ส่งมอบงานเรียบร้อยแล้ว ระบบได้ส่งแจ้งเตือน LINE OA ให้ผู้ขอกดรับมอบงานแล้ว');
    }

    /**
     * ผู้ขอรับบริการ: แจ้งขอแก้ไขชิ้นงาน (Revision)
     */
    public function requestRevision(Request $request, $id)
    {
        $user = $request->user();
        $job = MediaJobRequest::findOrFail($id);

        if ($user->id !== $job->requester_id && !$user->isMediaStaff()) {
            abort(403, 'เฉพาะผู้ขอรับบริการเจ้าของใบงานเท่านั้นที่สามารถแจ้งแก้ไขได้');
        }

        $validated = $request->validate([
            'revision_note' => 'required|string|max:2000',
            'files.*' => 'nullable|file|max:25600',
        ], [
            'revision_note.required' => 'กรุณาระบุรายละเอียดจุดที่ต้องการให้แก้ไข',
        ]);

        $prevStatus = $job->status;
        $nextRound = ($job->revision_count ?? 0) + 1;

        if ($request->hasFile('files')) {
            foreach ($request->file('files') as $file) {
                if (!$file) {
                    continue;
                }
                $path = $file->store("media-jobs/{$job->id}/revision", 'public');
                MediaJobAttachment::create([
                    'job_id' => $job->id,
                    'attachment_type' => 'request_file',
                    'revision_round' => $nextRound,
                    'file_name' => "[แก้ไขรอบ {$nextRound}] " . $file->getClientOriginalName(),
                    'file_path_or_url' => '/storage/' . $path,
                    'file_size' => $file->getSize(),
                    'mime_type' => $file->getClientMimeType(),
                    'uploaded_by' => $user->id,
                ]);
            }
        }

        $job->update([
            'status' => 'revision',
            'revision_count' => $nextRound,
        ]);

        MediaJobLog::create([
            'job_id' => $job->id,
            'actor_id' => $user->id,
            'action' => 'revision_requested',
            'from_status' => $prevStatus,
            'to_status' => 'revision',
            'note' => "ขอแก้ไขรอบที่ {$nextRound}: {$validated['revision_note']}",
        ]);

        $this->dispatchLineEvent($job->id, 'job_revision', $validated['revision_note']);

        return back()->with('success', "ส่งคำขอแก้ไขงาน (รอบที่ {$nextRound}) และแจ้งเจ้าหน้าที่โสตศิลป์ผ่าน LINE OA แล้ว");
    }

    /**
     * ผู้ขอรับบริการ: ยืนยันรับมอบงาน + ประเมินความพึงพอใจ 5 ดาว
     */
    public function completeAndEvaluate(Request $request, $id)
    {
        $user = $request->user();
        $job = MediaJobRequest::findOrFail($id);

        if ($user->id !== $job->requester_id && !$user->isMediaStaff()) {
            abort(403, 'เฉพาะผู้ขอรับบริการเจ้าของใบงานเท่านั้นที่สามารถยืนยันรับมอบงานได้');
        }

        $validated = $request->validate([
            'rating_speed' => 'required|integer|min:1|max:5',
            'rating_quality' => 'required|integer|min:1|max:5',
            'rating_service' => 'required|integer|min:1|max:5',
            'comment' => 'nullable|string|max:1500',
        ], [
            'rating_speed.required' => 'กรุณาให้คะแนนความรวดเร็ว',
            'rating_quality.required' => 'กรุณาให้คะแนนคุณภาพผลงาน',
            'rating_service.required' => 'กรุณาให้คะแนนการให้บริการ',
        ]);

        $overall = round(($validated['rating_speed'] + $validated['rating_quality'] + $validated['rating_service']) / 3, 2);

        MediaJobEvaluation::updateOrCreate(
            ['job_id' => $job->id],
            [
                'evaluator_id' => $user->id,
                'rating_speed' => $validated['rating_speed'],
                'rating_quality' => $validated['rating_quality'],
                'rating_service' => $validated['rating_service'],
                'overall_rating' => $overall,
                'comment' => $validated['comment'] ?? null,
            ]
        );

        $prevStatus = $job->status;
        $job->update([
            'status' => 'completed',
            'completed_at' => now(),
        ]);

        MediaJobLog::create([
            'job_id' => $job->id,
            'actor_id' => $user->id,
            'action' => 'completed',
            'from_status' => $prevStatus,
            'to_status' => 'completed',
            'note' => "ยืนยันรับมอบงานและประเมินความพึงพอใจ ({$overall}/5.00 ดาว)" . (!empty($validated['comment']) ? " — {$validated['comment']}" : ''),
        ]);

        $this->dispatchLineEvent($job->id, 'job_completed');

        return back()->with('success', 'ยืนยันการรับมอบงานและบันทึกผลการประเมินความพึงพอใจเรียบร้อยแล้ว ขอบคุณครับ!');
    }

    /**
     * เจ้าหน้าที่โสตศิลป์: ส่ง LINE เตือนผู้ขอให้กดรับมอบงานที่ส่งมอบค้างไว้
     */
    public function nudgeRequester(Request $request, $id)
    {
        $user = $request->user();
        if (!$user->isMediaStaff()) {
            abort(403);
        }

        $job = MediaJobRequest::with('requester')->findOrFail($id);
        if (!$job->requester || !$job->requester->line_user_id) {
            return back()->with('error', 'ผู้ขอรับบริการรายนี้ยังไม่ได้เชื่อมต่อบัญชี LINE OA');
        }

        $this->dispatchLineEvent($job->id, 'job_nudge_acceptance', $request->input('note'));

        MediaJobLog::create([
            'job_id' => $job->id,
            'actor_id' => $user->id,
            'action' => 'nudged_requester',
            'from_status' => $job->status,
            'to_status' => $job->status,
            'note' => 'ส่งแจ้งเตือน LINE OA ติดตามให้ผู้ขอกดตรวจรับมอบงาน',
        ]);

        return back()->with('success', "ส่งแจ้งเตือน LINE OA ไปยัง {$job->requester->name} เรียบร้อยแล้ว");
    }

    /**
     * หน้าจัดการคิวงานโสตศิลป์ (Drag & Drop Queue, Kanban, งานค้างรายผู้ขอ และปฏิทินงานภาคสนาม)
     */
    public function queue(Request $request)
    {
        $user = $request->user();
        $isStaff = $user->isMediaStaff();

        $activeJobs = MediaJobRequest::with(['requester:id,name,line_user_id', 'department:id,dp_name', 'category', 'assignee:id,name'])
            ->whereIn('status', ['pending', 'queued', 'in_progress', 'revision', 'delivered'])
            ->orderBy('queue_order')
            ->orderBy('due_date')
            ->orderBy('id')
            ->get();

        $queueMap = $this->buildActiveQueueRankMap();
        $activeJobs = $activeJobs->map(fn ($j) => $this->appendQueueRank($j, $queueMap));

        // สรุปงานค้างแยกตามผู้ขอรับบริการ (ดูงานค้างของคนขอทั้งระบบ)
        $requesterBacklogs = $activeJobs
            ->groupBy('requester_id')
            ->map(function ($items) {
                $first = $items->first();
                return [
                    'requester_id' => $first->requester_id,
                    'requester_name' => $first->requester?->name ?? '-',
                    'line_linked' => !empty($first->requester?->line_user_id),
                    'department_name' => $first->department?->dp_name ?? '-',
                    'total_pending' => $items->count(),
                    'waiting_intake' => $items->where('status', 'pending')->count(),
                    'in_production' => $items->whereIn('status', ['queued', 'in_progress', 'revision'])->count(),
                    'unaccepted_delivered' => $items->where('status', 'delivered')->count(),
                    'jobs' => $items->values(),
                ];
            })
            ->sortByDesc('total_pending')
            ->values();

        // ปฏิทินงานภาคสนาม (ถ่ายภาพ / วิดีโอ / เครื่องเสียง ย้อนหลัง 2 เดือน - ล่วงหน้า 4 เดือน)
        $calendarJobs = MediaJobRequest::with(['category', 'department:id,dp_name', 'assignee:id,name'])
            ->where('status', '!=', 'cancelled')
            ->where(function ($q) {
                $q->whereNotNull('event_start_at')
                  ->orWhereHas('category', fn ($cq) => $cq->where('work_mode', 'event'));
            })
            ->whereDate('due_date', '>=', Carbon::today()->subMonths(2))
            ->get()
            ->map(function ($j) {
                $start = $j->event_start_at ? $j->event_start_at->toIso8601String() : $j->due_date->format('Y-m-d');
                $end = $j->event_end_at ? $j->event_end_at->toIso8601String() : null;
                $color = match ($j->effective_urgency) {
                    'critical' => '#dc2626',
                    'urgent' => '#ea580c',
                    default => ($j->status === 'completed' ? '#16a34a' : '#0284c7'),
                };
                return [
                    'id' => (string) $j->id,
                    'title' => "[{$j->job_number}] {$j->title}" . ($j->location ? " @{$j->location}" : ''),
                    'start' => $start,
                    'end' => $end,
                    'backgroundColor' => $color,
                    'borderColor' => $color,
                    'url' => "/media-jobs/{$j->id}",
                ];
            });

        return Inertia::render('media-jobs/queue', [
            'isStaff' => $isStaff,
            'activeJobs' => $activeJobs,
            'requesterBacklogs' => $requesterBacklogs,
            'calendarEvents' => $calendarJobs,
            'categories' => MediaCategory::where('is_active', true)->orderBy('sort_order')->get(),
            'staffList' => $this->getMediaStaffUsers(),
        ]);
    }

    /**
     * เจ้าหน้าที่โสตศิลป์: จัดลำดับคิวใหม่ด้วย Drag & Drop
     */
    public function reorderQueue(Request $request)
    {
        $user = $request->user();
        if (!$user->isMediaStaff()) {
            return response()->json(['success' => false, 'message' => 'Unauthorized'], 403);
        }

        $validated = $request->validate([
            'ordered_ids' => 'required|array',
            'ordered_ids.*' => 'integer|exists:media_job_requests,id',
        ]);

        foreach ($validated['ordered_ids'] as $index => $jobId) {
            MediaJobRequest::where('id', $jobId)->update([
                'queue_order' => ($index + 1) * 10,
            ]);
        }

        return response()->json(['success' => true]);
    }

    /**
     * หน้าแดชบอร์ดสรุปผลงานโสตศิลป์ทั้งระบบ (ตามปีงบประมาณ พ.ศ.)
     */
    public function dashboard(Request $request)
    {
        $today = Carbon::today();
        $defaultFiscalYear = $today->year + ($today->month >= 10 ? 1 : 0) + 543;
        $fiscalYear = (int) $request->input('fiscal_year', $defaultFiscalYear);

        $ceEndYear = $fiscalYear - 543;
        $ceStartYear = $ceEndYear - 1;
        $fyStart = Carbon::create($ceStartYear, 10, 1)->startOfDay();
        $fyEnd = Carbon::create($ceEndYear, 9, 30)->endOfDay();

        $jobs = MediaJobRequest::with(['requester:id,name', 'department:id,dp_name', 'category', 'assignee:id,name', 'evaluation'])
            ->whereBetween('created_at', [$fyStart, $fyEnd])
            ->orderByDesc('created_at')
            ->get();

        $total = $jobs->count();
        $completed = $jobs->where('status', 'completed')->count();
        $deliveredWaiting = $jobs->where('status', 'delivered')->count();
        $activeBacklog = $jobs->whereIn('status', ['pending', 'queued', 'in_progress', 'revision'])->count();
        $cancelled = $jobs->where('status', 'cancelled')->count();

        // อัตราส่งมอบงานทันกำหนด (On-time Delivery SLA)
        $deliveredOrDone = $jobs->filter(fn ($j) => $j->first_delivered_at && $j->due_date);
        $onTimeCount = $deliveredOrDone->filter(function ($j) {
            return $j->first_delivered_at->format('Y-m-d') <= $j->due_date->format('Y-m-d');
        })->count();
        $onTimeRate = $deliveredOrDone->count() > 0
            ? round(($onTimeCount * 100) / $deliveredOrDone->count(), 1)
            : 0.0;

        // คะแนนความพึงพอใจเฉลี่ย
        $evaluatedJobs = $jobs->filter(fn ($j) => $j->evaluation !== null);
        $avgOverall = $evaluatedJobs->count() > 0 ? round($evaluatedJobs->avg(fn ($j) => $j->evaluation->overall_rating), 2) : 0.0;
        $avgSpeed = $evaluatedJobs->count() > 0 ? round($evaluatedJobs->avg(fn ($j) => $j->evaluation->rating_speed), 2) : 0.0;
        $avgQuality = $evaluatedJobs->count() > 0 ? round($evaluatedJobs->avg(fn ($j) => $j->evaluation->rating_quality), 2) : 0.0;
        $avgService = $evaluatedJobs->count() > 0 ? round($evaluatedJobs->avg(fn ($j) => $j->evaluation->rating_service), 2) : 0.0;

        // กราฟรายเดือนตามปีงบประมาณ (ต.ค. - ก.ย.)
        $fiscalMonths = [
            ['m' => 10, 'y' => $ceStartYear, 'label' => 'ต.ค.'],
            ['m' => 11, 'y' => $ceStartYear, 'label' => 'พ.ย.'],
            ['m' => 12, 'y' => $ceStartYear, 'label' => 'ธ.ค.'],
            ['m' => 1, 'y' => $ceEndYear, 'label' => 'ม.ค.'],
            ['m' => 2, 'y' => $ceEndYear, 'label' => 'ก.พ.'],
            ['m' => 3, 'y' => $ceEndYear, 'label' => 'มี.ค.'],
            ['m' => 4, 'y' => $ceEndYear, 'label' => 'เม.ย.'],
            ['m' => 5, 'y' => $ceEndYear, 'label' => 'พ.ค.'],
            ['m' => 6, 'y' => $ceEndYear, 'label' => 'มิ.ย.'],
            ['m' => 7, 'y' => $ceEndYear, 'label' => 'ก.ค.'],
            ['m' => 8, 'y' => $ceEndYear, 'label' => 'ส.ค.'],
            ['m' => 9, 'y' => $ceEndYear, 'label' => 'ก.ย.'],
        ];

        $monthlySeries = array_map(function ($fm) use ($jobs) {
            $ym = sprintf('%04d-%02d', $fm['y'], $fm['m']);
            $inMonth = $jobs->filter(fn ($j) => $j->created_at && $j->created_at->format('Y-m') === $ym);
            return [
                'label' => $fm['label'],
                'total' => $inMonth->count(),
                'completed' => $inMonth->where('status', 'completed')->count(),
            ];
        }, $fiscalMonths);

        // สัดส่วนแยกตามหมวดหมู่งาน
        $categories = MediaCategory::orderBy('sort_order')->get();
        $byCategory = $categories->map(function ($cat) use ($jobs) {
            $cJobs = $jobs->where('category_id', $cat->id);
            return [
                'id' => $cat->id,
                'name' => $cat->name,
                'color' => $cat->color,
                'total' => $cJobs->count(),
                'completed' => $cJobs->where('status', 'completed')->count(),
                'pending' => $cJobs->whereIn('status', ['pending', 'queued', 'in_progress', 'revision', 'delivered'])->count(),
            ];
        })->values();

        // สัดส่วนแยกตามความเร่งด่วน
        $byUrgency = [
            'normal' => $jobs->filter(fn ($j) => $j->effective_urgency === 'normal')->count(),
            'urgent' => $jobs->filter(fn ($j) => $j->effective_urgency === 'urgent')->count(),
            'critical' => $jobs->filter(fn ($j) => $j->effective_urgency === 'critical')->count(),
        ];

        // สรุปตามหน่วยงานที่ขอใช้บริการ & งานค้าง
        $byDepartment = $jobs
            ->groupBy(fn ($j) => $j->department?->dp_name ?: 'ไม่ระบุหน่วยงาน')
            ->map(function ($dJobs, $deptName) {
                $evals = $dJobs->filter(fn ($j) => $j->evaluation !== null);
                return [
                    'department_name' => $deptName,
                    'total' => $dJobs->count(),
                    'completed' => $dJobs->where('status', 'completed')->count(),
                    'in_queue' => $dJobs->whereIn('status', ['pending', 'queued', 'in_progress', 'revision'])->count(),
                    'unaccepted' => $dJobs->where('status', 'delivered')->count(),
                    'avg_rating' => $evals->count() > 0 ? round($evals->avg(fn ($j) => $j->evaluation->overall_rating), 2) : null,
                ];
            })
            ->sortByDesc('total')
            ->values();

        // สรุปภาระงานและผลงานรายเจ้าหน้าที่โสตศิลป์
        $byStaff = $jobs
            ->whereNotNull('assigned_to')
            ->groupBy('assigned_to')
            ->map(function ($sJobs) {
                $assignee = $sJobs->first()->assignee;
                $deliveredSet = $sJobs->filter(fn ($j) => $j->first_delivered_at && $j->due_date);
                $onTime = $deliveredSet->filter(fn ($j) => $j->first_delivered_at->format('Y-m-d') <= $j->due_date->format('Y-m-d'))->count();
                $evals = $sJobs->filter(fn ($j) => $j->evaluation !== null);

                return [
                    'staff_id' => $assignee?->id,
                    'staff_name' => $assignee?->name ?: 'ไม่ระบุ',
                    'total_assigned' => $sJobs->count(),
                    'completed' => $sJobs->where('status', 'completed')->count(),
                    'active_in_hand' => $sJobs->whereIn('status', ['queued', 'in_progress', 'revision'])->count(),
                    'waiting_acceptance' => $sJobs->where('status', 'delivered')->count(),
                    'on_time_rate' => $deliveredSet->count() > 0 ? round(($onTime * 100) / $deliveredSet->count(), 1) : 0.0,
                    'avg_revisions' => round($sJobs->avg('revision_count') ?? 0, 2),
                    'avg_rating' => $evals->count() > 0 ? round($evals->avg(fn ($j) => $j->evaluation->overall_rating), 2) : null,
                ];
            })
            ->sortByDesc('total_assigned')
            ->values();

        return Inertia::render('media-jobs/dashboard', [
            'fiscalYear' => $fiscalYear,
            'isStaff' => $request->user()->isMediaStaff(),
            'summary' => [
                'total' => $total,
                'completed' => $completed,
                'delivered_waiting' => $deliveredWaiting,
                'active_backlog' => $activeBacklog,
                'cancelled' => $cancelled,
                'on_time_rate' => $onTimeRate,
                'evaluated_count' => $evaluatedJobs->count(),
                'avg_overall' => $avgOverall,
                'avg_speed' => $avgSpeed,
                'avg_quality' => $avgQuality,
                'avg_service' => $avgService,
            ],
            'monthlySeries' => $monthlySeries,
            'byCategory' => $byCategory,
            'byUrgency' => $byUrgency,
            'byDepartment' => $byDepartment,
            'byStaff' => $byStaff,
            'exportRows' => $jobs,
        ]);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // LINE OA Account Linking & Settings Management
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * สร้างลิงก์ QR Code สำหรับให้ผู้ใช้สแกนด้วยมือถือเพื่อผูกบัญชี LINE OA ทันทีโดยไม่ต้องพิมพ์รหัสเอง
     */
    public function generateLineLinkCode(Request $request)
    {
        $user = $request->user();
        $code = (string) random_int(100000, 999999);
        $expiresAt = now()->addMinutes(15);

        $user->update([
            'line_link_code' => $code,
            'line_link_expires_at' => $expiresAt,
        ]);

        $basicId = trim((string) MediaSetting::getValue('line_oa_bot_basic_id', ''));
        if ($basicId !== '' && !str_starts_with($basicId, '@')) {
            $basicId = '@' . $basicId;
        }

        $addFriendUrl = trim((string) MediaSetting::getValue('line_oa_add_friend_url', ''));
        if ($addFriendUrl === '' && $basicId !== '') {
            $addFriendUrl = "https://line.me/R/ti/p/{$basicId}";
        }

        // หากมี LINE Basic ID (@xxx) สร้าง Magic QR URL ที่สแกนแล้วเปิดแชท LINE OA พร้อมข้อความลงทะเบียนอัตโนมัติ
        $magicScanUrl = '';
        if ($basicId !== '') {
            $msg = rawurlencode("ลงทะเบียนผูกบัญชี #REG-{$code}");
            $magicScanUrl = "https://line.me/R/oaMessage/{$basicId}/?{$msg}";
        }

        return response()->json([
            'success' => true,
            'code' => $code,
            'expires_at' => $expiresAt->toIso8601String(),
            'magic_scan_url' => $magicScanUrl,
            'add_friend_url' => $addFriendUrl,
            'bot_basic_id' => $basicId,
        ]);
    }

    /**
     * ตรวจสอบสถานะการผูก LINE OA แบบ Real-time จากหน้าเว็บ
     */
    public function checkLineLinkStatus(Request $request)
    {
        $user = $request->user()->fresh();
        return response()->json([
            'linked' => !empty($user->line_user_id),
            'line_display_name' => $user->line_display_name,
            'line_linked_at' => $user->line_linked_at?->toIso8601String(),
        ]);
    }

    /**
     * ยกเลิกการผูกบัญชี LINE OA ของผู้ใช้งานเอง
     */
    public function unlinkLineAccount(Request $request)
    {
        $request->user()->update([
            'line_user_id' => null,
            'line_display_name' => null,
            'line_linked_at' => null,
            'line_link_code' => null,
            'line_link_expires_at' => null,
        ]);

        return back()->with('success', 'ยกเลิกการเชื่อมต่อบัญชี LINE OA เรียบร้อยแล้ว');
    }

    /**
     * หน้าตั้งค่า LINE OA และกติการับงานโสตศิลป์ (เฉพาะเจ้าหน้าที่โสตศิลป์ / Admin)
     */
    public function lineSettings(Request $request)
    {
        if (!$request->user()->isMediaStaff()) {
            abort(403, 'เฉพาะเจ้าหน้าที่โสตศิลป์หรือผู้ดูแลระบบเท่านั้น');
        }

        $departments = Department::active()->orderBy('dp_name')->get(['id', 'dp_name']);
        $recentLogs = MediaLineNotification::with(['job:id,job_number,title', 'recipient:id,name'])
            ->orderByDesc('id')
            ->limit(50)
            ->get();

        $linkedUsersCount = User::whereNotNull('line_user_id')->where('line_user_id', '!=', '')->count();

        $linkedUsers = User::with('department:id,dp_name')
            ->where('is_active', 1)
            ->whereNotNull('line_user_id')
            ->where('line_user_id', '!=', '')
            ->orderBy('name')
            ->get(['id', 'name', 'role', 'department_id', 'line_display_name']);

        $defaultCallbackUrl = rtrim($request->getSchemeAndHttpHost(), '/') . '/auth/line/callback';

        return Inertia::render('media-jobs/line-settings', [
            'settings' => [
                'line_oa_enabled' => MediaSetting::getValue('line_oa_enabled', '1') === '1',
                'line_login_channel_id' => MediaSetting::getValue('line_login_channel_id', config('services.line.client_id', '')),
                'line_login_channel_secret' => MediaSetting::getValue('line_login_channel_secret', config('services.line.client_secret', '')),
                'line_login_callback_url' => MediaSetting::getValue('line_login_callback_url', ''),
                'line_oa_channel_access_token' => MediaSetting::getValue('line_oa_channel_access_token', ''),
                'line_oa_notify_linked_staff' => MediaSetting::getValue('line_oa_notify_linked_staff', '1') === '1',
                'line_oa_include_admins' => MediaSetting::getValue('line_oa_include_admins', '1') === '1',
                'line_oa_staff_user_ids' => MediaSetting::getStaffNotifyUserIds(),
                'line_oa_staff_group_id' => MediaSetting::getValue('line_oa_staff_group_id', ''),
                'line_oa_add_friend_url' => MediaSetting::getValue('line_oa_add_friend_url', ''),
                'line_oa_bot_basic_id' => MediaSetting::getValue('line_oa_bot_basic_id', ''),
                'staff_department_ids' => MediaSetting::getStaffDepartmentIds(),
                'block_new_if_unaccepted_count' => (int) MediaSetting::getValue('block_new_if_unaccepted_count', '0'),
            ],
            'callbackUrl' => $defaultCallbackUrl,
            'posterRegisterUrl' => rtrim($request->getSchemeAndHttpHost(), '/') . '/auth/line/redirect?intent=register',
            'departments' => $departments,
            'linkedUsers' => $linkedUsers,
            'recentLogs' => $recentLogs,
            'linkedUsersCount' => $linkedUsersCount,
            'lineStatus' => $this->getUserLineStatus($request->user()),
        ]);
    }

    /**
     * บันทึกการตั้งค่า LINE Login + LINE OA Push API (ไม่ใช้ Webhook) และกติการะบบโสตศิลป์
     */
    public function saveLineSettings(Request $request)
    {
        if (!$request->user()->isMediaStaff()) {
            abort(403);
        }

        $validated = $request->validate([
            'line_oa_enabled' => 'required|boolean',
            'line_login_channel_id' => 'nullable|string|max:100',
            'line_login_channel_secret' => 'nullable|string|max:255',
            'line_login_callback_url' => 'nullable|url|max:500',
            'line_oa_channel_access_token' => 'nullable|string|max:1000',
            'line_oa_notify_linked_staff' => 'nullable|boolean',
            'line_oa_include_admins' => 'nullable|boolean',
            'line_oa_staff_user_ids' => 'nullable|array',
            'line_oa_staff_user_ids.*' => 'integer|exists:users,id',
            'line_oa_staff_group_id' => 'nullable|string|max:150',
            'line_oa_add_friend_url' => 'nullable|string|max:500',
            'line_oa_bot_basic_id' => 'nullable|string|max:100',
            'staff_department_ids' => 'required|array|min:1',
            'staff_department_ids.*' => 'integer|exists:departments,id',
            'block_new_if_unaccepted_count' => 'required|integer|min:0|max:50',
        ]);

        MediaSetting::setValues([
            'line_oa_enabled' => $validated['line_oa_enabled'] ? '1' : '0',
            'line_login_channel_id' => trim((string) ($validated['line_login_channel_id'] ?? '')),
            'line_login_channel_secret' => trim((string) ($validated['line_login_channel_secret'] ?? '')),
            'line_login_callback_url' => trim((string) ($validated['line_login_callback_url'] ?? '')),
            'line_oa_channel_access_token' => trim((string) ($validated['line_oa_channel_access_token'] ?? '')),
            'line_oa_notify_linked_staff' => ($validated['line_oa_notify_linked_staff'] ?? true) ? '1' : '0',
            'line_oa_include_admins' => ($validated['line_oa_include_admins'] ?? true) ? '1' : '0',
            'line_oa_staff_user_ids' => array_values(array_map('intval', $validated['line_oa_staff_user_ids'] ?? [])),
            'line_oa_staff_group_id' => trim((string) ($validated['line_oa_staff_group_id'] ?? '')),
            'line_oa_add_friend_url' => trim((string) ($validated['line_oa_add_friend_url'] ?? '')),
            'line_oa_bot_basic_id' => trim((string) ($validated['line_oa_bot_basic_id'] ?? '')),
            'staff_department_ids' => array_values(array_map('intval', $validated['staff_department_ids'])),
            'block_new_if_unaccepted_count' => (string) $validated['block_new_if_unaccepted_count'],
        ]);

        return back()->with('success', 'บันทึกการตั้งค่าระบบสมาชิก LINE Login และ LINE OA เรียบร้อยแล้ว');
    }

    /**
     * ทดสอบส่งข้อความแจ้งเตือนผ่าน LINE OA
     */
    public function testLinePush(Request $request, LineOaMessagingService $lineService)
    {
        $user = $request->user();
        if (!$user->isMediaStaff()) {
            abort(403);
        }

        $target = $request->input('target', 'self'); // self | staff | group
        if ($target === 'staff') {
            $count = $lineService->pushToLinkedMediaStaff(
                [
                    [
                        'type' => 'text',
                        'text' => "🔔 ทดสอบการแจ้งเตือนทีมโสตศิลป์ (ไม่ใช้ Webhook)\nส่งโดย: {$user->name}\nเวลา: " . now()->format('d/m/Y H:i:s'),
                    ],
                ],
                null,
                'test_push_staff',
                'ทดสอบแจ้งเตือนเจ้าหน้าที่โสตศิลป์ที่ผูกบัญชี LINE'
            );

            if ($count > 0) {
                return back()->with('success', "ส่งข้อความทดสอบถึงเจ้าหน้าที่โสตศิลป์ที่ผูก LINE สำเร็จ ({$count} คน)!");
            }
            return back()->with('error', 'ไม่พบเจ้าหน้าที่โสตศิลป์ที่ผูกบัญชี LINE หรือส่งไม่สำเร็จ กรุณาตรวจสอบ Channel Access Token');
        }

        $toId = $target === 'group' ? $lineService->getStaffGroupId() : (string) ($user->line_user_id ?? '');

        if (trim($toId) === '') {
            return back()->with('error', $target === 'group'
                ? 'ยังไม่ได้ระบุ Group ID ของกลุ่มทีมโสตศิลป์'
                : 'บัญชีของคุณยังไม่ได้เชื่อมต่อกับ LINE OA');
        }

        $ok = $lineService->pushMessages(
            $toId,
            [
                [
                    'type' => 'text',
                    'text' => "🔔 ทดสอบการแจ้งเตือนระบบรับงานโสตศิลป์ (HOS-info V2)\nส่งโดย: {$user->name}\nเวลา: " . now()->format('d/m/Y H:i:s'),
                ],
            ],
            null,
            $target === 'self' ? $user->id : null,
            $target === 'group' ? 'group' : 'user',
            'test_push',
            'ทดสอบส่งข้อความจากหน้าตั้งค่า LINE OA'
        );

        if ($ok) {
            return back()->with('success', 'ส่งข้อความทดสอบผ่าน LINE OA สำเร็จแล้ว!');
        }

        return back()->with('error', 'ส่งข้อความไม่สำเร็จ กรุณาตรวจสอบ Channel Access Token และประวัติข้อผิดพลาดด้านล่าง');
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Private Helpers
    // ─────────────────────────────────────────────────────────────────────────

    private function generateJobNumber(): string
    {
        $today = Carbon::today();
        $fiscalYearBE = $today->year + ($today->month >= 10 ? 1 : 0) + 543;
        $prefix = "AV-{$fiscalYearBE}-";

        $lastJob = MediaJobRequest::where('job_number', 'like', "{$prefix}%")
            ->orderByDesc('id')
            ->first();

        $nextSeq = 1;
        if ($lastJob && preg_match('/-(\d+)$/', $lastJob->job_number, $m)) {
            $nextSeq = ((int) $m[1]) + 1;
        }

        return $prefix . str_pad((string) $nextSeq, 4, '0', STR_PAD_LEFT);
    }

    private function buildActiveQueueRankMap(): array
    {
        $orderedIds = MediaJobRequest::whereIn('status', ['queued', 'in_progress', 'revision'])
            ->orderBy('queue_order')
            ->orderBy('due_date')
            ->orderBy('id')
            ->pluck('id')
            ->all();

        $map = [];
        foreach ($orderedIds as $idx => $jid) {
            $map[$jid] = $idx + 1;
        }
        return $map;
    }

    private function appendQueueRank(MediaJobRequest $job, array $queueMap): MediaJobRequest
    {
        $job->setAttribute('queue_rank', $queueMap[$job->id] ?? null);
        return $job;
    }

    private function getMediaStaffUsers()
    {
        $deptIds = MediaSetting::getStaffDepartmentIds();
        return User::where('is_active', 1)
            ->where(function ($q) use ($deptIds) {
                $q->where('role', 'admin')
                  ->orWhereIn('department_id', $deptIds);
            })
            ->orderBy('name')
            ->get(['id', 'name', 'department_id', 'role', 'line_user_id', 'signature_image']);
    }

    private function getUserLineStatus(User $user): array
    {
        return [
            'linked' => !empty($user->line_user_id),
            'display_name' => $user->line_display_name,
            'linked_at' => $user->line_linked_at?->toIso8601String(),
            'oa_configured' => app(LineOaMessagingService::class)->isConfigured(),
            'add_friend_url' => MediaSetting::getValue('line_oa_add_friend_url', ''),
            'bot_basic_id' => MediaSetting::getValue('line_oa_bot_basic_id', ''),
        ];
    }

    private function dispatchLineEvent(int $jobId, string $eventType, ?string $note = null): void
    {
        try {
            // ใช้ dispatchAfterResponse เพื่อให้ทำงานหลังส่ง HTTP Response ทันทีในโปรเซส PHP-FPM เดียวกัน
            // โดยไม่ต้องพึ่งการรัน php artisan queue:work (Supervisor) บนเซิร์ฟเวอร์ Production
            SendMediaJobLineNotificationJob::dispatchAfterResponse($jobId, $eventType, $note);
        } catch (\Throwable $e) {
            try {
                app(LineOaMessagingService::class)->notifyJobEvent($jobId, $eventType, $note);
            } catch (\Throwable $inner) {
                // ignore so primary user flow never crashes
            }
        }
    }
}
