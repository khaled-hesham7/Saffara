<?php

namespace App\Console\Commands;

use App\Models\Pitch;
use App\Services\PitchSlotService;
use App\Support\VenueTime;
use Illuminate\Console\Command;

class GenerateSlotsCommand extends Command
{
    /**
     * The name and signature of the console command.
     */
    protected $signature = 'slots:generate
        {--days=60 : Fixed window including today (only 60 is supported)}
        {--rollover : Process only pitches missing the end of their local booking window}';

    /**
     * The console command description.
     */
    protected $description = 'Fill missing hours in each active pitch’s 60-day booking window.';

    /**
     * Execute the console command.
     */
    public function handle(PitchSlotService $slotService): int
    {
        if ($this->option('days') !== (string) VenueTime::BOOKABLE_DAYS) {
            $this->error('The booking window is fixed at 60 days including today.');
            return self::INVALID;
        }

        $totalGenerated = 0;
        $rollover = $this->option('rollover');
        $activePitches = Pitch::active()->with('tenant:id,timezone')
            ->when($rollover, fn ($query) => $query->withMax('slots', 'date'))
            ->lazyById(200);
        foreach ($activePitches as $pitch) {
            // A sleeping server may miss midnight. The inventory itself is the checkpoint.
            if ($rollover && $pitch->slots_max_date === VenueTime::lastBookableDate($pitch->tenant)->toDateString()) {
                continue;
            }
            $count = $slotService->syncBookingWindow($pitch);
            $totalGenerated += $count;
            $this->line("Generated {$count} new slots for pitch: {$pitch->name}");
        }

        $this->info("Process completed successfully! Total new slots generated: {$totalGenerated}");
        return self::SUCCESS;
    }
}
