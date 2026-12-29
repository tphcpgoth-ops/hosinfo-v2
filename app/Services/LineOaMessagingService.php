<?php

namespace App\Services;

use App\Models\MediaJobRequest;
use App\Models\MediaLineNotification;
use App\Models\MediaSetting;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class LineOaMessagingService
{
    public function isEnabled(): bool
    {
        return MediaSetting::getValue('line_oa_enabled', '1') === '1';
    }

    public function getAccessToken(): string
    {
        return trim((string) MediaSetting::getValue('line_oa_channel_access_token', env('LINE_OA_CHANNEL_ACCESS_TOKEN', '')));
    }

    public function getLoginChannelId(): string
    {
        return trim((string) MediaSetting::getValue('line_login_channel_id', config('services.line.client_id', '')));
    }

    public function getLoginChannelSecret(): string
    {
        return trim((string) MediaSetting::getValue('line_login_channel_secret', config('services.line.client_secret', '')));
    }

    public function isLoginConfigured(): bool
    {
        return $this->getLoginChannelId() !== '' && $this->getLoginChannelSecret() !== '';
    }

    public function shouldNotifyLinkedStaff(): bool
    {
        return MediaSetting::getValue('line_oa_notify_linked_staff', '1') === '1';
    }

    public function shouldIncludeAdminsInStaffNotify(): bool
    {
        return MediaSetting::getValue('line_oa_include_admins', '1') === '1';
    }

    public function getStaffGroupId(): string
    {
        return trim((string) MediaSetting::getValue('line_oa_staff_group_id', env('LINE_OA_STAFF_GROUP_ID', '')));
    }

    public function getBotBasicId(): string
    {
        $basicId = trim((string) MediaSetting::getValue('line_oa_bot_basic_id', env('LINE_OA_BOT_BASIC_ID', '')));
        if ($basicId !== '' && !str_starts_with($basicId, '@')) {
            $basicId = '@' . $basicId;
        }
        return $basicId;
    }

    public function getAddFriendUrl(): string
    {
        $url = trim((string) MediaSetting::getValue('line_oa_add_friend_url', env('LINE_OA_ADD_FRIEND_URL', '')));
        if ($url === '') {
            $basicId = $this->getBotBasicId();
            if ($basicId !== '') {
                $url = "https://line.me/R/ti/p/{$basicId}";
            }
        }
        return $url;
    }

    public function isConfigured(): bool
    {
        return $this->isEnabled() && $this->getAccessToken() !== '';
    }

    /**
     * สร้าง URL สำหรับผูกบัญชีผ่าน LINE Login v2.1 OAuth 2.0 (ไม่ต้องใช้ Webhook)
     * พารามิเตอร์ bot_prompt=aggressive จะชวนผู้ใช้กดเพิ่มเพื่อน LINE Official Account ที่ผูกใน Provider เดียวกันโดยอัตโนมัติ
     */
    public function buildLineLoginAuthorizeUrl(string $callbackUrl, string $state, string $botPrompt = 'aggressive'): string
    {
        $params = [
            'response_type' => 'code',
            'client_id' => $this->getLoginChannelId(),
            'redirect_uri' => $callbackUrl,
            'state' => $state,
            'scope' => 'profile openid',
            'bot_prompt' => $botPrompt,
        ];

        return 'https://access.line.me/oauth2/v2.1/authorize?' . http_build_query($params);
    }

    /**
     * แลก Authorization Code จาก LINE Login เป็น Access Token และดึงข้อมูลโปรไฟล์ LINE (userId, displayName, pictureUrl, friendFlag)
     * โดยเป็นการเรียก Outbound HTTPS ขาออกล้วน 100% ไม่ต้องเปิดรับ Webhook ใดๆ
     */
    public function exchangeCodeForProfile(string $code, string $callbackUrl): array
    {
        $clientId = $this->getLoginChannelId();
        $clientSecret = $this->getLoginChannelSecret();

        if ($clientId === '' || $clientSecret === '') {
            throw new \RuntimeException('ยังไม่ได้ตั้งค่า LINE Login Channel ID หรือ Channel Secret ในระบบ');
        }

        $tokenRes = Http::asForm()
            ->timeout(12)
            ->post('https://api.line.me/oauth2/v2.1/token', [
                'grant_type' => 'authorization_code',
                'code' => $code,
                'redirect_uri' => $callbackUrl,
                'client_id' => $clientId,
                'client_secret' => $clientSecret,
            ]);

        if (!$tokenRes->successful()) {
            $errDesc = $tokenRes->json('error_description') ?: $tokenRes->body();
            throw new \RuntimeException("แลกโทเคน LINE Login ไม่สำเร็จ: {$errDesc}");
        }

        $accessToken = (string) $tokenRes->json('access_token', '');
        if ($accessToken === '') {
            throw new \RuntimeException('ไม่พบ Access Token จากระบบ LINE Login');
        }

        $profileRes = Http::withToken($accessToken)
            ->timeout(10)
            ->get('https://api.line.me/v2/profile');

        if (!$profileRes->successful()) {
            throw new \RuntimeException('ไม่สามารถดึงข้อมูลโปรไฟล์จาก LINE ได้');
        }

        $profile = $profileRes->json();
        $lineUserId = trim((string) ($profile['userId'] ?? ''));
        if ($lineUserId === '') {
            throw new \RuntimeException('ไม่พบรหัสผู้ใช้ (LINE userId) จากโปรไฟล์ LINE');
        }

        // ตรวจสอบสถานะการเป็นเพื่อนกับ Linked LINE Official Account (ถ้าผูก Linked OA ไว้ใน LINE Login Channel)
        $friendFlag = null;
        try {
            $friendRes = Http::withToken($accessToken)
                ->timeout(6)
                ->get('https://api.line.me/friendship/v1/status');
            if ($friendRes->successful() && array_key_exists('friendFlag', $friendRes->json() ?? [])) {
                $friendFlag = (bool) $friendRes->json('friendFlag');
            }
        } catch (\Exception $e) {
            // ข้ามหากยังไม่ได้ผูก Linked OA ใน LINE Login Console
        }

        return [
            'line_user_id' => $lineUserId,
            'display_name' => (string) ($profile['displayName'] ?? 'LINE User'),
            'picture_url' => (string) ($profile['pictureUrl'] ?? ''),
            'friend_flag' => $friendFlag,
        ];
    }

    /**
     * ส่งข้อความ Push Message ขาออก (Flex หรือ Text) ไปยัง User ID หรือ Group ID (ไม่ต้องใช้ Webhook)
     */
    public function pushMessages(
        string $toLineId,
        array $messages,
        ?int $jobId = null,
        ?int $recipientUserId = null,
        string $targetType = 'user',
        string $eventType = 'general',
        string $summary = ''
    ): bool {
        if (!$this->isEnabled()) {
            $this->recordLog($jobId, $recipientUserId, $targetType, $toLineId, $eventType, $summary, 'skipped', 'ปิดใช้งานระบบแจ้งเตือน LINE OA');
            return false;
        }

        $token = $this->getAccessToken();
        if ($token === '') {
            $this->recordLog($jobId, $recipientUserId, $targetType, $toLineId, $eventType, $summary, 'skipped', 'ยังไม่ได้ตั้งค่า LINE Channel Access Token');
            return false;
        }

        if (trim($toLineId) === '') {
            $this->recordLog($jobId, $recipientUserId, $targetType, null, $eventType, $summary, 'skipped', 'ผู้รับยังไม่ได้เชื่อมต่อบัญชี LINE OA');
            return false;
        }

        try {
            $res = Http::withToken($token)
                ->timeout(12)
                ->post('https://api.line.me/v2/bot/message/push', [
                    'to' => $toLineId,
                    'messages' => $messages,
                ]);

            if ($res->successful()) {
                $this->recordLog($jobId, $recipientUserId, $targetType, $toLineId, $eventType, $summary, 'sent', null);
                return true;
            }

            $errBody = $res->body();
            $this->recordLog($jobId, $recipientUserId, $targetType, $toLineId, $eventType, $summary, 'failed', "HTTP {$res->status()}: {$errBody}");
            return false;
        } catch (\Exception $e) {
            $this->recordLog($jobId, $recipientUserId, $targetType, $toLineId, $eventType, $summary, 'failed', $e->getMessage());
            return false;
        }
    }

    /**
     * ส่งแจ้งเตือนตรงไปยังเจ้าหน้าที่โสตศิลป์ (และรายชื่อ/แอดมินที่เลือกไว้) ทุกคนที่ผูกบัญชี LINE ไว้
     */
    public function pushToLinkedMediaStaff(array $messages, ?int $jobId, string $eventType, string $summary): int
    {
        $deptIds = MediaSetting::getStaffDepartmentIds();
        $extraUserIds = MediaSetting::getStaffNotifyUserIds();
        $includeAdmins = $this->shouldIncludeAdminsInStaffNotify();

        $staffUsers = User::where('is_active', 1)
            ->whereNotNull('line_user_id')
            ->where('line_user_id', '!=', '')
            ->where(function ($q) use ($deptIds, $extraUserIds, $includeAdmins) {
                $q->whereIn('department_id', $deptIds);
                if (!empty($extraUserIds)) {
                    $q->orWhereIn('id', $extraUserIds);
                }
                if ($includeAdmins) {
                    $q->orWhere('role', 'admin');
                }
            })
            ->get(['id', 'name', 'line_user_id']);

        if ($staffUsers->isEmpty()) {
            $this->recordLog(
                $jobId,
                null,
                'user',
                null,
                $eventType,
                $summary,
                'skipped',
                'ยังไม่มีเจ้าหน้าที่โสตศิลป์หรือแอดมินที่ผูกบัญชี LINE OA'
            );
            return 0;
        }

        $sentCount = 0;
        foreach ($staffUsers as $staff) {
            $ok = $this->pushMessages(
                (string) $staff->line_user_id,
                $messages,
                $jobId,
                $staff->id,
                'user',
                $eventType,
                "{$summary} ({$staff->name})"
            );
            if ($ok) {
                $sentCount++;
            }
        }

        return $sentCount;
    }

    /**
     * สร้างโทเคนเข้ารหัสสำหรับหน้าเว็บลงทะเบียนผูกบัญชี LINE OA (อายุ 60 นาที)
     */
    public function createRegistrationToken(
        string $lineUserId,
        string $displayName = '',
        string $pictureUrl = '',
        ?bool $friendFlag = null
    ): string {
        return Crypt::encryptString(json_encode([
            'line_user_id' => $lineUserId,
            'display_name' => $displayName,
            'picture_url' => $pictureUrl,
            'friend_flag' => $friendFlag,
            'exp' => now()->addMinutes(60)->timestamp,
        ]));
    }

    /**
     * ถอดรหัสและตรวจสอบความถูกต้องของโทเคนลงทะเบียน LINE OA
     */
    public function parseRegistrationToken(string $token): ?array
    {
        try {
            $json = Crypt::decryptString($token);
            $data = json_decode($json, true);
            if (!is_array($data) || empty($data['line_user_id'])) {
                return null;
            }
            if (!empty($data['exp']) && time() > (int) $data['exp']) {
                return null;
            }
            return $data;
        } catch (\Exception $e) {
            return null;
        }
    }

    /**
     * ส่งแจ้งเตือนเหตุการณ์ของใบงานโสตศิลป์ไปยังผู้เกี่ยวข้อง (Outbound Push 100% ไม่พึ่งพา Webhook)
     */
    public function notifyJobEvent(int $jobId, string $eventType, ?string $extraNote = null): void
    {
        $job = MediaJobRequest::with(['requester.department', 'department', 'category', 'assignee', 'evaluation'])->find($jobId);
        if (!$job) {
            return;
        }

        $queueRank = null;
        if (in_array($job->status, ['queued', 'in_progress', 'revision'], true)) {
            $queueRank = MediaJobRequest::whereIn('status', ['queued', 'in_progress', 'revision'])
                ->where(function ($q) use ($job) {
                    $q->where('queue_order', '<', $job->queue_order)
                      ->orWhere(function ($q2) use ($job) {
                          $q2->where('queue_order', '=', $job->queue_order)
                             ->where('id', '<=', $job->id);
                      });
                })
                ->count();
        }

        $jobUrl = url("/media-jobs/{$job->id}");
        $staffGroupId = $this->getStaffGroupId();

        switch ($eventType) {
            case 'job_created':
                $staffNoteParts = [];
                if (!empty($job->urgency_reason)) {
                    $staffNoteParts[] = "เหตุผลความเร่งด่วน: {$job->urgency_reason}";
                }
                if (!empty($job->description)) {
                    $staffNoteParts[] = trim((string) $job->description);
                }
                $staffNoteText = !empty($staffNoteParts)
                    ? implode("\n", $staffNoteParts)
                    : 'กรุณาตรวจสอบรายละเอียดและกดรับงานเข้าคิว';

                $staffCard = $this->buildFlexBubble(
                    headerTitle: '🆕 มีใบสั่งงานโสตศิลป์ใหม่',
                    headerColor: $this->urgencyColor($job->requested_urgency),
                    job: $job,
                    queueRank: null,
                    noteLabel: 'รายละเอียดบรีฟงาน',
                    noteText: $staffNoteText,
                    buttonLabel: 'เปิดดูและรับงาน',
                    buttonUrl: $jobUrl
                );

                // ส่งแจ้งเตือนเจ้าหน้าที่โสตศิลป์ที่ผูกบัญชี LINE โดยตรง (ไม่ต้องใช้ Webhook/Group ID)
                if ($this->shouldNotifyLinkedStaff()) {
                    $this->pushToLinkedMediaStaff([$staffCard], $job->id, 'job_created', "แจ้งใบงานใหม่ {$job->job_number} ถึงเจ้าหน้าที่โสตศิลป์");
                }
                if ($staffGroupId !== '') {
                    $this->pushMessages($staffGroupId, [$staffCard], $job->id, null, 'group', 'job_created', "แจ้งใบงานใหม่ {$job->job_number} เข้ากลุ่มโสตศิลป์");
                }

                // แจ้งยืนยันรับคำขอให้ผู้ของาน
                if ($job->requester) {
                    $reqCard = $this->buildFlexBubble(
                        headerTitle: '📥 ส่งคำขอรับบริการโสตศิลป์แล้ว',
                        headerColor: '#0d5c84',
                        job: $job,
                        queueRank: null,
                        noteLabel: 'สถานะปัจจุบัน',
                        noteText: 'รอเจ้าหน้าที่โสตศิลป์ตรวจสอบรายละเอียดและจัดลำดับคิว',
                        buttonLabel: 'ติดตามสถานะใบงาน',
                        buttonUrl: $jobUrl
                    );
                    $this->pushMessages(
                        (string) ($job->requester->line_user_id ?? ''),
                        [$reqCard],
                        $job->id,
                        $job->requester->id,
                        'user',
                        'job_created_confirm',
                        "ยืนยันการเปิดใบงาน {$job->job_number} ให้ผู้ขอ"
                    );
                }
                break;

            case 'job_queued':
                if ($job->requester) {
                    $card = $this->buildFlexBubble(
                        headerTitle: '✅ โสตศิลป์รับงานเข้าคิวแล้ว',
                        headerColor: '#0284c7',
                        job: $job,
                        queueRank: $queueRank,
                        noteLabel: 'หมายเหตุจากโสตศิลป์',
                        noteText: $extraNote ?: ($job->staff_note ?: 'รับงานเข้าสู่คิวการดำเนินงานเรียบร้อยแล้ว'),
                        buttonLabel: 'ดูสถานะคิวงาน',
                        buttonUrl: $jobUrl
                    );
                    $this->pushMessages(
                        (string) ($job->requester->line_user_id ?? ''),
                        [$card],
                        $job->id,
                        $job->requester->id,
                        'user',
                        'job_queued',
                        "แจ้งรับงานเข้าคิว {$job->job_number} ให้ผู้ขอ"
                    );
                }
                if ($job->assignee && $job->assignee->line_user_id) {
                    $assignCard = $this->buildFlexBubble(
                        headerTitle: '📋 มอบหมายงานโสตศิลป์ให้คุณ',
                        headerColor: '#4f46e5',
                        job: $job,
                        queueRank: $queueRank,
                        noteLabel: 'หมายเหตุการมอบหมาย',
                        noteText: $extraNote ?: ($job->staff_note ?: 'คุณได้รับมอบหมายให้เป็นผู้รับผิดชอบใบงานนี้'),
                        buttonLabel: 'เปิดดูใบงานของคุณ',
                        buttonUrl: $jobUrl
                    );
                    $this->pushMessages(
                        (string) $job->assignee->line_user_id,
                        [$assignCard],
                        $job->id,
                        $job->assignee->id,
                        'user',
                        'job_assigned',
                        "แจ้งมอบหมายงาน {$job->job_number} ให้ {$job->assignee->name}"
                    );
                }
                break;

            case 'job_in_progress':
                if ($job->requester) {
                    $card = $this->buildFlexBubble(
                        headerTitle: '🎨 กำลังดำเนินงานโสตศิลป์',
                        headerColor: '#2563eb',
                        job: $job,
                        queueRank: $queueRank,
                        noteLabel: 'อัปเดตความคืบหน้า',
                        noteText: $extraNote ?: 'เจ้าหน้าที่โสตศิลป์เริ่มดำเนินการผลิตชิ้นงาน/เตรียมปฏิบัติงานแล้ว',
                        buttonLabel: 'ดูรายละเอียดใบงาน',
                        buttonUrl: $jobUrl
                    );
                    $this->pushMessages(
                        (string) ($job->requester->line_user_id ?? ''),
                        [$card],
                        $job->id,
                        $job->requester->id,
                        'user',
                        'job_in_progress',
                        "แจ้งเริ่มดำเนินงาน {$job->job_number} ให้ผู้ขอ"
                    );
                }
                break;

            case 'job_delivered':
                if ($job->requester) {
                    $card = $this->buildFlexBubble(
                        headerTitle: '📦 ส่งมอบงานโสตศิลป์แล้ว',
                        headerColor: '#16a34a',
                        job: $job,
                        queueRank: null,
                        noteLabel: 'ข้อความส่งมอบงาน',
                        noteText: $extraNote ?: ($job->staff_note ?: 'ดำเนินการเสร็จเรียบร้อยแล้ว กรุณาตรวจสอบผลงานและกดยืนยันรับมอบงาน'),
                        buttonLabel: 'ดูผลงาน / รับมอบงาน',
                        buttonUrl: $jobUrl
                    );
                    $this->pushMessages(
                        (string) ($job->requester->line_user_id ?? ''),
                        [$card],
                        $job->id,
                        $job->requester->id,
                        'user',
                        'job_delivered',
                        "แจ้งส่งมอบงาน {$job->job_number} ให้ผู้ขอตรวจรับ"
                    );
                }
                break;

            case 'job_revision':
                $revCard = $this->buildFlexBubble(
                    headerTitle: "🔄 ผู้ขอแจ้งแก้ไขงาน (รอบที่ {$job->revision_count})",
                    headerColor: '#ea580c',
                    job: $job,
                    queueRank: $queueRank,
                    noteLabel: 'รายละเอียดที่ขอแก้ไข',
                    noteText: $extraNote ?: 'ผู้ขอระบุรายละเอียดการแก้ไขเพิ่มเติมในใบงาน',
                    buttonLabel: 'เปิดดูจุดที่ขอแก้ไข',
                    buttonUrl: $jobUrl
                );
                if ($job->assignee && $job->assignee->line_user_id) {
                    $this->pushMessages((string) $job->assignee->line_user_id, [$revCard], $job->id, $job->assignee->id, 'user', 'job_revision', "แจ้งขอแก้ไขงาน {$job->job_number} แก่ผู้รับผิดชอบ");
                } elseif ($staffGroupId !== '') {
                    $this->pushMessages($staffGroupId, [$revCard], $job->id, null, 'group', 'job_revision', "แจ้งขอแก้ไขงาน {$job->job_number} เข้ากลุ่มโสตศิลป์");
                } elseif ($this->shouldNotifyLinkedStaff()) {
                    $this->pushToLinkedMediaStaff([$revCard], $job->id, 'job_revision', "แจ้งขอแก้ไขงาน {$job->job_number} ถึงเจ้าหน้าที่โสตศิลป์");
                }
                break;

            case 'job_cancelled':
                if ($job->requester) {
                    $card = $this->buildFlexBubble(
                        headerTitle: '⚠️ ยกเลิกใบสั่งงานโสตศิลป์',
                        headerColor: '#dc2626',
                        job: $job,
                        queueRank: null,
                        noteLabel: 'เหตุผล / ข้อความแจ้ง',
                        noteText: $extraNote ?: ($job->staff_note ?: 'ใบงานนี้ถูกยกเลิก'),
                        buttonLabel: 'เปิดดูใบงาน',
                        buttonUrl: $jobUrl
                    );
                    $this->pushMessages(
                        (string) ($job->requester->line_user_id ?? ''),
                        [$card],
                        $job->id,
                        $job->requester->id,
                        'user',
                        'job_cancelled',
                        "แจ้งยกเลิกใบงาน {$job->job_number}"
                    );
                }
                break;

            case 'job_nudge_acceptance':
                if ($job->requester) {
                    $card = $this->buildFlexBubble(
                        headerTitle: '⏰ แจ้งเตือนรอตรวจรับผลงาน',
                        headerColor: '#d97706',
                        job: $job,
                        queueRank: null,
                        noteLabel: 'ข้อความแจ้งเตือน',
                        noteText: $extraNote ?: 'งานโสตศิลป์ได้ส่งมอบผลงานของท่านแล้ว รบกวนตรวจสอบ กดรับมอบงาน และประเมินความพึงพอใจ',
                        buttonLabel: 'ตรวจรับและประเมินผล',
                        buttonUrl: $jobUrl
                    );
                    $this->pushMessages(
                        (string) ($job->requester->line_user_id ?? ''),
                        [$card],
                        $job->id,
                        $job->requester->id,
                        'user',
                        'job_nudge_acceptance',
                        "ส่ง LINE เตือนผู้ขอให้ตรวจรับงาน {$job->job_number}"
                    );
                }
                break;

            case 'job_completed':
                $eval = $job->evaluation;
                $scoreText = $eval
                    ? "คะแนนเฉลี่ย {$eval->overall_rating}/5.00 ดาว" . ($eval->comment ? " — \"{$eval->comment}\"" : '')
                    : 'ผู้ขอกดยืนยันรับมอบงานเรียบร้อยแล้ว';

                $doneCard = $this->buildFlexBubble(
                    headerTitle: '⭐ ผู้ขอรับมอบและประเมินแล้ว',
                    headerColor: '#15803d',
                    job: $job,
                    queueRank: null,
                    noteLabel: 'ผลการประเมินความพึงพอใจ',
                    noteText: $scoreText,
                    buttonLabel: 'ดูรายละเอียดใบงาน',
                    buttonUrl: $jobUrl
                );
                if ($job->assignee && $job->assignee->line_user_id) {
                    $this->pushMessages((string) $job->assignee->line_user_id, [$doneCard], $job->id, $job->assignee->id, 'user', 'job_completed', "แจ้งปิดงานและผลประเมิน {$job->job_number}");
                } elseif ($staffGroupId !== '') {
                    $this->pushMessages($staffGroupId, [$doneCard], $job->id, null, 'group', 'job_completed', "แจ้งปิดงานและผลประเมิน {$job->job_number}");
                } elseif ($this->shouldNotifyLinkedStaff()) {
                    $this->pushToLinkedMediaStaff([$doneCard], $job->id, 'job_completed', "แจ้งปิดงานและผลประเมิน {$job->job_number}");
                }
                break;
        }
    }

    /**
     * สร้าง LINE Flex Message Bubble Card มาตรฐานอ่านง่าย
     */
    private function buildFlexBubble(
        string $headerTitle,
        string $headerColor,
        MediaJobRequest $job,
        ?int $queueRank,
        string $noteLabel,
        string $noteText,
        string $buttonLabel,
        string $buttonUrl
    ): array {
        $dueThai = $this->formatThaiDate($job->due_date);
        $urgency = $this->urgencyText($job->effective_urgency);
        $requesterName = trim((string) ($job->requester?->name ?? '')) ?: '-';
        $deptName = trim((string) ($job->department?->dp_name ?? $job->requester?->department?->dp_name ?? ''));
        $requesterDisplay = $deptName !== '' ? "{$requesterName} ({$deptName})" : $requesterName;
        $catName = $job->category?->name ?: '-';
        $assigneeName = $job->assignee?->name ?: 'รอมอบหมาย';

        $rows = [
            $this->flexKeyValueRow('เลขใบงาน', $job->job_number, true),
            $this->flexKeyValueRow('ประเภท', $catName),
            $this->flexKeyValueRow('ผู้ขอ/หน่วยงาน', $requesterDisplay),
            $this->flexKeyValueRow('ความเร่งด่วน', $urgency),
            $this->flexKeyValueRow('วันใช้งาน', $dueThai),
            $this->flexKeyValueRow('ผู้รับผิดชอบ', $assigneeName),
        ];

        if ($queueRank !== null && $queueRank > 0) {
            $rows[] = $this->flexKeyValueRow('ลำดับคิว', "คิวที่ {$queueRank}", true);
        }

        $footerContents = [];
        if (preg_match('/^https?:\/\//i', $buttonUrl)) {
            $footerContents[] = [
                'type' => 'button',
                'style' => 'primary',
                'height' => 'sm',
                'color' => $headerColor,
                'action' => [
                    'type' => 'uri',
                    'label' => mb_substr($buttonLabel, 0, 20),
                    'uri' => $buttonUrl,
                ],
            ];
        }

        $safeTitle = mb_substr(trim((string) $job->title) ?: '-', 0, 200);
        $safeNote = mb_substr(trim($noteText) ?: '-', 0, 300);
        $safeHeader = trim($headerTitle) ?: 'แจ้งเตือนงานโสตศิลป์';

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
                        'text' => $safeHeader,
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
                        'text' => $safeTitle,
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
                        'type' => 'box',
                        'layout' => 'vertical',
                        'margin' => 'md',
                        'spacing' => 'xs',
                        'contents' => [
                            [
                                'type' => 'text',
                                'text' => trim($noteLabel) ?: 'รายละเอียด',
                                'size' => 'sm',
                                'color' => '#6B7280',
                                'weight' => 'bold',
                                'wrap' => true,
                            ],
                            [
                                'type' => 'text',
                                'text' => $safeNote,
                                'size' => 'sm',
                                'color' => '#1F2937',
                                'wrap' => true,
                            ],
                        ],
                    ],
                ],
            ],
        ];

        if (!empty($footerContents)) {
            $bubble['footer'] = [
                'type' => 'box',
                'layout' => 'vertical',
                'paddingAll' => '12px',
                'contents' => $footerContents,
            ];
        }

        return [
            'type' => 'flex',
            'altText' => mb_substr("{$safeHeader} [{$job->job_number}] {$safeTitle}", 0, 390),
            'contents' => $bubble,
        ];
    }

    private function flexKeyValueRow(string $label, string $value, bool $highlight = false): array
    {
        // ใช้ layout horizontal + size sm แทน baseline + xs เพื่อไม่ให้วรรณยุกต์ไทยชั้นบน (เช่น ป้ายชื่อ, อื่น ๆ, คิวที่) ถูกตัดหายในแอป LINE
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
                    'text' => $value !== '' ? $value : '-',
                    'wrap' => true,
                    'color' => $highlight ? '#0284C7' : '#111827',
                    'weight' => $highlight ? 'bold' : 'regular',
                    'size' => 'sm',
                    'flex' => 7,
                ],
            ],
        ];
    }

    private function urgencyColor(string $urgency): string
    {
        return match ($urgency) {
            'critical' => '#dc2626',
            'urgent' => '#ea580c',
            default => '#0d5c84',
        };
    }

    private function urgencyText(string $urgency): string
    {
        return match ($urgency) {
            'critical' => 'ด่วนที่สุด',
            'urgent' => 'ด่วน',
            default => 'ปกติ',
        };
    }

    private function formatThaiDate($date): string
    {
        if (!$date) {
            return '-';
        }
        $dt = $date instanceof Carbon ? $date : Carbon::parse($date);
        $beYear = $dt->year + 543;
        return $dt->format('d/m/') . $beYear;
    }

    private function recordLog(
        ?int $jobId,
        ?int $recipientUserId,
        string $targetType,
        ?string $targetLineId,
        string $eventType,
        string $summary,
        string $status,
        ?string $errorMessage
    ): void {
        try {
            MediaLineNotification::create([
                'job_id' => $jobId,
                'recipient_user_id' => $recipientUserId,
                'target_type' => $targetType,
                'target_line_id' => $targetLineId,
                'event_type' => $eventType,
                'message_summary' => $summary,
                'status' => $status,
                'error_message' => $errorMessage,
            ]);
        } catch (\Exception $e) {
            Log::warning('Failed to record media_line_notification: ' . $e->getMessage());
        }
    }
}
