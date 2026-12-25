<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MediaJobAttachment extends Model
{
    protected $fillable = [
        'job_id',
        'attachment_type',
        'revision_round',
        'file_name',
        'file_path_or_url',
        'file_size',
        'mime_type',
        'uploaded_by',
    ];

    protected function casts(): array
    {
        return [
            'revision_round' => 'integer',
            'file_size' => 'integer',
        ];
    }

    public function uploader()
    {
        return $this->belongsTo(User::class, 'uploaded_by');
    }
}
