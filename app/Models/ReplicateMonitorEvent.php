<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ReplicateMonitorEvent extends Model
{
    protected $fillable = [
        'event_type',
        'overall_status',
        'ovst_diff',
        'max_abs_diff',
        'summary_message',
        'line_sent_count',
        'details',
    ];

    protected function casts(): array
    {
        return [
            'ovst_diff' => 'integer',
            'max_abs_diff' => 'integer',
            'line_sent_count' => 'integer',
            'details' => 'array',
        ];
    }
}
