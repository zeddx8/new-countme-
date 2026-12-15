<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AttendanceCheckInChallenge extends Model
{
    use HasUuids;

    protected $fillable = ['class_session_id', 'token_hash', 'expires_at', 'used_at', 'liveness_sequence'];
    protected $casts = [
        'expires_at' => 'datetime',
        'used_at' => 'datetime',
        'liveness_sequence' => 'array',
    ];

    public function session(): BelongsTo
    {
        return $this->belongsTo(ClassSession::class, 'class_session_id');
    }
}
