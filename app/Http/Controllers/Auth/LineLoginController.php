<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Models\Department;
use App\Models\MediaSetting;
use App\Models\User;
use App\Services\LineOaMessagingService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Inertia\Inertia;

class LineLoginController extends Controller
{
    /**
     * เริ่มต้นกระบวนการยืนยันตัวตนและผูกบัญชีผ่าน LINE Login v2.1 (ไม่ต้องใช้ Webhook)
     * รองรับทั้งโหมดผูกกับบัญชีที่ล็อกอินอยู่ (intent=link) และโหมดลงทะเบียนสมาชิกผ่านป้าย QR (intent=register)
     */
    public function redirect(Request $request, LineOaMessagingService $lineService)
    {
        $intent = (string) $request->query('intent', Auth::check() ? 'link' : 'register');
        if (!in_array($intent, ['link', 'register'], true)) {
            $intent = Auth::check() ? 'link' : 'register';
        }

        if (!$lineService->isLoginConfigured()) {
            $msg = 'ผู้ดูแลระบบยังไม่ได้ตั้งค่า LINE Login Channel ID และ Channel Secret ในเมนูตั้งค่า LINE OA สมาชิก';
            if ($intent === 'link' && Auth::check()) {
                return redirect()->to('/users/profile#line-oa')->with('error', $msg);
            }
            return redirect()->route('line-oa.register')->with('error', $msg);
        }

        if ($intent === 'link' && !Auth::check()) {
            return redirect()->route('login')->with('error', 'กรุณาเข้าสู่ระบบก่อนผูกบัญชี LINE');
        }

        $state = Str::random(32);
        $callbackUrl = $this->resolveCallbackUrl($request);

        Cache::put("line_oauth_state:{$state}", [
            'intent' => $intent,
            'user_id' => Auth::id(),
            'callback_url' => $callbackUrl,
        ], now()->addMinutes(15));

        $authUrl = $lineService->buildLineLoginAuthorizeUrl($callbackUrl, $state, 'aggressive');

        return redirect()->away($authUrl);
    }

    /**
     * รองรับการใช้กล้องมือถือสแกน QR Code จากหน้าข้อมูลส่วนตัวสมาชิกบนคอมพิวเตอร์ (Cross-Device QR Pairing โดยไม่ใช้ Webhook)
     */
    public function pairByQr(Request $request, string $code, LineOaMessagingService $lineService)
    {
        if (!$lineService->isLoginConfigured()) {
            return redirect()
                ->route('line-oa.register')
                ->with('error', 'ผู้ดูแลระบบยังไม่ได้ตั้งค่า LINE Login Channel ID และ Channel Secret');
        }

        $cleanCode = trim($code);
        $user = User::where('line_link_code', $cleanCode)
            ->where('line_link_expires_at', '>=', now())
            ->first();

        if (!$user) {
            return redirect()
                ->route('line-oa.register')
                ->with('error', 'QR Code สำหรับผูกบัญชีหมดอายุหรือถูกใช้งานไปแล้ว กรุณากดสร้าง QR Code ใหม่บนหน้าข้อมูลส่วนตัวสมาชิก');
        }

        $state = Str::random(32);
        $callbackUrl = $this->resolveCallbackUrl($request);

        Cache::put("line_oauth_state:{$state}", [
            'intent' => 'pair',
            'user_id' => $user->id,
            'pair_code' => $cleanCode,
            'callback_url' => $callbackUrl,
        ], now()->addMinutes(15));

        $authUrl = $lineService->buildLineLoginAuthorizeUrl($callbackUrl, $state, 'aggressive');

        return redirect()->away($authUrl);
    }

    /**
     * รับ Browser Redirect Callback จาก LINE Login OAuth 2.0 (ทำงานผ่านเบราว์เซอร์ของผู้ใช้ ไม่ต้องเปิดรับ Webhook จากภายนอก)
     */
    public function callback(Request $request, LineOaMessagingService $lineService)
    {
        if ($request->filled('error')) {
            $errMsg = 'ยกเลิกการอนุญาตเชื่อมต่อบัญชี LINE (' . $request->query('error_description', $request->query('error')) . ')';
            return Auth::check()
                ? redirect()->to('/users/profile#line-oa')->with('error', $errMsg)
                : redirect()->route('line-oa.register')->with('error', $errMsg);
        }

        $code = trim((string) $request->query('code', ''));
        $state = trim((string) $request->query('state', ''));
        $stateData = $state !== '' ? Cache::pull("line_oauth_state:{$state}") : null;

        if (!$stateData || $code === '') {
            $expiredMsg = 'เซสชันการยืนยันตัวตน LINE หมดอายุหรือไม่ถูกต้อง กรุณากดเชื่อมบัญชีใหม่อีกครั้ง';
            return Auth::check()
                ? redirect()->to('/users/profile#line-oa')->with('error', $expiredMsg)
                : redirect()->route('line-oa.register')->with('error', $expiredMsg);
        }

        try {
            $callbackUrl = (string) ($stateData['callback_url'] ?? $this->resolveCallbackUrl($request));
            $profile = $lineService->exchangeCodeForProfile($code, $callbackUrl);
        } catch (\Exception $e) {
            Log::error('LINE Login OAuth callback failed: ' . $e->getMessage());
            $failMsg = 'ไม่สามารถเชื่อมต่อข้อมูลจาก LINE Login ได้: ' . $e->getMessage();
            return Auth::check()
                ? redirect()->to('/users/profile#line-oa')->with('error', $failMsg)
                : redirect()->route('line-oa.register')->with('error', $failMsg);
        }

        $lineUserId = $profile['line_user_id'];
        $displayName = $profile['display_name'];
        $pictureUrl = $profile['picture_url'];
        $friendFlag = $profile['friend_flag'];
        $intent = $stateData['intent'] ?? 'register';

        // 1) โหมดผูกบัญชีจากเบราว์เซอร์เดียวกับที่ล็อกอินอยู่ (/users/profile)
        if ($intent === 'link') {
            $targetUser = Auth::user() ?: (!empty($stateData['user_id']) ? User::find($stateData['user_id']) : null);
            if (!$targetUser) {
                $regToken = $lineService->createRegistrationToken($lineUserId, $displayName, $pictureUrl, $friendFlag);
                return redirect()->route('line-oa.register', ['token' => $regToken]);
            }

            $this->bindLineToUser($targetUser, $lineUserId, $displayName, $pictureUrl, $lineService);

            $successMsg = "ผูกบัญชีสมาชิกกับ LINE ({$displayName}) เรียบร้อยแล้ว!";
            if ($friendFlag === false) {
                $successMsg .= ' (กรุณากดเพิ่มเพื่อน LINE OA เพื่อให้ระบบส่งข้อความแจ้งเตือนถึงท่านได้)';
            }

            return redirect()->to('/users/profile#line-oa')->with('success', $successMsg);
        }

        // 2) โหมดสแกน QR Code ข้ามอุปกรณ์จากมือถือ (Cross-device Mobile QR Pairing)
        if ($intent === 'pair') {
            $targetUser = User::with('department')
                ->where('id', $stateData['user_id'] ?? 0)
                ->where('line_link_code', $stateData['pair_code'] ?? '')
                ->where('line_link_expires_at', '>=', now())
                ->first();

            if (!$targetUser) {
                return redirect()
                    ->route('line-oa.register')
                    ->with('error', 'QR Code สำหรับผูกบัญชีหมดอายุแล้ว กรุณากดสร้าง QR Code ใหม่อีกครั้งบนหน้าข้อมูลส่วนตัว');
            }

            $this->bindLineToUser($targetUser, $lineUserId, $displayName, $pictureUrl, $lineService);

            return Inertia::render('media-jobs/line-register', [
                'token' => '',
                'tokenExpired' => false,
                'lineProfile' => null,
                'currentUser' => null,
                'departments' => [],
                'addFriendUrl' => $lineService->getAddFriendUrl(),
                'botBasicId' => $lineService->getBotBasicId(),
                'loginConfigured' => $lineService->isLoginConfigured(),
                'pairedResult' => [
                    'user_name' => $targetUser->name,
                    'department_name' => $targetUser->department?->dp_name ?? 'ไม่ระบุหน่วยงาน',
                    'line_display_name' => $displayName,
                    'line_picture_url' => $pictureUrl,
                    'friend_flag' => $friendFlag,
                ],
            ]);
        }

        // 3) โหมดสแกนป้าย QR ลงทะเบียนสมาชิก / ผูกบัญชีเดิม (/line-oa/register)
        $regToken = $lineService->createRegistrationToken($lineUserId, $displayName, $pictureUrl, $friendFlag);

        return redirect()->route('line-oa.register', ['token' => $regToken]);
    }

    /**
     * ผูกข้อมูลบัญชี LINE เข้ากับ User และส่งข้อความยืนยันขาออกผ่าน Push API
     */
    private function bindLineToUser(
        User $targetUser,
        string $lineUserId,
        string $displayName,
        string $pictureUrl,
        LineOaMessagingService $lineService
    ): void {
        // เคลียร์ line_user_id จากบัญชีอื่นถ้าเคยผูกไว้ก่อนหน้า
        User::where('line_user_id', $lineUserId)
            ->where('id', '!=', $targetUser->id)
            ->update([
                'line_user_id' => null,
                'line_display_name' => null,
                'line_picture_url' => null,
                'line_linked_at' => null,
            ]);

        $targetUser->update([
            'line_user_id' => $lineUserId,
            'line_display_name' => $displayName,
            'line_picture_url' => $pictureUrl ?: null,
            'line_linked_at' => now(),
            'line_link_code' => null,
            'line_link_expires_at' => null,
        ]);

        $deptName = Department::find($targetUser->department_id)?->dp_name ?? 'ไม่ระบุหน่วยงาน';

        $lineService->pushMessages(
            $lineUserId,
            [
                [
                    'type' => 'text',
                    'text' => "✅ เชื่อมต่อบัญชีสมาชิก HOS-info สำเร็จ!\nผู้ใช้งาน: {$targetUser->name}\nหน่วยงาน: {$deptName}\n\nบัญชี LINE ({$displayName}) ของท่านผูกกับระบบสมาชิกเรียบร้อยแล้ว พร้อมรับการแจ้งเตือนผ่านช่องทางนี้โดยอัตโนมัติครับ",
                ],
            ],
            null,
            $targetUser->id,
            'user',
            'line_linked',
            "ผูกบัญชีสมาชิก LINE Login สำเร็จ ({$targetUser->name})"
        );
    }

    private function resolveCallbackUrl(Request $request): string
    {
        $custom = trim((string) MediaSetting::getValue('line_login_callback_url', ''));
        if ($custom !== '') {
            return $custom;
        }

        return rtrim($request->getSchemeAndHttpHost(), '/') . '/auth/line/callback';
    }
}
