<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Models\Department;
use App\Models\MediaLineNotification;
use App\Models\MediaSetting;
use App\Services\LineOaMessagingService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Inertia\Inertia;

class UserController extends Controller
{
    /**
     * Display the authenticated user's profile (พร้อมระบบสแกน QR ผูกบัญชี LINE OA ของสมาชิก).
     */
    public function profile(LineOaMessagingService $lineService)
    {
        $user = auth()->user()->load('department');
        $basicId = $lineService->getBotBasicId();
        $addFriendUrl = $lineService->getAddFriendUrl();

        return Inertia::render('users/profile', [
            'user' => $user,
            'lineConfig' => [
                'oa_configured' => $lineService->isConfigured(),
                'login_configured' => $lineService->isLoginConfigured(),
                'add_friend_url' => $addFriendUrl,
                'bot_basic_id' => $basicId,
            ],
        ]);
    }

    /**
     * Update the authenticated user's avatar.
     */
    public function updateAvatar(Request $request)
    {
        $request->validate([
            'avatar' => 'required|image|mimes:jpeg,png,jpg,gif,webp|max:2048',
        ]);

        $user = auth()->user();

        // ลบรูปเก่าถ้ามี
        if ($user->avatar && \Illuminate\Support\Facades\Storage::disk('public')->exists($user->avatar)) {
            \Illuminate\Support\Facades\Storage::disk('public')->delete($user->avatar);
        }

        // อัปโหลดรูปใหม่
        $path = $request->file('avatar')->store('avatars', 'public');
        $user->avatar = $path;
        $user->save();

        return redirect()->back()->with('success', 'อัปเดตรูปโปรไฟล์เรียบร้อยแล้ว');
    }

    /**
     * Display a listing of the resource.
     */
    public function index()
    {
        if (auth()->user()->role !== 'admin') {
            return redirect()->route('dashboard')->with('error', 'คุณไม่มีสิทธิ์เข้าถึงหน้านี้');
        }
        $users = User::with('department')->orderBy('name')->get();
        return Inertia::render('users/index', [
            'users' => $users
        ]);
    }

    /**
     * Show the form for creating a new resource.
     */
    public function create()
    {
        if (auth()->user()->role !== 'admin') {
            return redirect()->route('dashboard')->with('error', 'คุณไม่มีสิทธิ์เข้าถึงหน้านี้');
        }
        $departments = Department::active()->orderBy('dp_name')->get();
        return Inertia::render('users/create', [
            'departments' => $departments
        ]);
    }

    /**
     * Store a newly created resource in storage.
     */
    public function store(Request $request)
    {
        if (auth()->user()->role !== 'admin') {
            return redirect()->route('dashboard')->with('error', 'คุณไม่มีสิทธิ์เข้าถึงหน้านี้');
        }
        $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|string|email|max:255|unique:users',
            'password' => 'required|string|min:8|confirmed',
            'role' => 'required|string|in:admin,head,user,guest',
            'department_id' => 'nullable|exists:departments,id',
            'is_active' => 'required|boolean',
        ]);

        User::create([
            'name' => $request->name,
            'email' => $request->email,
            'password' => Hash::make($request->password),
            'role' => $request->role,
            'department_id' => $request->department_id,
            'is_active' => $request->is_active,
        ]);

        return redirect()->route('users.index')->with('success', 'เพิ่มผู้ใช้สำเร็จ');
    }

    /**
     * Display the specified resource.
     */
    public function show(string $id)
    {
        //
    }

    /**
     * Show the form for editing the specified resource.
     */
    public function edit(string $id)
    {
        $user = User::findOrFail($id);
        
        // อนุญาตถ้าเป็น Admin หรือ แก้ไขตัวเอง
        if (auth()->user()->role !== 'admin' && auth()->id() !== $user->id) {
            return redirect()->route('dashboard')->with('error', 'คุณไม่มีสิทธิ์แก้ไขข้อมูลผู้อื่น');
        }

        $departments = Department::active()->orderBy('dp_name')->get();
        return Inertia::render('users/edit', [
            'user' => $user,
            'departments' => $departments
        ]);
    }

    /**
     * Update the specified resource in storage.
     */
    public function update(Request $request, string $id)
    {
        $user = User::findOrFail($id);
        $currentUser = auth()->user();

        // อนุญาตถ้าเป็น Admin หรือ แก้ไขตัวเอง
        if ($currentUser->role !== 'admin' && $currentUser->id !== $user->id) {
            return redirect()->route('dashboard')->with('error', 'คุณไม่มีสิทธิ์แก้ไขข้อมูลผู้อื่น');
        }

        $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|string|email|max:255|unique:users,email,' . $user->id,
            'phone' => 'nullable|string|max:100',
            'role' => 'required|string|in:admin,head,user,guest',
            'department_id' => 'nullable|exists:departments,id',
            'password' => 'nullable|string|min:8|confirmed',
            'is_active' => 'required|boolean',
        ]);

        $data = [
            'name' => $request->name,
            'phone' => $request->phone,
        ];

        // ถ้าไม่ใช่ Admin จะเปลี่ยน Role, Department, is_active ไม่ได้ แต่เปลี่ยน Email ได้
        if ($currentUser->role === 'admin') {
            $data['email'] = $request->email;
            $data['role'] = $request->role;
            $data['department_id'] = $request->department_id;
            $data['is_active'] = $request->is_active;
        } else {
            // อนุญาตให้แก้ไข Email ของตัวเองได้
            $data['email'] = $request->email;
        }

        if ($request->filled('password')) {
            $data['password'] = Hash::make($request->password);
        }

        $user->update($data);

        if ($currentUser->role === 'admin' && $currentUser->id !== $user->id) {
            return redirect()->route('users.index')->with('success', 'แก้ไขข้อมูลผู้ใช้สำเร็จ');
        } else {
            return redirect()->route('users.profile')->with('success', 'แก้ไขข้อมูลส่วนตัวสำเร็จ');
        }
    }

    /**
     * สร้าง QR Code สำหรับให้สมาชิกสแกนผูกบัญชี LINE OA เข้ากับบัญชี User ของตนเองผ่าน LINE Login OAuth (ไม่ต้องใช้ Webhook)
     */
    public function generateLineLinkQr(Request $request, LineOaMessagingService $lineService)
    {
        $user = $request->user();
        $code = \Illuminate\Support\Str::upper(\Illuminate\Support\Str::random(10));
        $expiresAt = now()->addMinutes(15);

        $user->update([
            'line_link_code' => $code,
            'line_link_expires_at' => $expiresAt,
        ]);

        $baseUrl = rtrim($request->getSchemeAndHttpHost(), '/');
        $pairQrUrl = "{$baseUrl}/auth/line/pair/{$code}";
        $directLinkUrl = "{$baseUrl}/auth/line/redirect?intent=link";

        return response()->json([
            'success' => true,
            'code' => $code,
            'expires_at' => $expiresAt->toIso8601String(),
            'pair_qr_url' => $pairQrUrl,
            'direct_link_url' => $directLinkUrl,
            'login_configured' => $lineService->isLoginConfigured(),
            'add_friend_url' => $lineService->getAddFriendUrl(),
            'bot_basic_id' => $lineService->getBotBasicId(),
        ]);
    }

    /**
     * ตรวจสอบสถานะการผูกบัญชี LINE OA ของสมาชิกแบบ Real-time
     */
    public function checkLineLinkStatus(Request $request)
    {
        $user = $request->user()->fresh();
        return response()->json([
            'linked' => !empty($user->line_user_id),
            'line_display_name' => $user->line_display_name,
            'line_picture_url' => $user->line_picture_url,
            'line_linked_at' => $user->line_linked_at?->toIso8601String(),
        ]);
    }

    /**
     * ยกเลิกการผูกบัญชี LINE OA (สมาชิกยกเลิกของตนเอง หรือ Admin ยกเลิกให้สมาชิก)
     */
    public function unlinkLineAccount(Request $request, ?int $id = null)
    {
        $currentUser = $request->user();
        $targetUser = $id ? User::findOrFail($id) : $currentUser;

        if ($currentUser->role !== 'admin' && $currentUser->id !== $targetUser->id) {
            abort(403, 'คุณไม่มีสิทธิ์ยกเลิกการผูกบัญชีของผู้อื่น');
        }

        $targetUser->update([
            'line_user_id' => null,
            'line_display_name' => null,
            'line_picture_url' => null,
            'line_linked_at' => null,
            'line_link_code' => null,
            'line_link_expires_at' => null,
        ]);

        return back()->with('success', "ยกเลิกการผูกบัญชี LINE OA ของ {$targetUser->name} เรียบร้อยแล้ว");
    }

    /**
     * หน้าตั้งค่า LINE Official Account สำหรับระบบสมาชิกและการแจ้งเตือน (Admin / เจ้าหน้าที่โสตศิลป์)
     */
    public function lineOaSettings(Request $request)
    {
        if (!$request->user()->isMediaStaff()) {
            abort(403, 'เฉพาะผู้ดูแลระบบหรือเจ้าหน้าที่ที่ได้รับสิทธิ์เท่านั้น');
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
        $user = $request->user();

        $defaultCallbackUrl = rtrim($request->getSchemeAndHttpHost(), '/') . '/auth/line/callback';
        $lineService = app(LineOaMessagingService::class);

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
            'lineStatus' => [
                'linked' => !empty($user->line_user_id),
                'display_name' => $user->line_display_name,
                'linked_at' => $user->line_linked_at?->toIso8601String(),
                'oa_configured' => $lineService->isConfigured(),
                'login_configured' => $lineService->isLoginConfigured(),
                'add_friend_url' => $lineService->getAddFriendUrl(),
                'bot_basic_id' => $lineService->getBotBasicId(),
            ],
        ]);
    }

    /**
     * Remove the specified resource from storage.
     */
    public function destroy(string $id)
    {
        if (auth()->user()->role !== 'admin') {
            return redirect()->route('dashboard')->with('error', 'คุณไม่มีสิทธิ์เข้าถึงหน้านี้');
        }

        $user = User::findOrFail($id);
        
        if ($user->id === auth()->id()) {
            return redirect()->route('users.index')->with('error', 'ไม่สามารถลบตัวเองได้');
        }

        $user->delete();

        return redirect()->route('users.index')->with('success', 'ลบผู้ใช้สำเร็จ');
    }
}
