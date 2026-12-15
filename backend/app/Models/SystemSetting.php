<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SystemSetting extends Model
{
    protected $primaryKey = 'key';
    public $incrementing = false;
    protected $keyType = 'string';
    protected $fillable = ['key', 'value'];

    public static function getDefaults(): array
    {
        $year = (int) date('Y');
        return [
            'academic_year'    => "{$year}/" . ($year + 1),
            'semester'         => 1,
            'require_location' => true,
            'default_qr_ttl'   => 15,
            'default_radius'   => 50,
            'attendance_threshold' => 75,
        ];
    }

    public static function allWithDefaults(): array
    {
        $defaults = self::getDefaults();
        $stored = self::pluck('value', 'key')->all();

        return [
            'academic_year'    => (string) ($stored['academic_year'] ?? $defaults['academic_year']),
            'semester'         => (int) ($stored['semester'] ?? $defaults['semester']),
            'require_location' => array_key_exists('require_location', $stored)
                ? filter_var($stored['require_location'], FILTER_VALIDATE_BOOLEAN)
                : $defaults['require_location'],
            'default_qr_ttl'   => (int) ($stored['default_qr_ttl'] ?? $defaults['default_qr_ttl']),
            'default_radius'   => (int) ($stored['default_radius'] ?? $defaults['default_radius']),
            'attendance_threshold' => (int) ($stored['attendance_threshold'] ?? $defaults['attendance_threshold']),
        ];
    }
}
