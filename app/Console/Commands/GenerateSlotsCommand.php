<?php

namespace App\Console\Commands;

use App\Models\Pitch;
use App\Services\PitchSlotService;
use App\Support\VenueTime;
use Illuminate\Console\Command;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Throwable;

class GenerateSlotsCommand extends Command
{
    protected $signature = 'slots:generate
        {--days=60 : Fixed window including today (only 60 is supported)}
        {--pitch= : Repair just one active pitch by numeric ID}
        {--rollover : Process only pitches missing the end of their local booking window}';

    protected $description = 'Repair missing periods in the local 60-day window of each operational venue.';

    public function handle(PitchSlotService $slotService): int
    {
        if ($this->option('days') !== (string) VenueTime::BOOKABLE_DAYS) {
            $this->error('The booking window is fixed at 60 days including today.');

            return self::INVALID;
        }

        $pitchId = $this->option('pitch');
        if ($pitchId !== null && !filter_var($pitchId, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]])) {
            $this->error('Use --pitch with a positive integer ID.');

            return self::INVALID;
        }

        $totalGenerated = 0;
        $failed = 0;
        $scanned = 0;
        $rollover = $this->option('rollover');
        $activePitches = Pitch::active()->whereHas('tenant', fn ($query) => $query->operational())
            ->when($pitchId, fn ($query) => $query->whereKey((int) $pitchId))
            ->with('tenant:id,timezone')->lazyById(200);

        try {
            foreach ($activePitches as $pitch) {
                $scanned++;
                try {
                    if (!$pitch->tenant || ($rollover && !$slotService->needsRollover($pitch))) {
                        continue;
                    }
                    $count = $slotService->syncBookingWindow($pitch);
                    $totalGenerated += $count;
                    $this->line("Pitch #{$pitch->id}: generated {$count} new slots.");
                } catch (Throwable $error) {
                    // Bad data in one calendar must not prevent the other clubs from opening.
                    $failed++;
                    $this->reportFailure($error, $pitch);
                }
            }
        } catch (QueryException $error) {
            // Connection and schema failures can occur before the first pitch is loaded.
            $this->reportFailure($error);

            return self::FAILURE;
        }

        if ($scanned === 0 && $pitchId !== null) {
            $this->error("Pitch #{$pitchId} is missing, inactive or belongs to a non-operational venue.");

            return self::FAILURE;
        }
        if ($scanned === 0 && !$rollover) {
            $this->warn('No active pitches at operational venues. Check venue status and subscription expiry.');
        }
        if ($failed > 0) {
            $this->error("Failed pitches: {$failed}. Total new slots generated: {$totalGenerated}");

            return self::FAILURE;
        }

        $this->info("Process completed successfully! Total new slots generated: {$totalGenerated}");

        return self::SUCCESS;
    }

    private function reportFailure(Throwable $error, ?Pitch $pitch = null): void
    {
        // Do not print credentials, raw SQL or bound customer details to cron output.
        $where = $pitch ? "Pitch #{$pitch->id} (venue #{$pitch->tenant_id})" : 'Pitch scan';
        $reason = match (true) {
            $error instanceof QueryException => sprintf(
                'Database error %s/%s. Check the connection and pending migrations.',
                $error->getCode(), $error->errorInfo[1] ?? '?'
            ),
            $error instanceof ValidationException => 'Invalid calendar: '.implode(', ', array_keys($error->errors())).'.',
            default => class_basename($error).'. Check the venue timezone and pitch schedule.',
        };
        $this->error("$where failed: $reason");
        Log::error("Slot generation: $where failed: $reason", [
            'exception' => $error::class, 'file' => basename($error->getFile()), 'line' => $error->getLine(),
        ]);
    }
}
