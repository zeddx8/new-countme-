<?php

namespace Tests\Feature;

use App\Models\User;
use App\Notifications\ResetPasswordNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class PasswordResetTest extends TestCase
{
    use RefreshDatabase;

    public function test_active_user_receives_password_reset_token_notification_and_can_reset_password(): void
    {
        Notification::fake();

        $user = User::create([
            'name' => 'Lecturer User',
            'email' => 'lecturer@example.com',
            'password' => Hash::make('OldPassword123!'),
            'role' => 'LECTURER',
            'status' => 'ACTIVE',
        ]);

        $existingToken = $user->createToken('existing_session');

        $forgotResponse = $this->postJson('/api/forgot-password', [
            'email' => '  LECTURER@EXAMPLE.COM ',
        ]);

        $forgotResponse->assertOk()
            ->assertJsonStructure(['message']);

        $capturedToken = null;
        Notification::assertSentTo($user, ResetPasswordNotification::class, function (ResetPasswordNotification $notification) use ($user, &$capturedToken) {
            $capturedToken = $notification->token;
            $mail = $notification->toMail($user);
            $rendered = implode("\n", array_merge($mail->introLines, $mail->outroLines));

            return str_contains($rendered, $notification->token)
                && str_contains($mail->actionUrl, 'token=' . urlencode($notification->token))
                && str_contains($mail->actionUrl, 'email=' . urlencode($user->email));
        });

        $this->assertNotNull($capturedToken);

        $resetResponse = $this->postJson('/api/reset-password', [
            'email' => 'lecturer@example.com',
            'token' => $capturedToken,
            'password' => 'NewSecurePass123!',
            'password_confirmation' => 'NewSecurePass123!',
        ]);

        $resetResponse->assertOk()
            ->assertJsonStructure(['message']);

        $this->assertDatabaseMissing('personal_access_tokens', [
            'id' => $existingToken->accessToken->id,
        ]);

        // Old password no longer works
        $this->postJson('/api/login', [
            'email' => 'lecturer@example.com',
            'password' => 'OldPassword123!',
        ])->assertStatus(401);

        // New password works
        $this->postJson('/api/login', [
            'email' => 'lecturer@example.com',
            'password' => 'NewSecurePass123!',
        ])->assertOk()
            ->assertJsonStructure(['access_token', 'user']);

        // Token cannot be reused
        $this->postJson('/api/reset-password', [
            'email' => 'lecturer@example.com',
            'token' => $capturedToken,
            'password' => 'AnotherPass123!',
            'password_confirmation' => 'AnotherPass123!',
        ])->assertStatus(422);
    }

    public function test_unknown_and_inactive_accounts_do_not_receive_reset_emails(): void
    {
        Notification::fake();

        $inactive = User::create([
            'name' => 'Inactive User',
            'email' => 'inactive@example.com',
            'password' => Hash::make('OldPassword123!'),
            'role' => 'LECTURER',
            'status' => 'INACTIVE',
        ]);

        $this->postJson('/api/forgot-password', [
            'email' => 'unknown@example.com',
        ])->assertOk();

        $this->postJson('/api/forgot-password', [
            'email' => 'inactive@example.com',
        ])->assertOk();

        Notification::assertNothingSent();

        $this->postJson('/api/reset-password', [
            'email' => $inactive->email,
            'token' => 'some-token',
            'password' => 'NewSecurePass123!',
            'password_confirmation' => 'NewSecurePass123!',
        ])->assertStatus(403);
    }

    public function test_invalid_reset_token_is_rejected(): void
    {
        User::create([
            'name' => 'Admin User',
            'email' => 'admin@example.com',
            'password' => Hash::make('InitialPass123!'),
            'role' => 'HOD',
            'status' => 'ACTIVE',
        ]);

        $this->postJson('/api/reset-password', [
            'email' => 'admin@example.com',
            'token' => 'invalid-token-value',
            'password' => 'NewSecurePass123!',
            'password_confirmation' => 'NewSecurePass123!',
        ])->assertStatus(422);
    }

    public static function portalRolesProvider(): array
    {
        return [
            'lecturer' => ['LECTURER'],
            'hod' => ['HOD'],
            'parent' => ['PARENT'],
            'super_admin' => ['SUPER_ADMIN'],
        ];
    }

    #[DataProvider('portalRolesProvider')]
    public function test_portal_role_can_change_email_and_password_with_current_password(string $role): void
    {
        $oldEmail = strtolower($role) . '@example.com';
        $newEmail = strtolower($role) . '.updated@example.com';

        $user = User::create([
            'name' => "{$role} User",
            'email' => $oldEmail,
            'password' => Hash::make('StartPass123!'),
            'role' => $role,
            'status' => 'ACTIVE',
        ]);

        $otherToken = $user->createToken('other_session');
        $currentToken = $user->createToken('current_session');

        // Wrong current password rejected for email change
        $this->withToken($currentToken->plainTextToken)
            ->patchJson('/api/me/email', [
                'email' => $newEmail,
                'current_password' => 'WrongPass123!',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['current_password']);

        // Valid email change succeeds and normalizes email
        $this->withToken($currentToken->plainTextToken)
            ->patchJson('/api/me/email', [
                'email' => '  ' . strtoupper($newEmail) . ' ',
                'current_password' => 'StartPass123!',
            ])
            ->assertOk()
            ->assertJsonPath('user.email', $newEmail);

        // Wrong current password rejected for password change
        $this->withToken($currentToken->plainTextToken)
            ->patchJson('/api/me/password', [
                'current_password' => 'WrongPass123!',
                'password' => 'UpdatedPass123!',
                'password_confirmation' => 'UpdatedPass123!',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['current_password']);

        // Valid password change updates hash, keeps current token, revokes other tokens
        $this->withToken($currentToken->plainTextToken)
            ->patchJson('/api/me/password', [
                'current_password' => 'StartPass123!',
                'password' => 'UpdatedPass123!',
                'password_confirmation' => 'UpdatedPass123!',
            ])
            ->assertOk();

        $this->assertDatabaseMissing('personal_access_tokens', [
            'id' => $otherToken->accessToken->id,
        ]);
        $this->assertDatabaseHas('personal_access_tokens', [
            'id' => $currentToken->accessToken->id,
        ]);

        // Old password fails, new email + new password succeed
        $this->postJson('/api/login', [
            'email' => $newEmail,
            'password' => 'StartPass123!',
        ])->assertStatus(401);

        $this->postJson('/api/login', [
            'email' => $newEmail,
            'password' => 'UpdatedPass123!',
        ])->assertOk()
            ->assertJsonPath('user.email', $newEmail);
    }

    public function test_email_change_rejects_duplicate_email(): void
    {
        User::create([
            'name' => 'Existing User',
            'email' => 'taken@example.com',
            'password' => Hash::make('Password123!'),
            'role' => 'LECTURER',
            'status' => 'ACTIVE',
        ]);

        $user = User::create([
            'name' => 'Second User',
            'email' => 'second@example.com',
            'password' => Hash::make('Password123!'),
            'role' => 'PARENT',
            'status' => 'ACTIVE',
        ]);

        $token = $user->createToken('session')->plainTextToken;

        $this->withToken($token)
            ->patchJson('/api/me/email', [
                'email' => 'taken@example.com',
                'current_password' => 'Password123!',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['email']);
    }
}
