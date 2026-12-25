<?php

namespace App\Jobs;

use App\Services\LineOaMessagingService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

class SendMediaJobLineNotificationJob implements ShouldQueue
{
    use Queueable;

    public int $tries = 2;

    public function __construct(
        public int $jobId,
        public string $eventType,
        public ?string $extraNote = null
    ) {}

    public function handle(LineOaMessagingService $lineService): void
    {
        $lineService->notifyJobEvent($this->jobId, $this->eventType, $this->extraNote);
    }
}
