<?php

namespace Database\Factories;

use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;

/** @extends Factory<User> */
class UserFactory extends Factory
{
    private static ?string $password = null;

    public function definition(): array
    {
        return [
            'name' => $this->faker->name(),
            'email' => 'saf'.strtolower((string) Str::ulid()).'@gmail.com',
            'phone' => $this->faker->unique()->numerify('015########'),
            'email_verified_at' => now(),
            'password' => self::$password ??= Hash::make('password'),
            'status' => 'active',
        ];
    }

    public function unverified(): static
    {
        return $this->state(['email_verified_at' => null]);
    }

    public function player(): static
    {
        return $this->state(['tenant_id' => null])->afterCreating(
            fn (User $user) => $user->assignRole(Role::findOrCreate('player', 'web'))
        );
    }
}
