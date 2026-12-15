<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\StudentGuardian;
use App\Models\User;
use App\Support\PhoneNumber;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ParentPhoneLoginController extends Controller
{
    public function login(Request $request)
    {
        if (!app()->environment(['local', 'testing'])) {
            return response()->json(['message' => 'Phone-only parent access is available only in local development.'], 404);
        }

        $validated = $request->validate([
            'phone' => ['required', 'string', 'max:15', 'regex:/^[0-9]{9,15}$/'],
        ]);
        $submittedDigits = preg_replace('/\D+/', '', $validated['phone']) ?? '';
        $phone = PhoneNumber::normalize($validated['phone']);

        $user = DB::transaction(function () use ($phone, $submittedDigits) {
            $guardians = StudentGuardian::whereIn('phone', array_unique([$phone, $submittedDigits]))
                ->lockForUpdate()
                ->get();
            if ($guardians->isEmpty()) {
                return null;
            }

            $linkedUsers = User::whereIn(
                'id',
                $guardians->pluck('parent_user_id')->filter()->unique(),
            )->get();
            if ($linkedUsers->contains(fn (User $linkedUser) => $linkedUser->role !== 'PARENT')) {
                return 'INVALID_LINK';
            }
            if ($linkedUsers->contains(fn (User $linkedUser) => $linkedUser->status !== 'ACTIVE')) {
                return 'INACTIVE';
            }
            if ($linkedUsers->count() > 1) {
                return 'AMBIGUOUS_LINK';
            }

            $user = $linkedUsers->first();
            if (!$user) {
                $user = User::create([
                    'name' => $guardians->first()->name,
                    'email' => 'parent-phone-' . hash('sha256', $phone) . '@countme.local',
                    'password' => bin2hex(random_bytes(32)),
                    'role' => 'PARENT',
                    'status' => 'ACTIVE',
                ]);
            }

            StudentGuardian::whereIn('id', $guardians->pluck('id'))->update([
                'parent_user_id' => $user->id,
                'verified_at' => now(),
            ]);

            return $user;
        });

        if (!$user instanceof User) {
            $message = match ($user) {
                'INACTIVE' => ['Parent account is inactive. Please contact your department.', 403],
                'INVALID_LINK' => ['This phone number is linked to a non-parent account. Please contact your department.', 409],
                'AMBIGUOUS_LINK' => ['This phone number is linked to multiple parent accounts. Please contact your department.', 409],
                default => ['No student guardian record was found for this phone number.', 401],
            };

            return response()->json(['message' => $message[0]], $message[1]);
        }

        $token = $user->createToken('parent_phone_only_local')->plainTextToken;

        return response()->json([
            'access_token' => $token,
            'token_type' => 'Bearer',
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'role' => $user->role,
            ],
        ]);
    }
}
