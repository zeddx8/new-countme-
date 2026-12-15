<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StudentGuardian extends Model
{
    use HasUuids;

    protected $fillable = [
        'student_id',
        'parent_user_id',
        'name',
        'email',
        'phone',
        'relationship',
        'verified_at',
        'sms_notifications_enabled',
        'email_notifications_enabled',
    ];

    protected function casts(): array
    {
        return [
            'verified_at' => 'datetime',
            'sms_notifications_enabled' => 'boolean',
            'email_notifications_enabled' => 'boolean',
        ];
    }

    public function student(): BelongsTo
    {
        return $this->belongsTo(Student::class);
    }

    public function parent(): BelongsTo
    {
        return $this->belongsTo(User::class, 'parent_user_id');
    }
}
