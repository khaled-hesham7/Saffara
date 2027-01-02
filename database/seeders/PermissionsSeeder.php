<?php

namespace Database\Seeders;

use App\Support\PartnerPermissions;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

/** Also called directly by migrations, before the operational schema is complete. */
final class PermissionsSeeder extends Seeder
{
    public function run(): void
    {
        $registrar = app(PermissionRegistrar::class);
        $registrar->forgetCachedPermissions();
        try {
            DB::transaction(function () {
                foreach (['super_admin', 'player', 'tenant_staff', 'tenant_owner'] as $name) {
                    Role::findOrCreate($name, 'web');
                }

                $permissions = [];
                foreach (array_keys(PartnerPermissions::catalog()) as $name) {
                    $permissions[] = Permission::findOrCreate($name, 'web');
                }

                // Add missing grants without touching other modules or staff account grants.
                Role::findByName('tenant_owner', 'web')->givePermissionTo($permissions);
            }, 3);
        } finally {
            $registrar->forgetCachedPermissions();
        }
    }
}

