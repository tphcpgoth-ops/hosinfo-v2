<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Inertia\Inertia;
use Illuminate\Support\Facades\DB;

use App\Services\JwtService;

class HosinfoController extends Controller
{
    public function index()
    {
        return Inertia::render('hosinfo/index', [
            'api_token' => JwtService::generateToken(),
            'external_api_url' => env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800')
        ]);
    }

    public function appointments()
    {
        return Inertia::render('hosinfo/appointments/index', [
            'api_token' => JwtService::generateToken(),
            'external_api_url' => env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800')
        ]);
    }

    public function opd()
    {
        return Inertia::render('hosinfo/opd/index', [
            'api_token' => JwtService::generateToken(),
            'external_api_url' => env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800')
        ]);
    }

    public function ipd(Request $request)
    {
        // หน้าแสดงตึกผู้ป่วยใน (?ward=XX) ต้องเป็นเจ้าหน้าที่ที่เข้าสู่ระบบแล้วเท่านั้น
        if ($request->filled('ward')) {
            if (!auth()->check()) {
                return redirect()->guest(route('login'));
            }
            if (!in_array(auth()->user()->role, ['admin', 'head', 'user'], true)) {
                return redirect()->route('hosinfo.ipd')->with('error', 'เฉพาะเจ้าหน้าที่ที่ได้รับสิทธิ์เท่านั้นที่สามารถเข้าดูข้อมูลตึกผู้ป่วยในได้');
            }
        }

        return Inertia::render('hosinfo/ipd/index', [
            'api_token' => JwtService::generateToken(),
            'external_api_url' => env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800')
        ]);
    }

    public function refer()
    {
        return Inertia::render('hosinfo/refer/index', [
            'api_token' => JwtService::generateToken(),
            'external_api_url' => env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800')
        ]);
    }

    public function dent()
    {
        return Inertia::render('hosinfo/dent/index', [
            'api_token' => JwtService::generateToken(),
            'external_api_url' => env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800')
        ]);
    }

    public function ppt()
    {
        return Inertia::render('hosinfo/ppt/index', [
            'api_token' => JwtService::generateToken(),
            'external_api_url' => env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800')
        ]);
    }

    public function er()
    {
        return Inertia::render('hosinfo/er/index', [
            'api_token' => JwtService::generateToken(),
            'external_api_url' => env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800')
        ]);
    }

    public function or()
    {
        return Inertia::render('hosinfo/or/index', [
            'api_token' => JwtService::generateToken(),
            'external_api_url' => env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800')
        ]);
    }

    public function cd()
    {
        return Inertia::render('hosinfo/cd/index', [
            'api_token' => JwtService::generateToken(),
            'external_api_url' => env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800')
        ]);
    }

    public function ncd()
    {
        return Inertia::render('hosinfo/ncd/index', [
            'api_token' => JwtService::generateToken(),
            'external_api_url' => env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800')
        ]);
    }

    public function pts()
    {
        return Inertia::render('hosinfo/pts/index', [
            'api_token' => JwtService::generateToken(),
            'external_api_url' => env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800')
        ]);
    }

    public function xray()
    {
        return Inertia::render('hosinfo/xray/index', [
            'api_token' => JwtService::generateToken(),
            'external_api_url' => env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800')
        ]);
    }

    public function lab()
    {
        return Inertia::render('hosinfo/lab/index', [
            'api_token' => JwtService::generateToken(),
            'external_api_url' => env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800')
        ]);
    }

    public function pcc()
    {
        return Inertia::render('hosinfo/pcc/index', [
            'api_token' => JwtService::generateToken(),
            'external_api_url' => env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800')
        ]);
    }

    public function drug()
    {
        return Inertia::render('hosinfo/drug/index', [
            'api_token' => JwtService::generateToken(),
            'external_api_url' => env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800')
        ]);
    }

    public function psy()
    {
        return Inertia::render('hosinfo/psy/index', [
            'api_token' => JwtService::generateToken(),
            'external_api_url' => env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800')
        ]);
    }

    public function lastUpdate()
    {
        $updates = DB::select("
            SELECT c.*, COALESCE(u.m_namefull, c.sysuser) AS fullname, u.user_picture 
            FROM mis40db.sys_update c 
            LEFT JOIN mis40db.mis_user u ON u.m_login = c.sysuser 
            ORDER BY c.id DESC
        ");

        return Inertia::render('hosinfo/last-update/index', [
            'updates' => $updates,
            'api_token' => JwtService::generateToken(),
            'external_api_url' => env('VITE_EXTERNAL_API_URL', 'http://127.0.0.1:8800')
        ]);
    }
}
