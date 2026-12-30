<?php

namespace App\Console\Commands;

use App\Http\Controllers\ReplicateMonitorController;
use App\Services\LineOaMessagingService;
use Illuminate\Console\Command;

class CheckReplicateStatusCommand extends Command
{
    protected $signature = 'replicate:check {--mode=today : today หรือ full}';

    protected $description = 'ตรวจสอบสถานะการซิงค์ฐานข้อมูล HOSxP ระหว่างเครื่องหลัก (10.10.10.10) และเครื่องสำรอง (10.10.10.20) พร้อมส่งแจ้งเตือน LINE OA หากผิดปกติ';

    public function handle(
        ReplicateMonitorController $controller,
        LineOaMessagingService $lineService
    ): int {
        $mode = $this->option('mode') === 'full' ? 'full' : 'today';
        $res = $controller->pullAndEvaluateSnapshot($mode, true, $lineService);

        $status = $res['overall_status'] ?? 'OFFLINE';
        $msg = $res['overall_message'] ?? '-';

        if ($status === 'OK') {
            $this->info("[{$status}] {$msg}");
            return self::SUCCESS;
        }

        $this->warn("[{$status}] {$msg}");
        return self::SUCCESS;
    }
}
