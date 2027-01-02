<?php

namespace Tests\Feature;

use App\Models\Tenant;
use App\Models\User;
use App\Support\PartnerPermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Tests\Support\VerifiesAccountContact;
use Tests\TestCase;

class StaffDelegationTest extends TestCase
{
    use RefreshDatabase, VerifiesAccountContact;

    private const STAFF = '/api/v1/partner/staff';

    private Tenant $tenant;
    private User $owner;
    private User $manager;
    private ?string $staffProof = null;

    protected function setUp(): void
    {
        parent::setUp();
        $this->fakeContactMail();
        $this->tenant = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000001']);
        $this->owner = User::factory()->for($this->tenant)->create()->assignRole('tenant_owner');
        $this->tenant->update(['owner_id' => $this->owner->id]);
        $this->manager = $this->staff(['staff.manage', 'slots.view']);
        Sanctum::actingAs($this->manager);
    }

    public function test_owner_can_appoint_and_revoke_managers_but_never_assign_platform_permissions(): void
    {
        Sanctum::actingAs($this->owner);
        Permission::findOrCreate('platform.review', 'web');
        $permissions = $this->getJson(self::STAFF.'/permissions-list')->assertOk()
            ->assertJsonStructure(['data' => [['name', 'label', 'category']]])->json('data');
        $this->assertEqualsCanonicalizing(array_keys(PartnerPermissions::catalog()), array_column($permissions, 'name'));

        $this->postJson(self::STAFF, $this->newStaff(['platform.review']))->assertUnprocessable()
            ->assertJsonValidationErrors('permissions.0');
        $id = $this->postJson(self::STAFF, $this->newStaff(['staff.manage', 'wallet.view']))
            ->assertCreated()->assertJsonPath('data.role', 'tenant_staff')->json('data.id');
        $this->assertNotNull(User::findOrFail($id)->email_verified_at);
        $url = self::STAFF.'/'.$id;
        $this->patchJson($url, ['permissions' => ['platform.review']])->assertUnprocessable();
        $this->patchJson($url, ['name' => 'New name'])->assertOk()->assertJsonCount(2, 'data.permissions');
        $this->patchJson($url, ['permissions' => []])->assertOk()->assertJsonPath('data.permissions', []);
        $this->assertCount(0, User::findOrFail($id)->getAllPermissions());
        $this->deleteJson($url)->assertOk();
        $this->assertSoftDeleted('users', ['id' => $id]);
    }

    public function test_view_only_staff_can_read_their_team_but_cannot_manage_it(): void
    {
        $viewer = $this->staff();
        $other = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000002']);
        $outsider = User::factory()->for($other)->create()->assignRole('tenant_staff');
        Sanctum::actingAs($viewer);
        $this->getJson(self::STAFF)->assertForbidden();
        $viewer->givePermissionTo('staff.view');
        $this->getJson(self::STAFF)->assertOk()->assertJsonCount(2, 'data');
        $url = self::STAFF.'/'.$this->manager->id;
        $this->getJson($url)->assertOk()->assertJsonPath('data.id', $this->manager->id);
        $this->getJson(self::STAFF.'/'.$outsider->id)->assertForbidden();
        $this->getJson(self::STAFF.'/'.$this->owner->id)->assertForbidden();
        $this->getJson(self::STAFF.'/permissions-list')->assertForbidden();
        $this->postJson(self::STAFF, $this->newStaff([]))->assertForbidden();
        $this->patchJson($url, ['name' => 'Changed'])->assertForbidden();
        $this->patchJson($url.'/toggle-status')->assertForbidden();
        $this->deleteJson($url)->assertForbidden();
    }

    public function test_manager_can_only_delegate_their_own_grantable_permissions_and_cannot_choose_the_role_or_tenant(): void
    {
        $this->manager->givePermissionTo(Permission::findOrCreate('platform.review', 'web'));
        $this->getJson(self::STAFF)->assertOk()->assertJsonCount(2, 'data.0.permissions');
        $this->getJson(self::STAFF.'/'.$this->manager->id)->assertOk()->assertJsonCount(2, 'data.permissions');
        $this->getJson(self::STAFF.'/permissions-list')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'slots.view');
        $this->openManagerShift();
        foreach (['staff.manage', 'wallet.view', 'platform.review'] as $permission) {
            $this->postJson(self::STAFF, $this->newStaff([$permission]))->assertUnprocessable()
                ->assertJsonValidationErrors('permissions.0');
        }

        $id = $this->postJson(self::STAFF, $this->newStaff(['slots.view']) + [
            'role' => 'tenant_owner', 'tenant_id' => 9999, 'status' => 'banned',
        ])->assertCreated()->assertJsonPath('data.permissions', ['slots.view'])->json('data.id');
        $this->assertDatabaseHas('users', ['id' => $id, 'tenant_id' => $this->tenant->id, 'status' => 'active']);
        $this->assertTrue(User::findOrFail($id)->hasExactRoles('tenant_staff'));
        $url = self::STAFF.'/'.$id;
        $this->getJson($url)->assertOk();
        $this->patchJson($url, ['permissions' => ['staff.manage']])->assertUnprocessable();
        $this->patchJson($url, ['permissions' => ['wallet.view']])->assertUnprocessable();
        $this->patchJson($url, ['permissions' => []])->assertOk()->assertJsonPath('data.permissions', []);
        $this->patchJson($url, ['permissions' => ['slots.view']])->assertOk()->assertJsonPath('data.permissions', ['slots.view']);
    }

    public function test_managers_cannot_take_over_themselves_other_managers_privileged_or_out_of_scope_accounts(): void
    {
        $this->openManagerShift();
        $other = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000002']);
        $outsider = User::factory()->for($other)->create()->assignRole('tenant_staff');
        $mixed = $this->staff()->assignRole(Role::findOrCreate('super_admin', 'web'));
        $privileged = $this->staff(['wallet.view']);
        $peer = $this->staff(['staff.manage']);
        $this->getJson(self::STAFF)->assertOk()->assertJsonCount(3, 'data');
        $this->getJson(self::STAFF.'/'.$mixed->id)->assertForbidden();

        foreach ([$this->manager, $this->owner, $outsider, $mixed, $privileged, $peer] as $target) {
            $url = self::STAFF.'/'.$target->id;
            $this->patchJson($url, ['password' => 'new-password', 'permissions' => []])->assertForbidden();
            $this->patchJson($url.'/toggle-status')->assertForbidden();
            $this->deleteJson($url)->assertForbidden();
            $this->assertDatabaseHas('users', [
                'id' => $target->id, 'status' => 'active', 'deleted_at' => null, 'password' => $target->password,
            ]);
        }
        $this->assertTrue($privileged->fresh()->hasPermissionTo('wallet.view'));
    }

    public function test_changing_credentials_disabling_and_removing_staff_revoke_all_sessions(): void
    {
        $this->openManagerShift();
        $staff = $this->staff();
        $url = self::STAFF.'/'.$staff->id;
        $staff->createToken('phone');
        $staff->createToken('desktop');
        $this->patchJson($url, ['password' => 'new-password'])->assertOk();
        $this->assertTrue(Hash::check('new-password', $staff->fresh()->password));
        $this->assertSame(0, $staff->tokens()->count());

        $staff->createToken('phone');
        $this->patchJson($url, ['status' => 'inactive'])->assertOk();
        $this->assertSame(0, $staff->tokens()->count());
        $this->patchJson($url.'/toggle-status')->assertOk()->assertJsonPath('data.status', 'active');
        $staff->createToken('desktop');
        $this->patchJson($url.'/toggle-status')->assertOk()->assertJsonPath('data.status', 'inactive');
        $this->assertSame(0, $staff->tokens()->count());
        $this->patchJson($url, ['status' => 'active'])->assertOk();
        $staff->createToken('desktop');
        $this->deleteJson($url)->assertOk();
        $this->assertSame(0, $staff->tokens()->count());
        $this->assertSoftDeleted('users', ['id' => $staff->id]);
    }

    public function test_revoked_management_and_platform_bans_cannot_be_bypassed(): void
    {
        $this->openManagerShift();
        $staff = $this->staff();
        $url = self::STAFF.'/'.$staff->id;
        $staff->update(['status' => 'banned']);
        $this->patchJson($url.'/toggle-status')->assertForbidden();
        $this->patchJson($url, ['status' => 'active'])->assertForbidden();
        $this->assertSame('banned', $staff->fresh()->status);

        // Simulate revocation in another request while Sanctum holds a previously loaded actor.
        $this->manager->load('roles.permissions', 'permissions');
        $this->manager->fresh()->syncPermissions([]);
        $this->postJson(self::STAFF, $this->newStaff([]))->assertForbidden();
        $this->assertDatabaseMissing('users', ['email' => 'staffdelegation@gmail.com']);
    }

    public function test_fresh_permissions_are_used_for_delegation_even_if_the_manager_still_has_staff_manage(): void
    {
        $this->openManagerShift();
        $staff = $this->staff(['slots.view']);
        $this->manager->load('roles.permissions', 'permissions');
        $this->manager->fresh()->revokePermissionTo('slots.view');
        $this->postJson(self::STAFF, $this->newStaff(['slots.view']))->assertForbidden();
        $this->patchJson(self::STAFF.'/'.$staff->id, ['permissions' => []])->assertForbidden();
        $this->assertTrue($staff->fresh()->hasPermissionTo('slots.view'));
        $this->assertDatabaseMissing('users', ['email' => 'staffdelegation@gmail.com']);
    }

    private function openManagerShift(): void
    {
        $this->manager->givePermissionTo('shifts.self');
        $this->postJson('/api/v1/partner/shifts')->assertCreated();
    }

    private function staff(array $permissions = []): User
    {
        $staff = User::factory()->for($this->tenant)->create()->assignRole('tenant_staff');
        $staff->syncPermissions($permissions);

        return $staff;
    }

    private function newStaff(array $permissions): array
    {
        $email = 'staffdelegation@gmail.com';
        $phone = '01000000003';
        // A failed permission check must not consume the future employee's proof.
        $this->staffProof ??= $this->contactProof($email, $phone, 'tenant_staff', $this->tenant->id);

        return [
            'name' => 'Staff', 'phone' => $phone, 'email' => $email, 'verification_token' => $this->staffProof,
            'password' => 'password', 'permissions' => $permissions,
        ];
    }
}
