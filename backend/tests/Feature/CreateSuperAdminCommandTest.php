<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CreateSuperAdminCommandTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_creates_a_super_admin_from_secure_prompts(): void
    {
        $this->artisan('countme:create-super-admin')
            ->expectsQuestion('Name', 'System Owner')
            ->expectsQuestion('Email address', 'owner@example.com')
            ->expectsQuestion('Password', 'a-long-secure-password')
            ->expectsQuestion('Confirm password', 'a-long-secure-password')
            ->expectsOutputToContain('Super Admin account created.')
            ->assertExitCode(0);

        $this->assertDatabaseHas('users', [
            'name' => 'System Owner',
            'email' => 'owner@example.com',
            'role' => 'SUPER_ADMIN',
            'status' => 'ACTIVE',
        ]);
        $this->assertTrue(password_verify('a-long-secure-password', User::first()->password));
    }

    public function test_it_refuses_to_create_a_second_super_admin(): void
    {
        User::create([
            'name' => 'Existing Owner',
            'email' => 'existing@example.com',
            'password' => 'a-long-secure-password',
            'role' => 'SUPER_ADMIN',
            'status' => 'ACTIVE',
        ]);

        $this->artisan('countme:create-super-admin')
            ->expectsOutputToContain('A Super Admin account already exists.')
            ->assertExitCode(1);

        $this->assertDatabaseCount('users', 1);
    }
}
