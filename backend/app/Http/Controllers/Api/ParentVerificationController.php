<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\StudentGuardian;
use App\Models\User;
use App\Services\GuardianVerificationService;
use App\Support\PhoneNumber;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

class ParentVerificationController extends Controller
{
    public function sendCode(Request $request, GuardianVerificationService $verification)
    {
        $validated = $request->validate([
            'email' => 'required|email|max:255',
            'phone' => ['required', 'string', 'max:15', 'regex:/^[0-9]{9,15}$/'],
        ]);
        $email = strtolower(trim($validated['email']));
        $phone = PhoneNumber::normalize($validated['phone']);

        $guardian = StudentGuardian::where('email', $email)
            ->where('phone', $phone)
            ->whereNull('parent_user_id')
            ->whereNull('verified_at')
            ->first();

        if (!$guardian) {
            return response()->json([
                'message' => 'If these contact details match a pending guardian link, a verification code will be sent to that email address.',
            ], 202);
        }

        try {
            $verification->sendCode($guardian);
        } catch (\Throwable $exception) {
            Log::error('Parent verification email could not be sent.', [
                'guardian_id' => $guardian->id,
                'message' => $exception->getMessage(),
            ]);

            return response()->json([
                'message' => 'Could not send the verification email. Please try again later or contact your department.',
            ], 503);
        }

        return response()->json([
            'message' => 'A verification code has been sent to the email address on file.',
        ], 202);
    }

    public function complete(Request $request, GuardianVerificationService $verification)
    {
        $validated = $request->validate([
            'email' => 'required|email|max:255',
            'phone' => ['required', 'string', 'max:15', 'regex:/^[0-9]{9,15}$/'],
            'code' => 'required|digits:6',
            'password' => 'nullable|string|min:8|max:255',
            'sms_opt_in' => 'sometimes|boolean',
        ]);
        $email = strtolower(trim($validated['email']));
        $phone = PhoneNumber::normalize($validated['phone']);
        $result = $verification->verify(
            $email,
            $phone,
            $validated['code'],
            $validated['password'] ?? null,
            (bool) ($validated['sms_opt_in'] ?? false),
        );

        if ($result === 'INVALID_CODE') {
            return response()->json(['message' => 'The verification code is invalid, expired, or has reached its attempt limit.'], 422);
        }
        if ($result === 'NO_PENDING_LINK') {
            return response()->json(['message' => 'No pending guardian link was found for these contact details.'], 404);
        }
        if ($result === 'EMAIL_IN_USE') {
            return response()->json(['message' => 'This email belongs to a non-parent account and cannot be linked as a parent.'], 409);
        }
        if ($result === 'PASSWORD_REQUIRED') {
            return response()->json(['message' => 'Choose a password with at least 8 characters to create your parent account.'], 422);
        }
        if ($result === 'ACCOUNT_INACTIVE') {
            return response()->json(['message' => 'This parent account is inactive. Please contact your department.'], 403);
        }

        if (!$result instanceof User) {
            return response()->json(['message' => 'Parent account verification failed. Please try again.'], 500);
        }

        $token = $result->createToken('parent_portal')->plainTextToken;
        return response()->json([
            'access_token' => $token,
            'token_type' => 'Bearer',
            'user' => [
                'id' => $result->id,
                'name' => $result->name,
                'email' => $result->email,
                'role' => $result->role,
            ],
        ]);
    }
}
