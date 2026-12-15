<?php

namespace App\Services;

use App\Models\GuardianVerificationCode;
use App\Models\StudentGuardian;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;

class GuardianVerificationService
{
    public function sendCode(StudentGuardian $guardian): void
    {
        $code = (string) random_int(100000, 999999);
        $challenge = DB::transaction(function () use ($guardian, $code) {
            GuardianVerificationCode::where('email', $guardian->email)
                ->where('phone', $guardian->phone)
                ->whereNull('used_at')
                ->update(['used_at' => now()]);

            return GuardianVerificationCode::create([
                'email' => $guardian->email,
                'phone' => $guardian->phone,
                'code_hash' => hash_hmac('sha256', $code, (string) config('app.key')),
                'expires_at' => now()->addMinutes(10),
            ]);
        });

        $activationUrl = rtrim((string) config('services.countme.frontend_url'), '/')
            . '/parent/activate?email=' . urlencode($guardian->email)
            . '&phone=' . urlencode($guardian->phone);

        try {
            Mail::raw(
                "Hello {$guardian->name},\n\n"
                    . "Your CountMe parent portal verification code is: {$code}\n\n"
                    . "Enter this 6-digit code at {$activationUrl} (expires in 10 minutes) to activate your parent portal account.\n\n"
                    . "Do not share this code. If you did not expect this message, contact your student's department.",
                function ($message) use ($guardian): void {
                    $message->to($guardian->email)->subject('CountMe parent verification code');
                },
            );
        } catch (\Throwable $exception) {
            $challenge->update(['used_at' => now()]);
            throw $exception;
        }
    }

    /**
     * @return User|string Returns a parent account or a stable failure status.
     */
    public function verify(
        string $email,
        string $phone,
        string $code,
        ?string $password,
        bool $smsOptIn,
    ): User|string {
        return DB::transaction(function () use ($email, $phone, $code, $password, $smsOptIn) {
            $challenge = GuardianVerificationCode::where('email', $email)
                ->where('phone', $phone)
                ->whereNull('used_at')
                ->where('expires_at', '>', now())
                ->where('attempts', '<', 5)
                ->latest()
                ->lockForUpdate()
                ->first();

            if (!$challenge) {
                return 'INVALID_CODE';
            }

            $expectedHash = hash_hmac('sha256', $code, (string) config('app.key'));
            if (!hash_equals($challenge->code_hash, $expectedHash)) {
                $challenge->increment('attempts');
                return 'INVALID_CODE';
            }

            $guardians = StudentGuardian::where('email', $email)
                ->where('phone', $phone)
                ->whereNull('parent_user_id')
                ->whereNull('verified_at')
                ->lockForUpdate()
                ->get();
            if ($guardians->isEmpty()) {
                return 'NO_PENDING_LINK';
            }

            $user = User::where('email', $email)->first();
            if ($user && $user->role !== 'PARENT') {
                return 'EMAIL_IN_USE';
            }
            if (!$user && !$password) {
                return 'PASSWORD_REQUIRED';
            }

            $user ??= User::create([
                'name' => $guardians->first()->name,
                'email' => $email,
                'password' => Hash::make($password),
                'role' => 'PARENT',
                'status' => 'ACTIVE',
            ]);

            if ($user->status !== 'ACTIVE') {
                return 'ACCOUNT_INACTIVE';
            }

            StudentGuardian::whereIn('id', $guardians->pluck('id'))->update([
                'parent_user_id' => $user->id,
                'verified_at' => now(),
                'sms_notifications_enabled' => $smsOptIn,
                'email_notifications_enabled' => true,
            ]);
            $challenge->update(['used_at' => now()]);

            return $user;
        });
    }
}
