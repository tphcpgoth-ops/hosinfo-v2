<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MediaLineNotification extends Model
{
    protected $fillable = [
        'job_id',
        'recipient_user_id',
        'target_type',
        'target_line_id',
        'event_type',
        'message_summary',
        'status',
        'error_message',
    ];

    public function job()
    {
        return $this->belongsTo(MediaJobRequest::class, 'job_id');
    }

    public function recipient()
    {
        return $this->belongsTo(User::class, 'recipient_user_id');
    }
}
