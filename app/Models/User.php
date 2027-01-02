<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

class User extends Authenticatable
{
    /** @use HasFactory<\Database\Factories\UserFactory> */
    use HasFactory, Notifiable;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'email',
        'avatar',
        'signature_image',
        'password',
        'role',
        'department_id',
        'phone',
        'thaid_id',
        'pid',
        'moph_id',
        'is_active',
        'line_user_id',
        'line_display_name',
        'line_picture_url',
        'line_linked_at',
        'line_link_code',
        'line_link_expires_at',
    ];

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password',
        'remember_token',
        'line_link_code',
    ];

    /**
     * Append computed URLs for frontend & printable documents.
     *
     * @var list<string>
     */
    protected $appends = [
        'signature_url',
    ];

    public function getSignatureUrlAttribute(): ?string
    {
        if (empty($this->signature_image)) {
            return null;
        }
        return '/storage/' . ltrim($this->signature_image, '/');
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'line_linked_at' => 'datetime',
            'line_link_expires_at' => 'datetime',
        ];
    }

    /**
     * ตรวจสอบว่าเป็นเจ้าหน้าที่รับงานโสตศิลป์หรือผู้ดูแลระบบหรือไม่
     */
    public function isMediaStaff(): bool
    {
        if ($this->role === 'admin') {
            return true;
        }
        $staffDeptIds = \App\Models\MediaSetting::getStaffDepartmentIds();
        return $this->department_id && in_array((int) $this->department_id, $staffDeptIds, true);
    }

    /**
     * ตรวจสอบว่าเป็นผู้มีสิทธิ์ใช้งานระบบติดตามหนี้ค้างชำระ (Admin หรือเจ้าหน้าที่การเงิน/ประกันสุขภาพที่กำหนด)
     */
    public function isDebtStaff(): bool
    {
        if ($this->role === 'admin') {
            return true;
        }
        $allowedUserIds = \App\Models\DebtCollectionSetting::getAllowedUserIds();
        if (in_array((int) $this->id, $allowedUserIds, true)) {
            return true;
        }
        $allowedDeptIds = \App\Models\DebtCollectionSetting::getAllowedDepartmentIds();
        return $this->department_id && in_array((int) $this->department_id, $allowedDeptIds, true);
    }

    /**
     * ตรวจสอบสิทธิ์เข้าใช้งานหน้า HOSxP Replicate Server Monitor (Admin หรือกลุ่มงานสุขภาพดิจิทัลที่กำหนด)
     */
    public function isReplicateMonitorStaff(): bool
    {
        if ($this->role === 'admin') {
            return true;
        }
        $allowedUsers = \App\Models\ReplicateMonitorSetting::getIntArray('allowed_user_ids');
        if (in_array((int) $this->id, $allowedUsers, true)) {
            return true;
        }
        $allowedDepts = \App\Models\ReplicateMonitorSetting::getIntArray('allowed_department_ids');
        return $this->department_id && in_array((int) $this->department_id, $allowedDepts, true);
    }

    /**
     * Relationship: User belongs to a Department
     */
    public function department()
    {
        return $this->belongsTo(Department::class, 'department_id');
    }
}
