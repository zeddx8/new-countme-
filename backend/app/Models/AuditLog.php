<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Auth;

class AuditLog extends Model
{
    use HasUuids;

    public $timestamps = false;
    protected $fillable = ['actor_id', 'action', 'target_type', 'target_id', 'ip_address', 'metadata', 'created_at'];

    protected function casts(): array
    {
        return ['metadata' => 'array', 'created_at' => 'datetime'];
    }

    public function actor()
    {
        return $this->belongsTo(User::class, 'actor_id');
    }

    public static function record(string $action, ?string $targetType = null, ?string $targetId = null, array $metadata = [], ?string $ip = null): void
    {
        self::create([
            'actor_id' => Auth::id(),
            'action' => $action,
            'target_type' => $targetType,
            'target_id' => $targetId,
            'ip_address' => $ip,
            'metadata' => $metadata,
            'created_at' => now(),
        ]);
    }
}
