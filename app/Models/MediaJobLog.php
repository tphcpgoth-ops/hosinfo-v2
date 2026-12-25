<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MediaJobLog extends Model
{
    protected $fillable = [
        'job_id',
        'actor_id',
        'action',
        'from_status',
        'to_status',
        'note',
    ];

    public function actor()
    {
        return $this->belongsTo(User::class, 'actor_id');
    }
}
