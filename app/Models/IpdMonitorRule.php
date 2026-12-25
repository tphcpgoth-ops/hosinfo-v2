<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class IpdMonitorRule extends Model
{
    protected $fillable = [
        'ward_code',
        'category',
        'rule_name',
        'target_field',
        'lab_item_query',
        'operator',
        'threshold_min',
        'threshold_max',
        'keyword_text',
        'severity',
        'badge_label',
        'badge_icon',
        'play_sound',
        'notify_line',
        'is_active',
        'sort_order',
        'created_by',
    ];

    protected $casts = [
        'threshold_min' => 'float',
        'threshold_max' => 'float',
        'play_sound' => 'boolean',
        'notify_line' => 'boolean',
        'is_active' => 'boolean',
        'sort_order' => 'integer',
    ];
}
