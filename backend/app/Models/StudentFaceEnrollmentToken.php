<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StudentFaceEnrollmentToken extends Model
{
    use HasUuids;

    protected $fillable = ['student_id', 'created_by', 'token_hash', 'expires_at', 'used_at', 'liveness_sequence'];
    protected $casts = [
        'expires_at' => 'datetime',
        'used_at' => 'datetime',
        'liveness_sequence' => 'array',
    ];

    public function student(): BelongsTo
    {
        return $this->belongsTo(Student::class);
    }
}
