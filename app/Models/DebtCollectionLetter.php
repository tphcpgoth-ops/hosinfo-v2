<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class DebtCollectionLetter extends Model
{
    protected $fillable = [
        'letter_ref_no',
        'official_doc_no',
        'issue_date',
        'due_date',
        'followup_round',
        'previous_letter_id',
        'hn',
        'cid',
        'patient_name',
        'recipient_name',
        'recipient_address',
        'postal_code',
        'patient_phone',
        'total_debt_amount',
        'qr_mode',
        'qr_ref1',
        'qr_ref2',
        'qr_payload',
        'header_emblem_type',
        'custom_subject',
        'custom_body',
        'signer_name',
        'signer_position',
        'signer_acting_for',
        'status',
        'postal_tracking_no',
        'sent_post_date',
        'paid_at',
        'paid_amount',
        'hosxp_rcpt_no',
        'note',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'issue_date' => 'date:Y-m-d',
            'due_date' => 'date:Y-m-d',
            'sent_post_date' => 'date:Y-m-d',
            'paid_at' => 'datetime',
            'total_debt_amount' => 'float',
            'paid_amount' => 'float',
            'followup_round' => 'integer',
        ];
    }

    public function items(): HasMany
    {
        return $this->hasMany(DebtCollectionLetterItem::class, 'letter_id');
    }

    public function previousLetter(): BelongsTo
    {
        return $this->belongsTo(self::class, 'previous_letter_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
