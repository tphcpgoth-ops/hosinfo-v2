<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// ตรวจสอบสถานะการสำรองข้อมูล HOSxP (10.10.10.10 vs 10.10.10.20) อัตโนมัติทุก 2 นาที
Schedule::command('replicate:check --mode=today')
    ->everyTwoMinutes()
    ->withoutOverlapping();
