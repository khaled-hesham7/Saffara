<?php

namespace Database\Seeders;

use App\Support\PartnerPermissions;
use Illuminate\Database\Seeder;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

class PermissionsSeeder extends Seeder
{
    public function run(): void
    {
        app(PermissionRegistrar::class)->forgetCachedPermissions();

        $permissions = [];
        foreach (array_keys(PartnerPermissions::catalog()) as $name) {
            $permissions[] = Permission::findOrCreate($name, 'web');
        }

        Role::findOrCreate('tenant_owner', 'web')->givePermissionTo($permissions);
        // Staff grants are per account, never shared through the global role.
        Role::findOrCreate('tenant_staff', 'web');
    }
}

