<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class DischargeFollowup extends Model
{
    use HasFactory;

    protected $fillable = [
        'patient_name',
        'hn',
        'an',
        'age',
        'ward_department',
        'diagnosis',
        'admit_reason',
        'admit_date',
        'discharge_date',
        'los_days',
        'phone',
        'risk_level',
        'call_date',
        'call_time',
        'call_attempt',
        'informant',
        'contact_result',
        'repeat_call_date',
        'contact_result_other',
        'overall_symptom',
        'medication_use',
        'self_care',
        'appointment_adherence',
        'summary_result',
        'problem_found_detail',
        'actions_taken',
        'action_other_detail',
        'resolution_detail',
        'resolution_status',
        'responsible_person',
        'next_followup_date',
        'quality_center_referral',
        'referral_issue',
        'referral_date',
        'referral_time',
        'information_receiver',
        'receive_status',
        'quality_followup_result',
        'recorder_name',
        'recorder_position_department',
        'created_by',
        'updated_by',
    ];

    protected function casts(): array
    {
        return [
            'actions_taken' => 'array',
            'admit_date' => 'date:Y-m-d',
            'discharge_date' => 'date:Y-m-d',
            'call_date' => 'date:Y-m-d',
            'repeat_call_date' => 'date:Y-m-d',
            'next_followup_date' => 'date:Y-m-d',
            'referral_date' => 'date:Y-m-d',
        ];
    }

    public function creator()
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function updater()
    {
        return $this->belongsTo(User::class, 'updated_by');
    }
}
