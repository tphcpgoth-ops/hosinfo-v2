<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MediaCategory extends Model
{
    protected $fillable = [
        'code',
        'name',
        'description',
        'work_mode',
        'default_sla_days',
        'icon',
        'color',
        'sort_order',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
            'default_sla_days' => 'integer',
            'sort_order' => 'integer',
        ];
    }

    public function jobs()
    {
        return $this->hasMany(MediaJobRequest::class, 'category_id');
    }
}
