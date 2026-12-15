<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class AttendanceAppealVerification extends Model
{
    use HasUuids;

    protected $fillable = [
        'class_session_id',
        'student_id',
        'check_in_challenge_id',
        'token_hash',
        'reason',
        'expires_at',
        'used_at',
    ];

    protected $casts = ['expires_at' => 'datetime', 'used_at' => 'datetime'];
}
