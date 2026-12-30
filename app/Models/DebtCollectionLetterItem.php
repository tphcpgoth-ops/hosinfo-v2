<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DebtCollectionLetterItem extends Model
{
    protected $fillable = [
        'letter_id',
        'source_type',
        'arrear_id',
        'vn',
        'an',
        'patient_type',
        'service_date',
        'discharge_date',
        'pttype_code',
        'pttype_name',
        'total_income',
        'paid_amount',
        'debt_amount',
        'expense_breakdown',
        'is_cleared_in_hosxp',
        'hosxp_rcpt_no',
        'last_checked_at',
    ];

    protected function casts(): array
    {
        return [
            'service_date' => 'date:Y-m-d',
            'discharge_date' => 'date:Y-m-d',
            'total_income' => 'float',
            'paid_amount' => 'float',
            'debt_amount' => 'float',
            'expense_breakdown' => 'array',
            'is_cleared_in_hosxp' => 'boolean',
            'last_checked_at' => 'datetime',
        ];
    }

    public function letter(): BelongsTo
    {
        return $this->belongsTo(DebtCollectionLetter::class, 'letter_id');
    }
}
