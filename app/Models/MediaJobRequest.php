<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MediaJobRequest extends Model
{
    protected $fillable = [
        'job_number',
        'requester_id',
        'department_id',
        'contact_phone',
        'category_id',
        'title',
        'description',
        'spec_details',
        'requested_urgency',
        'approved_urgency',
        'urgency_reason',
        'due_date',
        'event_start_at',
        'event_end_at',
        'location',
        'status',
        'queue_order',
        'assigned_to',
        'staff_note',
        'revision_count',
        'accepted_by_staff_at',
        'started_at',
        'first_delivered_at',
        'last_delivered_at',
        'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'spec_details' => 'array',
            'due_date' => 'date:Y-m-d',
            'event_start_at' => 'datetime',
            'event_end_at' => 'datetime',
            'accepted_by_staff_at' => 'datetime',
            'started_at' => 'datetime',
            'first_delivered_at' => 'datetime',
            'last_delivered_at' => 'datetime',
            'completed_at' => 'datetime',
            'queue_order' => 'integer',
            'revision_count' => 'integer',
        ];
    }

    public function requester()
    {
        return $this->belongsTo(User::class, 'requester_id');
    }

    public function department()
    {
        return $this->belongsTo(Department::class, 'department_id');
    }

    public function category()
    {
        return $this->belongsTo(MediaCategory::class, 'category_id');
    }

    public function assignee()
    {
        return $this->belongsTo(User::class, 'assigned_to');
    }

    public function attachments()
    {
        return $this->hasMany(MediaJobAttachment::class, 'job_id');
    }

    public function logs()
    {
        return $this->hasMany(MediaJobLog::class, 'job_id')->orderByDesc('id');
    }

    public function evaluation()
    {
        return $this->hasOne(MediaJobEvaluation::class, 'job_id');
    }

    public function lineNotifications()
    {
        return $this->hasMany(MediaLineNotification::class, 'job_id')->orderByDesc('id');
    }

    /**
     * ความเร่งด่วนที่มีผลบังคับใช้จริง
     */
    public function getEffectiveUrgencyAttribute(): string
    {
        return $this->approved_urgency ?: ($this->requested_urgency ?: 'normal');
    }
}
