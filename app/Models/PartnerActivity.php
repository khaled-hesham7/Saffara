<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class PartnerActivity extends Model
{
    protected $table = 'partner_actions';
    public $timestamps = false;
    protected $casts = ['targets' => 'array', 'created_at' => 'datetime'];

    /** Only server-resolved identifiers: no submitted passwords, references, contacts or free text. */
    public static function record(Request $request, array $actor, array $data): void
    {
        $route = $request->route();
        $group = Str::of(class_basename($route->getControllerClass()))
            ->beforeLast('Controller')->after('Partner')->after('Tenant')->snake()->toString();
        $action = $group === 'booking_move' ? 'bookings.move' : $group.'.'.Str::snake($route->getActionMethod());
        $targets = [];
        foreach ($route->parameters() as $key => $model) {
            if ($model instanceof Model) {
                $targets[Str::snake($key).'_id'] = $model->getKey();
            }
        }

        if (isset($data['id'])) {
            $key = match ($action) {
                'recurring_schedule.release_date' => 'slot_id',
                'wallet.store' => 'payout_id',
                'club.update' => 'tenant_id',
                default => $group.'_id',
            };
            $targets[$key] = $data['id'];
        }
        if ($group === 'shift' && isset($data['staff_id'])) {
            $targets['staff_id'] = $data['staff_id'];
        }
        if ($group === 'staff' && isset($data['closed_shift_id'])) {
            $targets['shift_id'] = $data['closed_shift_id'];
        }
        if ($group === 'expense' && isset($data['shift_id'])) {
            // The owner can post to a staff drawer without having a shift of their own.
            $targets['shift_id'] = $data['shift_id'];
        }
        if ($action === 'wallet.store' && isset($data['payout_account_id'])) {
            $targets['payout_account_id'] = $data['payout_account_id'];
        }
        if ($action === 'payout_account.update' && isset($data['replaces_id'])) {
            $targets['previous_payout_account_id'] = $data['replaces_id'];
        }
        if ($group === 'booking_link') {
            $targets['booking_ids'] = $data['booking_ids'];
        }
        if ($action === 'bookings.move') {
            $targets['previous_pitch_id'] = $data['previous_pitch_id'];
            $targets['previous_slot_ids'] = $data['previous_slot_ids'];
            $targets['pitch_id'] = $data['booking']['pitch_id'];
            $targets['slot_ids'] = $data['booking']['slot_ids'];
            $targets['refund_ids'] = array_column($data['refunds'], 'id');
        }
        if (isset($data['status'])) {
            $targets['status'] = $data['status'];
        }
        if (in_array($action, ['slot.manual_book', 'slot.cancel_booking'], true)) {
            $targets['booking_id'] = $data['booking']['id'];
            $targets['slot_ids'] = $data['booking']['slot_ids'];
        }
        if (isset($data['payment_id'])) {
            $targets['payment_id'] = $data['payment_id'];
        }
        if ($group === 'collection') {
            $targets['payment_ids'] = array_column($data, 'id');
            $targets['booking_ids'] = array_column($data, 'booking_id');
        }
        if ($action === 'subscription.pay') {
            $targets['subscription_payment_id'] = $data['payment']['id'];
        }
        if (in_array($action, ['recurring_schedule.release_date', 'slot.toggle_block_day'], true)) {
            $targets['date'] = $request->input('date');
        }
        if ($action === 'slot.toggle_block_day') {
            $targets['operation'] = $request->input('action');
        }

        self::query()->insert([
            'tenant_id' => $request->user()->tenant_id,
            'actor_id' => $actor['id'], 'actor_name' => $actor['name'],
            'actor_role' => $actor['role'], 'shift_id' => $actor['shift_id'],
            'action' => $action, 'targets' => json_encode($targets, JSON_THROW_ON_ERROR), 'created_at' => now(),
        ]);
    }
}
