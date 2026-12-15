<?php
namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class AuthController extends Controller
{
    public function login(Request $request)
    {
        $request->validate([
            'email' => 'required|email',
            'password' => 'required'
        ]);

        $user = User::with('department')->where('email', $request->email)->first();

        if (!$user || !Hash::check($request->password, $user->password)) {
            return response()->json(['message' => 'Invalid credentials'], 401);
        }

        if ($user->status !== 'ACTIVE') {
            return response()->json(['message' => 'Account is inactive'], 403);
        }

        $token = $user->createToken('auth_token')->plainTextToken;

        return response()->json([
            'access_token' => $token,
            'token_type' => 'Bearer',
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'role' => $user->role,
                'preferences' => $user->preferences,
                'department' => $user->department ? $user->department->name : null,
            ]
        ]);
    }

    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()->delete();
        return response()->json(['message' => 'Successfully logged out']);
    }

    public function me(Request $request)
    {
        return response()->json($request->user()->load('department'));
    }

    public function updatePreferences(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'default_radius' => 'required|integer|min:10|max:500',
            'default_qr_ttl' => 'required|integer|min:10|max:60',
            'require_location' => 'sometimes|boolean',
        ]);

        $user = $request->user();
        $existingPrefs = is_array($user->preferences) ? $user->preferences : [];
        $user->update([
            'name' => trim($validated['name']),
            'preferences' => [
                'default_radius' => (int) $validated['default_radius'],
                'default_qr_ttl' => (int) $validated['default_qr_ttl'],
                'require_location' => array_key_exists('require_location', $validated)
                    ? (bool) $validated['require_location']
                    : (bool) ($existingPrefs['require_location'] ?? true),
            ],
        ]);

        return response()->json([
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role,
            'preferences' => $user->preferences,
        ]);
    }

    public function updateEmail(Request $request)
    {
        if ($request->user()->role === 'STUDENT') {
            return response()->json(['message' => 'Student portal email addresses are tied to the enrolled student record. Contact your department administrator to update it.'], 403);
        }
        $request->merge([
            'email' => strtolower(trim((string) $request->input('email'))),
        ]);

        $user = $request->user();

        $validated = $request->validate([
            'email' => [
                'required',
                'email',
                'max:255',
                Rule::unique('users', 'email')->ignore($user->id),
            ],
            'current_password' => ['required', 'string'],
        ]);

        if (!Hash::check($validated['current_password'], $user->password)) {
            return response()->json([
                'message' => 'The current password is incorrect.',
                'errors' => [
                    'current_password' => ['The current password is incorrect.'],
                ],
            ], 422);
        }

        $emailTaken = User::whereRaw('LOWER(email) = ?', [$validated['email']])
            ->whereKeyNot($user->id)
            ->exists();
        if ($emailTaken) {
            return response()->json([
                'message' => 'The email has already been taken.',
                'errors' => [
                    'email' => ['The email has already been taken.'],
                ],
            ], 422);
        }

        if ($user->email !== $validated['email']) {
            $user->forceFill([
                'email' => $validated['email'],
                'email_verified_at' => null,
            ])->save();
        }

        return response()->json([
            'message' => 'Email address updated successfully.',
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'role' => $user->role,
            ],
        ]);
    }

    public function updatePassword(Request $request)
    {
        $validated = $request->validate([
            'current_password' => ['required', 'string'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $user = $request->user();

        if (!Hash::check($validated['current_password'], $user->password)) {
            return response()->json([
                'message' => 'The current password is incorrect.',
                'errors' => [
                    'current_password' => ['The current password is incorrect.'],
                ],
            ], 422);
        }

        $user->forceFill([
            'password' => Hash::make($validated['password']),
        ])->setRememberToken(Str::random(60));
        $user->save();

        $currentTokenId = $user->currentAccessToken()?->id;
        $user->tokens()
            ->when($currentTokenId, fn ($query) => $query->whereKeyNot($currentTokenId))
            ->delete();

        return response()->json([
            'message' => 'Your password has been updated.',
        ]);
    }

    public function forgotPassword(Request $request)
    {
        $request->validate([
            'email' => ['required', 'email'],
        ]);

        $email = strtolower(trim((string) $request->input('email')));
        $user = User::whereRaw('LOWER(email) = ?', [$email])->first();

        if ($user && $user->status === 'ACTIVE') {
            Password::broker()->sendResetLink(['email' => $user->email]);
        }

        return response()->json([
            'message' => 'If an account exists for that email address, a password reset link and token have been sent.',
        ]);
    }

    public function resetPassword(Request $request)
    {
        $validated = $request->validate([
            'token' => ['required', 'string'],
            'email' => ['required', 'email'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $email = strtolower(trim((string) $validated['email']));
        $user = User::whereRaw('LOWER(email) = ?', [$email])->first();

        if ($user && $user->status !== 'ACTIVE') {
            return response()->json(['message' => 'Account is inactive'], 403);
        }

        $status = Password::broker()->reset(
            [
                'email' => $user ? $user->email : $email,
                'token' => trim($validated['token']),
                'password' => $validated['password'],
                'password_confirmation' => (string) $request->input('password_confirmation'),
            ],
            function (User $resetUser, string $password): void {
                $resetUser->forceFill([
                    'password' => Hash::make($password),
                ])->setRememberToken(Str::random(60));
                $resetUser->save();
                $resetUser->tokens()->delete();

                event(new PasswordReset($resetUser));
            }
        );

        if ($status === Password::PASSWORD_RESET) {
            return response()->json([
                'message' => 'Your password has been reset. You can now sign in with your new password.',
            ]);
        }

        return response()->json([
            'message' => __($status),
            'errors' => [
                'token' => [__($status)],
            ],
        ], 422);
    }
}
