<?php

namespace Tests\Unit;

use App\Models\Pitch;
use App\Models\Tenant;
use App\Support\VenueMarkets;
use App\Support\VenueTime;
use Tests\TestCase;

class VenueMarketTest extends TestCase
{
    public function test_the_same_instant_can_be_in_different_operating_days(): void
    {
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(21, 30));

        $egypt = new Tenant(['currency' => 'EGP', 'timezone' => 'Africa/Cairo']);
        $kuwait = new Tenant(['currency' => 'KWD', 'timezone' => 'Asia/Kuwait']);
        $pitch = new Pitch(['opening_time' => '20:00:00', 'closing_time' => '03:00:00']);
        $pitch->setRelation('tenant', $kuwait);

        $this->assertSame('2030-01-04', VenueTime::now($egypt)->toDateString());
        $this->assertSame('2030-01-05', VenueTime::now($kuwait)->toDateString());
        $this->assertSame(
            '2030-01-05T01:00:00+03:00',
            $pitch->slotStartsAt(VenueTime::date('2030-01-04', $kuwait), '01:00:00')->toIso8601String(),
        );
    }

    public function test_prices_keep_the_currency_precision(): void
    {
        $this->assertSame('12.30', VenueMarkets::format('12.300', 'EGP'));
        $this->assertSame('12.305', VenueMarkets::format('12.305', 'KWD'));
    }
}
