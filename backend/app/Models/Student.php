<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Student extends Model
{
    use HasUuids;
    protected $fillable = ['index_number', 'name', 'email', 'level', 'department_id'];
    protected $hidden = ['face_image_ciphertext', 'attendance_device_hash'];
    protected function casts(): array
    {
        return [
            'face_enrolled_at' => 'datetime',
            'face_consent_at' => 'datetime',
        ];
    }

    public function enrollments(): HasMany
    {
        return $this->hasMany(Enrollment::class);
    }

    public function faceEnrollmentTokens(): HasMany
    {
        return $this->hasMany(StudentFaceEnrollmentToken::class);
    }

    public function faceVerifications(): HasMany
    {
        return $this->hasMany(AttendanceFaceVerification::class);
    }

    public function department(): BelongsTo
    {
        return $this->belongsTo(Department::class);
    }

    public function guardians(): HasMany
    {
        return $this->hasMany(StudentGuardian::class);
    }
}
