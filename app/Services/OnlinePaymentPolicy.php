<?php

namespace App\Services;

use App\Models\Tenant;
use App\Support\VenueMarkets;
use App\Support\VenueTime;
use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;

final class OnlinePaymentPolicy
{
    public function settings(Tenant $tenant): array
    {
        return $this->configured($tenant) + $this->minimums($tenant);
    }

    private function configured(Tenant $tenant): array
    {
        $mode = $tenant->online_payment_mode ?? 'fixed';
        $currency = $tenant->currency ?? 'EGP';

        return [
            'mode' => $mode,
            'value' => $mode === 'full' ? null : (string) BigDecimal::of($tenant->online_payment_value ?? 50)
                ->toScale($mode === 'percentage' ? 2 : VenueMarkets::precision($currency), RoundingMode::HalfUp),
            'currency' => $currency,
        ];
    }

    /** One venue-wide setting must work at every active online price. */
    public function minimums(Tenant $tenant): array
    {
        $scale = VenueMarkets::precision($tenant->currency ?? 'EGP');
        $fixed = BigDecimal::ofUnscaledValue(1, $scale);
        $percentage = BigDecimal::of('0.01');
        $rate = BigDecimal::of($tenant->commission_rate ?? 0);

        if ($rate->isPositive() && $tenant->commission_type === 'percentage') {
            $percentage = $rate->toScale(2, RoundingMode::Ceiling);
            $highest = $this->priceLimit($tenant, 'max');
            if ($highest !== null) {
                $fixed = BigDecimal::max($fixed, $this->commission($tenant, $highest));
            }
        } elseif ($rate->isPositive() && $tenant->commission_type === 'fixed') {
            $fixed = BigDecimal::max($fixed, $rate->toScale($scale, RoundingMode::HalfUp));
            $lowest = $this->priceLimit($tenant, 'min');
            if ($lowest !== null) {
                $percentage = $this->commission($tenant, $lowest)->multipliedBy(100)
                    ->dividedBy($lowest, 2, RoundingMode::Ceiling);
            }
        }

        return [
            'minimum_fixed' => (string) $fixed->toScale($scale),
            'minimum_percentage' => (string) BigDecimal::max('0.01', $percentage)->toScale(2),
        ];
    }

    /** Generated hours already include overrides. A temporary checkout must not change the limit. */
    private function priceLimit(Tenant $tenant, string $aggregate): ?BigDecimal
    {
        $last = VenueTime::lastBookableDate($tenant)->toDateString();
        $scale = VenueMarkets::precision($tenant->currency ?? 'EGP');
        $unit = (string) BigDecimal::ofUnscaledValue(1, $scale);
        $hours = fn ($slots) => $slots->upcoming($tenant)->where('date', '<=', $last)
            ->whereIn('status', ['available', 'blocked_manual'])->where('online_price', '>=', $unit)
            ->where('is_recurring', false)->whereNull('recurring_schedule_id');
        $pitches = $tenant->pitches()->active()->select(['id', 'online_day_price', 'online_night_price'])
            ->withExists('slots')
            ->withAggregate(['slots as price_limit' => $hours], 'online_price', $aggregate)->get();

        // Before the first generation use the advertised prices of the pitch.
        $prices = $pitches->flatMap(fn ($pitch) => $pitch->slots_exists
            ? [$pitch->price_limit] : [$pitch->online_day_price, $pitch->online_night_price])
            ->filter(fn ($price) => $price !== null && $price >= $unit);
        if ($prices->isEmpty()) {
            return null;
        }

        return BigDecimal::of($aggregate === 'max' ? $prices->max() : $prices->min())
            ->toScale($scale, RoundingMode::HalfUp);
    }

    private function commission(Tenant $tenant, BigDecimal $total): BigDecimal
    {
        $scale = $total->getScale();
        $rate = $tenant->commission_rate ?? 0;
        $fee = match ($tenant->commission_type) {
            'percentage' => $total->multipliedBy($rate)->dividedBy(100, $scale, RoundingMode::HalfUp),
            'fixed' => BigDecimal::of($rate)->toScale($scale, RoundingMode::HalfUp),
            default => BigDecimal::zero(),
        };

        return BigDecimal::min($total, BigDecimal::max(0, $fee))->toScale($scale);
    }

    /** Amounts quoted to the player and snapshotted by checkout must be identical. */
    public function quote(Tenant $tenant, string|int|float $price): array
    {
        $policy = $this->configured($tenant);
        $scale = VenueMarkets::precision($policy['currency']);
        $total = BigDecimal::of($price)->toScale($scale, RoundingMode::HalfUp);
        abort_unless($total->isPositive(), 422, 'الحجز أونلاين يحتاج سعرًا موجبًا وعربونًا إلزاميًا.');
        $commission = $this->commission($tenant, $total);

        $due = match ($policy['mode']) {
            'full' => $total,
            'percentage' => $total->multipliedBy($policy['value'])->dividedBy(100, $scale, RoundingMode::HalfUp),
            'fixed' => BigDecimal::of($policy['value']),
        };
        // Never collect more than the price or leave the platform fee unfunded.
        $minimum = BigDecimal::ofUnscaledValue(1, $scale);
        $due = BigDecimal::min($total, BigDecimal::max($minimum, $due, $commission))->toScale($scale);

        return [
            'currency' => $policy['currency'],
            'total_price' => (string) $total,
            'deposit_amount' => (string) $due,
            'remaining_amount' => (string) $total->minus($due),
            'commission_amount' => (string) $commission,
        ];
    }
}
