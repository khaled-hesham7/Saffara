<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\BookingLink;
use App\Models\Tenant;
use App\Models\User;
use App\Support\CustomerPhone;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** Club selects the bookings; the player privately accepts. No account search by phone. */
final class BookingLinkService
{
    public function issue(User $actor, string $phone, array $ids): array
    {
        return DB::transaction(function () use ($actor, $phone, $ids) {
            $tenant = $this->lockClub($actor);
            $key = CustomerPhone::key($phone, $tenant->countryCode());
            if (!$key || !preg_match('/^\+?[0-9]{7,15}$/D', $key)) {
                throw ValidationException::withMessages(['customer_phone' => 'أدخل رقم موبايل الحجز كاملًا.']);
            }

            $bookings = $this->selection($tenant, $ids, $key)->with('bookingLink')->get();
            abort_unless($bookings->count() === count($ids), 404, 'راجع الحجوزات اليدوية ورقم العميل.');
            foreach ($bookings as $booking) {
                abort_if(in_array($booking->bookingLink?->status(), ['pending', 'linked'], true),
                    409, 'أحد الحجوزات مرتبط بالفعل أو له دعوة سارية. راجع حالة الربط أولًا.');
            }

            $token = Str::random(48);
            $link = BookingLink::create([
                'tenant_id' => $tenant->id, 'issued_by' => $actor->id,
                'booking_ids' => $bookings->modelKeys(),
                'token_hash' => hash('sha256', $token), 'expires_at' => now()->addHours(24),
            ]);
            // Do not mutate the creator, original customer, booking type, financial records or timestamps.
            DB::table('bookings')->where('tenant_id', $tenant->id)->whereIn('id', $link->booking_ids)
                ->update(['booking_link_id' => $link->id]);

            return [$link, $token];
        }, 3);
    }

    public function accept(User $actor, string $token): BookingLink
    {
        abort_unless($actor->status === 'active' && $actor->tenant_id === null && $actor->hasRole('player'), 403);
        $digest = hash('sha256', $token);
        // Resolve only the lock key here. Recheck the secret and state under the tenant lock.
        $tenantId = BookingLink::where('token_hash', $digest)->value('tenant_id');
        abort_if(!$tenantId, 404);

        return DB::transaction(function () use ($tenantId, $digest, $actor) {
            $tenant = Tenant::lockForUpdate()->findOrFail($tenantId);
            $link = BookingLink::where('tenant_id', $tenant->id)->where('token_hash', $digest)->lockForUpdate()->first();
            abort_unless($link && $link->status() === 'pending' && $tenant->isOperational(), 404);
            $users = User::whereKey([$actor->id, $link->issued_by])->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $player = $users->get($actor->id);
            abort_unless($player && $player->tenant_id === null && $player->status === 'active' && $player->hasRole('player'), 403);
            // Pending handoffs stop working if the club withdraws the issuer's authority.
            abort_unless($this->canIssue($users->get($link->issued_by), $tenant), 404);
            $phone = CustomerPhone::key($player->phone, $tenant->countryCode());
            abort_unless($phone, 404);
            $bookings = $this->selection($tenant, $link->booking_ids, $phone)
                ->where('booking_link_id', $link->id)->get(['bookings.id']);
            abort_unless($bookings->count() === count($link->booking_ids) && $link->status() === 'pending', 404);

            $link->player_id = $player->id;
            $link->accepted_at = now();
            $link->token_hash = null;
            $link->save();

            return $link;
        }, 3);
    }

    public function revoke(User $actor, int $id): BookingLink
    {
        return DB::transaction(function () use ($actor, $id) {
            $tenant = $this->lockClub($actor);
            $link = BookingLink::where('tenant_id', $tenant->id)->lockForUpdate()->findOrFail($id);
            abort_if($link->revoked_at, 409, 'تم إلغاء الربط بالفعل.');
            $link->revoked_by = $actor->id;
            $link->revoked_at = now();
            $link->token_hash = null;
            $link->save();

            return $link;
        }, 3);
    }

    private function selection(Tenant $tenant, array $ids, string $phone): Builder
    {
        return Booking::where('tenant_id', $tenant->id)->whereKey($ids)
            ->where('booking_type', 'manual')->whereNull('user_id')->where('customer_phone_key', $phone)
            ->whereHas('pitch', fn ($pitch) => $pitch->withTrashed()->where('tenant_id', $tenant->id))
            ->orderBy('id')->lockForUpdate();
    }

    private function lockClub(User $actor): Tenant
    {
        $tenant = Tenant::lockForUpdate()->findOrFail($actor->tenant_id);
        $manager = User::lockForUpdate()->find($actor->id);
        abort_unless($tenant->isOperational() && $this->canIssue($manager, $tenant), 403);

        return $tenant;
    }

    private function canIssue(?User $actor, Tenant $tenant): bool
    {
        return $actor && $actor->status === 'active' && $actor->tenant_id === $tenant->id
            && ($actor->hasRole('tenant_owner')
                ? $actor->id === $tenant->owner_id
                : $actor->hasRole('tenant_staff') && $actor->can(BookingLink::PERMISSION));
    }
}
