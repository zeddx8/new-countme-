<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;

class CreateSuperAdmin extends Command
{
    protected $signature = 'countme:create-super-admin';

    protected $description = 'Create the first Super Admin account using secure interactive prompts.';

    public function handle(): int
    {
        if (User::where('role', 'SUPER_ADMIN')->exists()) {
            $this->error('A Super Admin account already exists.');
            return self::FAILURE;
        }

        $input = [
            'name' => $this->ask('Name'),
            'email' => strtolower(trim((string) $this->ask('Email address'))),
            'password' => $this->secret('Password'),
            'password_confirmation' => $this->secret('Confirm password'),
        ];

        $validator = Validator::make($input, [
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:12', 'confirmed'],
        ]);

        if ($validator->fails()) {
            foreach ($validator->errors()->all() as $error) {
                $this->error($error);
            }

            return self::FAILURE;
        }

        User::create([
            'name' => $input['name'],
            'email' => $input['email'],
            'password' => Hash::make($input['password']),
            'role' => 'SUPER_ADMIN',
            'status' => 'ACTIVE',
        ]);

        $this->info('Super Admin account created.');
        return self::SUCCESS;
    }
}
