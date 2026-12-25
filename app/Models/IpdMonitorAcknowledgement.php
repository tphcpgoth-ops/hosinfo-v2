<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class IpdMonitorAcknowledgement extends Model
{
    protected $fillable = [
        'ward_code',
        'an',
        'bedno',
        'rule_id',
        'action_type',
        'alert_signature',
        'note',
        'actor_id',
        'expires_at',
    ];

    protected $casts = [
        'expires_at' => 'datetime',
    ];
}
