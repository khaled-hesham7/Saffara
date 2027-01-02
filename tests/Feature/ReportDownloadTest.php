<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use OpenSpout\Reader\XLSX\Reader;
use Tests\TestCase;
use ZipArchive;

class ReportDownloadTest extends TestCase
{
    use RefreshDatabase;

    private const API = '/api/v1/partner/';
    private Tenant $tenant;
    private User $owner;
    private Pitch $pitch;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 5, 15)->setTime(11, 0));
        $this->tenant = Tenant::factory()->create([
            'status' => 'active', 'currency' => 'KWD', 'timezone' => 'Asia/Kuwait',
            'country_code' => 'KW', 'phone' => '01000000801', 'name' => 'النادي الرياضي',
        ]);
        $this->owner = User::factory()->for($this->tenant)->create()->assignRole('tenant_owner');
        Sanctum::actingAs($this->owner);
        $this->pitch = Pitch::factory()->for($this->tenant)->create(['status' => 'active', 'name' => '=1+1']);
    }

    public function test_spreadsheet_includes_all_matching_transactions_as_numbers_and_never_evaluates_names(): void
    {
        $booking = $this->booking($this->pitch);
        $this->payment($booking, 'PAY-001', '2.345');
        $this->payment($booking, 'PAY-002', '0.120', ['payment_type' => 'refund']);
        $this->payment($booking, 'FAILED', '5', ['status' => 'failed']);
        $this->payment($booking, 'NOT-CASH', '6', ['payment_method' => 'paymob']);
        $other = Tenant::factory()->create(['phone' => '01000000802', 'currency' => 'KWD']);
        $this->payment($this->booking(Pitch::factory()->for($other)->create()), 'FOREIGN', '100');

        $sheets = $this->excel('finance/transactions?format=xlsx&payment_method=cash&per_page=1&page=2');
        $this->assertCount(1, $sheets);
        $rows = $sheets[0];
        $this->assertCount(5, $rows);
        $this->assertSame('PAY-002', $rows[3][1]);
        $this->assertSame('استرداد', $rows[3][5]);
        $this->assertSame('PAY-001', $rows[4][1]);
        $this->assertSame('=1+1', $rows[4][3]);
        $this->assertSame('2030-05-15 14:00:00', $rows[4][0]);
        $this->assertSame(2.345, $rows[4][7]);
        $summary = $this->excel('finance/summary?format=xlsx&payment_method=cash');
        $totals = array_column(array_slice($summary[0], 3), 1, 0);
        $this->assertSame(2.225, $totals['صافي التحصيل']);
        $this->assertSame('—', $totals['الربح التشغيلي']);
        $this->assertSame(2.225, $summary[1][3][4]);
    }

    public function test_every_report_can_be_read_as_excel_pdf_and_original_json(): void
    {
        $this->payment($this->booking($this->pitch), 'PAY-003', '1.234');
        foreach (['finance/summary', 'finance/transactions', 'analytics/summary', 'analytics/peak-times',
            'analytics/heatmap', 'analytics/trends', 'analytics/booking-types', 'analytics/pitches', 'analytics/forecast'] as $path) {
            $this->getJson(self::API.$path)->assertOk()->assertJsonPath('success', true);
            $sheets = $this->excel($path.'?format=xlsx');
            $this->assertNotEmpty($sheets);
            if ($path === 'finance/summary') {
                $this->assertEquals([1, 0, 0, 0, 0], $sheets[2][3]);
            }
            if ($path === 'analytics/summary') {
                $this->assertEquals(1, $sheets[0][4][1]);
            }
            if ($path === 'analytics/heatmap') {
                $this->assertCount(3, $sheets);
                $this->assertEquals(60, $sheets[1][13][4]); // Wednesday, 10:00.
            }
            $pdf = $this->get(self::API.$path.'?format=pdf')->assertOk()->assertDownload()
                ->assertHeader('Content-Type', 'application/pdf');
            $this->assertTrue($pdf->headers->hasCacheControlDirective('no-store'));
            $this->assertStringStartsWith('%PDF-', $pdf->getContent());
            $this->assertStringContainsString('%%EOF', $pdf->getContent());
        }
    }

    public function test_export_uses_same_filters_tenant_and_independent_delegated_permissions(): void
    {
        $staff = User::factory()->for($this->tenant)->create()->assignRole('tenant_staff');
        Sanctum::actingAs($staff);
        $this->getJson(self::API.'analytics/summary?format=pdf')->assertForbidden();
        $this->getJson(self::API.'finance/transactions?format=xlsx')->assertForbidden();
        $staff->givePermissionTo('reports.occupancy_view');
        $this->excel('analytics/trends?group_by=month&format=xlsx');
        $this->getJson(self::API.'finance/summary?format=pdf')->assertForbidden();
        $this->getJson(self::API.'analytics/forecast?period=week&format=xlsx')->assertUnprocessable();
        $this->getJson(self::API.'analytics/summary?pitch_id=999999&format=pdf')->assertUnprocessable();
        $this->getJson(self::API.'analytics/summary?format=html')->assertUnprocessable();
        $staff->givePermissionTo('reports.financial_view');
        $this->getJson(self::API.'finance/summary?format=csv')->assertUnprocessable();
        $this->getJson(self::API.'finance/summary?format=pdf&period=custom')->assertUnprocessable();
        $this->assertSame('لا توجد بيانات', $this->excel('finance/transactions?format=xlsx')[0][3][0]);
        $staff->revokePermissionTo('reports.financial_view');
        $this->getJson(self::API.'finance/transactions?format=xlsx')->assertForbidden();
    }

    private function excel(string $path): array
    {
        $response = $this->get(self::API.$path)->assertOk()->assertDownload()
            ->assertHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        $this->assertTrue($response->headers->hasCacheControlDirective('no-store'));
        $file = tempnam(sys_get_temp_dir(), 'test-xlsx-');
        $reader = new Reader();
        try {
            file_put_contents($file, $response->getContent());
            $zip = new ZipArchive();
            $this->assertTrue($zip->open($file));
            $xml = $zip->getFromName('xl/worksheets/sheet1.xml');
            $zip->close();
            $this->assertStringNotContainsString('<f>', $xml);
            $this->assertStringContainsString('rightToLeft="true"', $xml);
            $reader->open($file);
            $sheets = [];
            foreach ($reader->getSheetIterator() as $sheet) {
                $rows = [];
                foreach ($sheet->getRowIterator() as $row) {
                    $rows[] = $row->toArray();
                }
                $this->assertStringContainsString('النادي الرياضي', $rows[1][0]);
                $sheets[] = $rows;
            }

            return $sheets;
        } finally {
            $reader->close();
            unlink($file);
        }
    }

    private function booking(Pitch $pitch): Booking
    {
        $slot = PitchSlot::factory()->for($pitch)->booked()->create([
            'date' => '2030-05-15', 'start_time' => '10:00:00', 'end_time' => '11:00:00',
        ]);

        return Booking::factory()->for($pitch->tenant)->for($pitch)->for($slot, 'slot')->create([
            'booking_type' => 'manual', 'status' => 'confirmed', 'currency' => 'KWD',
        ]);
    }

    private function payment(Booking $booking, string $code, string $amount, array $attrs = []): void
    {
        Payment::create($attrs + [
            'tenant_id' => $booking->tenant_id, 'booking_id' => $booking->id, 'created_by_user_id' => $this->owner->id,
            'payment_code' => $code, 'payment_type' => 'deposit', 'payment_method' => 'cash',
            'amount' => $amount, 'currency' => 'KWD', 'status' => 'completed', 'paid_at' => now(),
        ]);
    }
}
