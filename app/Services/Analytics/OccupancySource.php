<?php

namespace App\Services\Analytics;

use App\Models\Tenant;
use App\Support\VenueTime;
use Generator;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/** Read the published inventory, never create slots, apply schedules, or release payment locks. */
final class OccupancySource
{
    public readonly Collection $pitches;

    public function __construct(private Tenant $tenant, private Carbon $now, ?int $pitchId, bool $forecast)
    {
        $this->pitches = $tenant->pitches()
            ->when(!$forecast, fn ($query) => $query->withTrashed())
            ->when($pitchId, fn ($query) => $query->whereKey($pitchId))
            ->orderBy('id')->get(['id', 'name', 'status', 'opening_time', 'closing_time', 'deleted_at'])
            ->keyBy('id');
    }

    /**
     * One row per pitch slot even when a cancellation is followed by a rebooking.
     * A weekly hold can exist without a booking; its first payment must not count it twice.
     *
     * @return Generator<OccupancySlot>
     */
    public function slots(string $from, string $to, bool $forecast = false, ?Carbon $cutoff = null): Generator
    {
        if ($this->pitches->isEmpty()) {
            return;
        }

        $ids = $this->pitches->keys()->all();
        $cutoff ??= $this->now;
        $nearCutoff = $cutoff->copy()->subDay()->toDateString();
        $lockedAfter = $this->now->copy()->utc()->toDateTimeString();
        $closures = $forecast ? [] : $this->closures($ids, $from, $cutoff);
        $columns = [
            's.id', 's.pitch_id', 's.date', 's.start_time', 's.end_time', 's.status', 's.is_recurring',
            's.locked_until', 's.deleted_at', 's.day_opening_time', 's.day_closing_time',
        ];
        $rows = DB::table('pitch_slots as s')
            ->whereIntegerInRaw('s.pitch_id', $ids)->whereBetween('s.date', [$from, $to])
            ->leftJoin('booking_slots as bs', 'bs.pitch_slot_id', '=', 's.id')
            ->leftJoin('bookings as b', function (JoinClause $join) {
                $join->on('b.id', 'bs.booking_id')->on('b.pitch_id', 's.pitch_id')
                    ->where('b.tenant_id', $this->tenant->id)->whereNull('b.deleted_at');
            })
            ->when($forecast, fn ($query) => $query->whereNull('s.deleted_at'))
            ->select($columns)->groupBy(...$columns)
            // Every period adds minutes; only position zero counts as a booking or cancellation.
            // An abandoned checkout never counts as a cancellation.
            ->selectRaw("COUNT(CASE WHEN bs.position = 0 AND b.status = 'cancelled' AND (b.booking_type = 'manual' OR b.paid_amount > 0) THEN 1 END) AS cancellations")
            ->selectRaw("MAX(CASE WHEN b.status IN ('confirmed','completed','no_show') THEN bs.position END) AS booked_position")
            ->selectRaw('COUNT(b.id) AS booking_rows')
            ->selectRaw("MAX(CASE WHEN b.status = 'pending_payment' THEN 1 ELSE 0 END) AS pending")
            ->selectRaw("MAX(CASE WHEN b.status IN ('confirmed','completed','no_show') THEN b.booking_type END) AS channel")
            ->selectRaw("MAX(CASE WHEN b.status IN ('confirmed','completed','no_show') THEN b.recurring_schedule_id END) AS paid_schedule")
            ->cursor();

        $nextDates = [];
        foreach ($rows as $row) {
            $pitch = $this->pitches[$row->pitch_id];
            $date = $row->date;
            $cancelled = (int) $row->cancellations;
            $removed = $row->deleted_at !== null;
            if ($removed && !$cancelled) {
                continue;
            }

            // Most historical rows need only their date and wall-clock duration. Resolve
            // real local starts at the cutoff, overnight, and around pitch-wide closures.
            $start = null;
            $minute = VenueTime::minute($row->start_time);
            if ($forecast || $date >= $nearCutoff || isset($closures[$pitch->id]) || $pitch->trashed()) {
                $opens = VenueTime::minute($row->day_opening_time ?? $pitch->opening_time ?? '08:00');
                $closes = VenueTime::minute($row->day_closing_time ?? $pitch->closing_time ?? '02:00');
                // Elapsed slots can predate a change of hours. Only the overnight tail
                // actually before closing rolls to tomorrow, not every time before opening.
                $overnight = $closes <= $opens;
                $nextDay = $overnight && $minute < $closes;
                $playDate = $nextDay ? ($nextDates[$date] ??= Carbon::parse($date, 'UTC')->addDay()->toDateString()) : $date;
                $start = Carbon::parse($playDate.' '.$row->start_time, $this->now->timezone);
                if ($start->gt($cutoff) !== $forecast || ($pitch->trashed() && $start->gte($pitch->deleted_at))) {
                    continue;
                }
                if ($forecast && !$nextDay && ($minute < $opens || (!$overnight && $minute >= $closes))) {
                    continue;
                }
            }

            $duration = VenueTime::minutesBetween($row->start_time, $row->end_time);
            $type = $row->channel;
            if ($removed) {
                // The grid changed after a cancellation: report the event without phantom capacity.
                $duration = 0;
                $type = null;
            } elseif ($row->paid_schedule || ($row->is_recurring && $row->status === 'booked')) {
                $type = 'recurring';
            } elseif ($row->status === 'booked' && !$row->booking_rows) {
                // Legacy reservations with no channel information are not necessarily manual.
                $type = 'unknown';
            }

            $closed = $forecast ? $pitch->status !== 'active'
                : isset($closures[$pitch->id]) && $this->closedAt($closures[$pitch->id], $start);
            $state = match (true) {
                $type !== null => 'booked',
                $row->status === 'blocked_all' || $closed => 'blocked',
                $row->pending || $row->locked_until > $lockedAfter => 'held',
                default => 'free',
            };

            yield new OccupancySlot(
                $date, $pitch->id, $minute, $duration, $state,
                $type, $cancelled, $forecast ? $start->toIso8601String() : null,
                (int) $row->booked_position,
            );
        }
    }

    private function closures(array $ids, string $from, Carbon $cutoff): array
    {
        $earliest = Carbon::parse($from, $this->now->timezone)->utc();
        $windows = DB::table('pitch_closures')->whereIntegerInRaw('pitch_id', $ids)
            ->where('closed_at', '<=', $cutoff->copy()->utc())
            ->where(fn ($q) => $q->whereNull('reopened_at')->orWhere('reopened_at', '>', $earliest))
            ->get(['pitch_id', 'closed_at', 'reopened_at']);

        return $windows->groupBy('pitch_id')->all();
    }

    private function closedAt(Collection $windows, Carbon $start): bool
    {
        $instant = $start->copy()->utc()->toDateTimeString();
        return $windows->contains(fn ($window) => $window->closed_at <= $instant
            && ($window->reopened_at === null || $instant < $window->reopened_at));
    }
}
