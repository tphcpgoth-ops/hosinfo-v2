<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ReplicateMonitorSetting extends Model
{
    protected $fillable = ['key', 'value'];

    private static ?array $cachedAll = null;

    public static function getAllMap(): array
    {
        if (self::$cachedAll === null) {
            try {
                self::$cachedAll = self::query()->pluck('value', 'key')->toArray();
            } catch (\Exception $e) {
                self::$cachedAll = [];
            }
        }
        return self::$cachedAll;
    }

    public static function getValue(string $key, mixed $default = null): mixed
    {
        $map = self::getAllMap();
        return array_key_exists($key, $map) ? $map[$key] : $default;
    }

    public static function setMany(array $pairs): void
    {
        foreach ($pairs as $k => $v) {
            self::updateOrCreate(
                ['key' => (string) $k],
                ['value' => is_array($v) ? json_encode($v, JSON_UNESCAPED_UNICODE) : (string) ($v ?? '')]
            );
        }
        self::$cachedAll = null;
    }

    public static function getIntArray(string $key): array
    {
        $raw = self::getValue($key, '[]');
        $arr = is_string($raw) ? json_decode($raw, true) : $raw;
        return is_array($arr) ? array_values(array_map('intval', $arr)) : [];
    }
}
