<?php

namespace App\Http\Controllers\Api\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Requests\Staff\StoreStaffRequest;
use App\Http\Requests\Staff\UpdateStaffRequest;
use App\Http\Resources\Staff\StaffResource;
use App\Models\User;
use App\Services\RegistrationOtpService;
use App\Services\ShiftService;
use App\Support\PartnerPermissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Spatie\Permission\Models\Permission;

class PartnerStaffController extends Controller
{
    public function __construct(private ShiftService $shifts, private RegistrationOtpService $otp) {}

    public function index(Request $request): JsonResponse
    {
        $tenant = $request->user()->tenant;
        $staff = $tenant->users()->role('tenant_staff', 'web')
            ->has('roles', '=', 1)
            ->when($tenant->owner_id, fn ($query, $ownerId) => $query->whereKeyNot($ownerId))
            ->with($this->staffRelations())
            ->latest()
            ->get();

        return response()->json([
            'success' => true,
            'data'    => StaffResource::collection($staff),
        ]);
    }

    public function permissionsList(Request $request): JsonResponse
    {
        $catalog = PartnerPermissions::catalog();
        $available = Permission::where('guard_name', 'web')
            ->whereIn('name', PartnerPermissions::grantable($request->user()))
            ->pluck('name')
            ->map(fn (string $name) => ['name' => $name] + $catalog[$name]);

        return response()->json(['success' => true, 'data' => $available]);
    }

    public function store(StoreStaffRequest $request): JsonResponse
    {
        return DB::transaction(function () use ($request) {
            $permissions = $request->validated('permissions') ?? [];
            $actor = $this->lockManager($request, $permissions);
            $this->otp->consume($request->validated('verification_token'), $request->validated('email'),
                $request->validated('phone'), 'tenant_staff', $actor->tenant_id);
            $user = User::create([
                'tenant_id' => $actor->tenant_id,
                'name'      => $request->validated('name'),
                'phone'     => $request->validated('phone'),
                'email'     => $request->validated('email'),
                'password'  => Hash::make($request->validated('password')),
                'status'    => 'active',
            ]);
            $user->markEmailAsVerified();
            $user->assignRole('tenant_staff');
            $user->syncPermissions($permissions);

            if ($request->hasFile('avatar')) {
                $user->addMedia($request->file('avatar'))->toMediaCollection('avatar');
            }

            return response()->json([
                'success' => true,
                'message' => 'تم إنشاء حساب الموظف وتعيين صلاحياته بنجاح.',
                'data'    => new StaffResource($user->fresh($this->staffRelations())),
            ], 201);
        }, 3);
    }

    public function show(Request $request, User $staff): JsonResponse
    {
        $this->authorizeStaffAccess($request->user(), $staff);

        return response()->json([
            'success' => true,
            'data'    => new StaffResource($staff->load($this->staffRelations())),
        ]);
    }

    public function update(UpdateStaffRequest $request, User $staff): JsonResponse
    {
        return DB::transaction(function () use ($request, $staff) {
            $permissions = $request->validated('permissions');
            $staff = $this->lockStaff($request, $staff, $permissions ?? []);
            $data = $request->safe()->only(['name', 'phone', 'email', 'status']);

            if ($request->filled('password')) {
                $data['password'] = Hash::make($request->validated('password'));
            }

            $emailChanged = $this->otp->updateAccount($staff, $data, $request->validated('verification_token'));
            if ($emailChanged || isset($data['password']) || $staff->status === 'inactive') {
                $staff->tokens()->delete();
            }
            if ($permissions !== null) {
                $staff->syncPermissions($permissions);
            }

            if ($request->hasFile('avatar')) {
                $staff->clearMediaCollection('avatar');
                $staff->addMedia($request->file('avatar'))->toMediaCollection('avatar');
            }

            return response()->json([
                'success' => true,
                'message' => 'تم تحديث بيانات وصلاحيات الموظف بنجاح.',
                'data'    => $this->afterStaffChange($request, $staff),
            ]);
        }, 3);
    }

    public function toggleStatus(Request $request, User $staff): JsonResponse
    {
        return DB::transaction(function () use ($request, $staff) {
            $staff = $this->lockStaff($request, $staff);
            $newStatus = $staff->status === 'active' ? 'inactive' : 'active';
            $staff->update(['status' => $newStatus]);
            if ($newStatus === 'inactive') {
                $staff->tokens()->delete();
            }

            $statusMsg = $newStatus === 'active' ? 'تفعيل' : 'تجميد وتعطيل';

            return response()->json([
                'success' => true,
                'message' => "تم {$statusMsg} حساب الموظف بنجاح.",
                'data'    => $this->afterStaffChange($request, $staff),
            ]);
        }, 3);
    }

    public function destroy(Request $request, User $staff): JsonResponse
    {
        return DB::transaction(function () use ($request, $staff) {
            $staff = $this->lockStaff($request, $staff);
            $staff->tokens()->delete();
            $staff->delete();

            return response()->json([
                'success' => true,
                'message' => 'تم حذف حساب الموظف بنجاح.',
                'data'    => $this->afterStaffChange($request, $staff),
            ]);
        }, 3);
    }

    /** The account lock, shift handoff, token revocation and staff audit entry commit together. */
    private function afterStaffChange(Request $request, User $staff): array
    {
        $closed = $this->shifts->closeForInactiveStaff($staff, $request->user());
        $data = $staff->trashed() ? [] : (new StaffResource($staff->fresh($this->staffRelations())))->resolve($request);

        return $data + ['closed_shift_id' => $closed];
    }

    // Only filter for display: authorization must see even non-partner privileges on a target.
    private function staffRelations(): array
    {
        $names = array_keys(PartnerPermissions::catalog());
        $visible = fn ($query) => $query->where('guard_name', 'web')->whereIn('name', $names);

        return ['roles.permissions' => $visible, 'permissions' => $visible, 'media'];
    }

    private function authorizeStaffAccess(User $actor, User $staff): void
    {
        abort_unless($actor->tenant_id && (int) $staff->tenant_id === (int) $actor->tenant_id
            && (int) $staff->id !== (int) $actor->tenant->owner_id
            && $staff->hasExactRoles('tenant_staff', 'web'), 403, 'غير مصرح لك بالوصول لبيانات هذا الموظف.');
    }

    // Re-read the actor under lock: the owner may have revoked access since request validation.
    private function lockManager(Request $request, array $permissions): User
    {
        $actor = User::where('tenant_id', $request->user()->tenant_id)
            ->lockForUpdate()->findOrFail($request->user()->id);
        $tenant = $actor->tenant;
        abort_unless($actor->status === 'active' && $tenant?->isOperational(), 403);

        $owner = $actor->hasExactRoles('tenant_owner', 'web')
            && (!$tenant->owner_id || (int) $tenant->owner_id === (int) $actor->id);
        abort_unless($owner || ($actor->hasExactRoles('tenant_staff', 'web') && $actor->hasPermissionTo('staff.manage', 'web')), 403);
        abort_if(array_diff($permissions, PartnerPermissions::grantable($actor)), 403);

        return $actor;
    }

    private function lockStaff(Request $request, User $staff, array $permissions = []): User
    {
        $user = $request->user();
        abort_if($user->is($staff) || (int) $user->tenant_id !== (int) $staff->tenant_id, 403);
        // Lock both accounts before the first permissions read, including on repeatable-read databases.
        $staff = User::where('tenant_id', $user->tenant_id)->lockForUpdate()->findOrFail($staff->id);
        $actor = $this->lockManager($request, $permissions);
        $this->authorizeStaffAccess($actor, $staff);
        abort_if($staff->status === 'banned', 403);

        // Editing credentials or status is as sensitive as granting the account's permissions.
        if (!$actor->hasRole('tenant_owner')) {
            $grantable = PartnerPermissions::grantable($actor);
            abort_if($staff->getAllPermissions()->contains(
                fn ($permission) => $permission->guard_name !== 'web' || !in_array($permission->name, $grantable, true)
            ), 403);
        }

        return $staff;
    }
}

