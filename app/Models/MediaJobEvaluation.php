<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MediaJobEvaluation extends Model
{
    protected $fillable = [
        'job_id',
        'evaluator_id',
        'rating_speed',
        'rating_quality',
        'rating_service',
        'overall_rating',
        'comment',
    ];

    protected function casts(): array
    {
        return [
            'rating_speed' => 'integer',
            'rating_quality' => 'integer',
            'rating_service' => 'integer',
            'overall_rating' => 'float',
        ];
    }

    public function evaluator()
    {
        return $this->belongsTo(User::class, 'evaluator_id');
    }
}
