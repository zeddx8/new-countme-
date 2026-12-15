<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Department extends Model
{
    use HasUuids, SoftDeletes;
    protected $fillable = ['name', 'hod_id'];
    public function hod(): HasOne { return $this->hasOne(User::class)->where('role', 'HOD'); }
    public function courses(): HasMany { return $this->hasMany(Course::class); }
}