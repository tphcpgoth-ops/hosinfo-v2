<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class IpdMonitorSetting extends Model
{
    protected $fillable = [
        'ward_code',
        'refresh_interval_sec',
        'theme_mode',
        'sound_enabled',
        'sort_critical_first',
        'show_empty_beds',
        'privacy_mask_name',
        'grid_density',
        'auto_rotate_sec',
        'line_notify_enabled',
        'line_notify_department_ids',
        'line_notify_user_ids',
        'line_cooldown_minutes',
        'updated_by',
    ];

    protected $casts = [
        'refresh_interval_sec' => 'integer',
        'sound_enabled' => 'boolean',
        'sort_critical_first' => 'boolean',
        'show_empty_beds' => 'boolean',
        'privacy_mask_name' => 'boolean',
        'auto_rotate_sec' => 'integer',
        'line_notify_enabled' => 'boolean',
        'line_notify_department_ids' => 'array',
        'line_notify_user_ids' => 'array',
        'line_cooldown_minutes' => 'integer',
    ];
}
