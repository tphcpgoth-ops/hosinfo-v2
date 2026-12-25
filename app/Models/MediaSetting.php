<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schema;

class MediaSetting extends Model
{
    protected $fillable = ['key', 'value'];

    public static function getValue(string $key, ?string $default = null): ?string
    {
        try {
            $all = Cache::remember('media_settings_map', 300, function () {
                if (!Schema::hasTable('media_settings')) {
                    return [];
                }
                return static::pluck('value', 'key')->all();
            });
            $val = $all[$key] ?? null;
            return ($val !== null && $val !== '') ? (string) $val : $default;
        } catch (\Exception $e) {
            return $default;
        }
    }

    public static function setValues(array $pairs): void
    {
        foreach ($pairs as $key => $val) {
            static::updateOrCreate(
                ['key' => $key],
                ['value' => is_array($val) ? json_encode($val) : (string) ($val ?? '')]
            );
        }
        Cache::forget('media_settings_map');
    }

    public static function getStaffDepartmentIds(): array
    {
        $raw = static::getValue('staff_department_ids', '[705]');
        $decoded = json_decode((string) $raw, true);
        if (!is_array($decoded)) {
            return [705];
        }
        return array_values(array_unique(array_map('intval', $decoded)));
    }

    public static function getStaffNotifyUserIds(): array
    {
        $raw = static::getValue('line_oa_staff_user_ids', '[]');
        $decoded = json_decode((string) $raw, true);
        if (!is_array($decoded)) {
            return [];
        }
        return array_values(array_unique(array_map('intval', $decoded)));
    }
}
