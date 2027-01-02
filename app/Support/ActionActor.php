<?php

namespace App\Support;

use App\Models\User;

/** Freeze the authenticated identity at action time, not at report/receipt time. */
final class ActionActor
{
    public static function snapshot(User $actor, ?int $shiftId): array
    {
        $role = match (true) {
            $actor->hasRole('super_admin') => 'super_admin',
            $actor->hasRole('tenant_owner') => 'tenant_owner',
            $actor->hasRole('tenant_staff') => 'tenant_staff',
            default => 'player',
        };

        return ['id' => $actor->id, 'name' => $actor->name, 'role' => $role, 'shift_id' => $shiftId];
    }

    public static function system(): array
    {
        return ['id' => null, 'name' => 'النظام', 'role' => 'system', 'shift_id' => null];
    }

    public static function forPartner(?array $actor): ?array
    {
        return ($actor['role'] ?? null) === 'super_admin'
            ? ['name' => 'المنصة'] + self::system()
            : $actor;
    }
}
