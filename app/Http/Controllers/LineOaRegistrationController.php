<?php

namespace App\Http\Controllers;

use App\Models\Department;
use App\Models\MediaSetting;
use App\Models\User;
use App\Services\LineOaMessagingService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Inertia\Inertia;

class LineOaRegistrationController extends Controller
{
    /**
     * หน้าเว็บลงทะเบียนผูกบัญชีผู้ใช้งานหลังจากสแกน QR Code ของ LINE OA
     */
    public function showForm(Request $request, LineOaMessagingService $lineService)
    {
        $token = trim((string) $request->query('token', ''));
        $tokenData = $token !== '' ? $lineService->parseRegistrationToken($token) : null;

        if (!Auth::check() && $token !== '') {
            $request->session()->put('url.intended', $request->fullUrl());
        }

        $departments = Department::active()->orderBy('dp_name')->get(['id', 'dp_name']);
        $currentUser = $request->user();

        return Inertia::render('media-jobs/line-register', [
            'token' => $tokenData ? $token : '',
            'tokenExpired' => $token !== '' && !$tokenData,
            'lineProfile' => $tokenData ? [
                'line_user_id' => $tokenData['line_user_id'],
                'display_name' => $tokenData['display_name'] ?? 'LINE User',
                'picture_url' => $tokenData['picture_url'] ?? '',
                'friend_flag' => $tokenData['friend_flag'] ?? null,
            ] : null,
            'currentUser' => $currentUser ? [
                'id' => $currentUser->id,
                'name' => $currentUser->name,
                'email' => $currentUser->email,
                'department_id' => $currentUser->department_id,
                'phone' => $currentUser->phone ?? '',
                'line_display_name' => $currentUser->line_display_name,
            ] : null,
            'departments' => $departments,
            'addFriendUrl' => $lineService->getAddFriendUrl(),
            'botBasicId' => $lineService->getBotBasicId(),
            'loginConfigured' => $lineService->isLoginConfigured(),
            'registerOauthUrl' => rtrim($request->getSchemeAndHttpHost(), '/') . '/auth/line/redirect?intent=register',
        ]);
    }

    /**
     * บันทึกการลงทะเบียนและผูกบัญชี LINE OA เข้ากับผู้ใช้งานระบบ HOS-info
     */
    public function submit(Request $request, LineOaMessagingService $lineService)
    {
        $token = trim((string) $request->input('token', ''));
        $tokenData = $token !== '' ? $lineService->parseRegistrationToken($token) : null;

        if (!$tokenData || empty($tokenData['line_user_id'])) {
            return back()->withErrors([
                'token' => 'เซสชันการยืนยันตัวตน LINE หมดอายุหรือไม่ถูกต้อง กรุณากดปุ่ม "เข้าสู่ระบบด้วย LINE" ใหม่อีกครั้ง',
            ]);
        }

        $lineUserId = $tokenData['line_user_id'];
        $lineDisplayName = $tokenData['display_name'] ?? 'LINE User';
        $linePictureUrl = $tokenData['picture_url'] ?? null;

        $mode = $request->input('mode', Auth::check() ? 'current_auth' : 'new_register');
        $targetUser = null;

        if ($mode === 'current_auth') {
            $targetUser = $request->user();
            if (!$targetUser) {
                return back()->withErrors(['token' => 'กรุณาเข้าสู่ระบบหรือเลือกโหมดลงทะเบียนผู้ใช้งาน']);
            }

            $validated = $request->validate([
                'name' => 'required|string|max:255',
                'department_id' => 'required|exists:departments,id',
                'phone' => 'required|string|max:100',
            ], [
                'name.required' => 'กรุณาระบุชื่อ-นามสกุล',
                'department_id.required' => 'กรุณาเลือกหน่วยงาน/แผนก',
                'phone.required' => 'กรุณาระบุเบอร์โทรศัพท์ติดต่อ',
            ]);

            $targetUser->update([
                'name' => $validated['name'],
                'department_id' => $validated['department_id'],
                'phone' => $validated['phone'],
            ]);
        } elseif ($mode === 'existing_login') {
            $validated = $request->validate([
                'email' => 'required|email',
                'password' => 'required|string',
                'department_id' => 'nullable|exists:departments,id',
                'phone' => 'nullable|string|max:100',
            ], [
                'email.required' => 'กรุณาระบุอีเมลบัญชีผู้ใช้งานเดิม',
                'password.required' => 'กรุณาระบุรหัสผ่าน',
            ]);

            $user = User::where('email', $validated['email'])->first();
            if (!$user || !Hash::check($validated['password'], $user->password)) {
                return back()->withErrors(['email' => 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'])->withInput();
            }
            if (!$user->is_active) {
                return back()->withErrors(['email' => 'บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ'])->withInput();
            }

            $updates = [];
            if (!empty($validated['department_id'])) {
                $updates['department_id'] = $validated['department_id'];
            }
            if (!empty($validated['phone'])) {
                $updates['phone'] = $validated['phone'];
            }
            if (!empty($updates)) {
                $user->update($updates);
            }

            Auth::login($user);
            $request->session()->regenerate();
            $request->session()->put('login_provider', 'line');
            $targetUser = $user;
        } else {
            // โหมดลงทะเบียนผู้ใช้งานใหม่พร้อมผูก LINE OA ทันที
            $validated = $request->validate([
                'name' => 'required|string|max:255',
                'department_id' => 'required|exists:departments,id',
                'phone' => 'required|string|max:100',
                'email' => 'required|email|max:255|unique:users,email',
                'password' => 'required|string|min:6',
            ], [
                'name.required' => 'กรุณาระบุชื่อ-นามสกุล',
                'department_id.required' => 'กรุณาเลือกหน่วยงาน/แผนก',
                'phone.required' => 'กรุณาระบุเบอร์โทรศัพท์ติดต่อ',
                'email.required' => 'กรุณาระบุอีเมลสำหรับเข้าใช้งานระบบ',
                'email.unique' => 'อีเมลนี้มีในระบบแล้ว กรุณาเลือกแท็บ "มีบัญชีอยู่แล้ว" เพื่อผูกบัญชี',
                'password.min' => 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร',
            ]);

            $targetUser = User::create([
                'name' => $validated['name'],
                'email' => $validated['email'],
                'password' => Hash::make($validated['password']),
                'department_id' => $validated['department_id'],
                'phone' => $validated['phone'],
                'role' => 'user',
                'is_active' => 1,
            ]);

            Auth::login($targetUser);
            $request->session()->regenerate();
            $request->session()->put('login_provider', 'line');
        }

        // เคลียร์ line_user_id จากบัญชีอื่นถ้าเคยผูกซ้ำไว้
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
            'line_display_name' => $lineDisplayName,
            'line_picture_url' => $linePictureUrl,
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
                    'text' => "✅ ลงทะเบียนและผูกบัญชีสมาชิก HOS-info สำเร็จ!\nชื่อ-สกุล: {$targetUser->name}\nหน่วยงาน: {$deptName}\nเบอร์โทร: {$targetUser->phone}\n\nบัญชี LINE ของท่านเชื่อมต่อกับระบบสมาชิกโรงพยาบาลเรียบร้อยแล้ว พร้อมรับการแจ้งเตือนผ่านช่องทางนี้ครับ",
                ],
            ],
            null,
            $targetUser->id,
            'user',
            'line_registered',
            "ลงทะเบียนผูกบัญชีสมาชิก LINE OA สำเร็จ ({$targetUser->name})"
        );

        return redirect()
            ->route('users.profile')
            ->with('success', "ลงทะเบียนและผูกบัญชีสมาชิกกับ LINE OA ({$lineDisplayName}) เรียบร้อยแล้ว!");
    }
}
