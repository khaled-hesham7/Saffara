<?php

namespace Tests\Feature;

use App\Models\PartnerActivity;
use App\Models\Pitch;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ClubProfileTest extends TestCase
{
    use RefreshDatabase;

    private const URL = '/api/v1/partner/club';
    private Tenant $club;
    private User $owner;
    private string $disk;

    protected function setUp(): void
    {
        parent::setUp();
        $this->disk = 'test-clubs-'.getmypid();
        config([
            'media-library.disk_name' => $this->disk,
            'filesystems.disks.'.$this->disk => ['driver' => 'local'],
        ]);
        Storage::fake($this->disk);
        $this->club = Tenant::factory()->create([
            'status' => 'active', 'country_code' => 'EG', 'phone' => '01000000550', 'timezone' => 'Africa/Cairo',
        ]);
        $this->owner = User::factory()->for($this->club)->create()->assignRole('tenant_owner');
        $this->club->update(['owner_id' => $this->owner->id]);
        Sanctum::actingAs($this->owner);
    }

    public function test_public_profile_is_separate_from_the_owner_billing_and_individual_pitches(): void
    {
        $pitch = Pitch::factory()->for($this->club)->create(['status' => 'active', 'amenities' => ['Lights']]);
        $this->getJson(self::URL)->assertOk()->assertJsonPath('data.amenities', [])
            ->assertJsonPath('data.images', [])->assertJsonPath('data.logo_url', null)
            ->assertJsonMissingPath('data.owner')->assertJsonMissingPath('data.commission_rate');
        $profile = [
            'name' => 'نادي النجوم', 'phone' => '+20 100 555 3333', 'description' => 'نادي متعدد الرياضات',
            'city' => 'Cairo', 'address' => '١ شارع النصر', 'latitude' => 0, 'longitude' => 31.25,
            'amenities' => ['كافيه', 'جراج'],
        ];
        $this->patchJson(self::URL, $profile)->assertOk()->assertJson(['data' => $profile]);
        $this->getJson(self::URL)->assertOk()->assertJson(['data' => $profile]);
        $this->assertSame($this->owner->phone, $this->owner->fresh()->phone);
        $this->getJson('/api/v1/player/explore')->assertOk()->assertJsonPath('data.0.name', $profile['name'])
            ->assertJsonPath('data.0.amenities', $profile['amenities'])->assertJsonPath('data.0.phone', $profile['phone']);
        $this->getJson("/api/v1/player/pitches/{$pitch->id}?latitude=0&longitude=31.25")->assertOk()
            ->assertJson(['data' => ['venue' => $profile]])->assertJsonPath('data.distance_km', 0)
            ->assertJsonPath('data.amenities', ['Lights'])->assertJsonMissingPath('data.venue.owner_id')
            ->assertJsonMissingPath('data.venue.subscription_price');
        $this->putJson(self::URL, ['description' => null, 'amenities' => [], 'latitude' => null, 'longitude' => null])
            ->assertOk()->assertJsonPath('data.amenities', [])->assertJsonPath('data.description', null)
            ->assertJsonPath('data.latitude', null)->assertJsonPath('data.longitude', null)
            ->assertJsonPath('data.name', $profile['name']);
        $event = PartnerActivity::oldest('id')->firstOrFail();
        $this->assertSame($this->owner->id, $event->actor_id);
        $this->assertNull($event->shift_id);
        $this->assertSame('club.update', $event->action);
        $this->assertSame(['tenant_id' => $this->club->id], $event->targets);
    }

    public function test_invalid_locations_and_privileged_fields_cannot_be_smuggled_into_an_update(): void
    {
        $other = Tenant::factory()->create(['phone' => '01000000551']);
        $protected = [
            'tenant_id' => $other->id, 'owner_id' => 888, 'currency' => 'USD', 'status' => 'suspended',
            'country_code' => 'US', 'timezone' => 'UTC', 'commission_rate' => 0, 'subscription_price' => 0,
            'online_payment_value' => 1, 'slug' => 'unsafe', 'cancellation_deadline_hours' => 1,
        ];
        $this->postJson(self::URL, $protected + ['name' => 'changed'])
            ->assertUnprocessable()->assertJsonValidationErrors(array_keys($protected));
        foreach ([
            [], ['latitude' => 10], ['latitude' => null, 'longitude' => 0],
            ['latitude' => 91, 'longitude' => -181], ['phone' => 'not a phone'],
            ['amenities' => ['Pool', 'pool']], ['replace_images' => true],
            ['logo' => UploadedFile::fake()->createWithContent('club.png', 'not an image')],
        ] as $invalid) {
            $this->postJson(self::URL, $invalid)->assertUnprocessable();
        }
        $this->assertSame($this->club->name, $this->club->fresh()->name);
        $this->assertSame($other->name, $other->fresh()->name);
        $this->assertDatabaseCount('partner_actions', 0);
    }

    public function test_delegated_view_and_edit_respect_shift_permissions_and_live_revocation(): void
    {
        $employee = User::factory()->for($this->club)->create()->assignRole('tenant_staff');
        Sanctum::actingAs($employee);
        $this->getJson(self::URL)->assertForbidden();
        $employee->givePermissionTo(['club.view', 'shifts.self']);
        $this->getJson(self::URL)->assertOk()->assertJsonPath('data.id', $this->club->id);
        $this->patchJson(self::URL, ['city' => 'Giza'])->assertForbidden();
        $employee->syncPermissions(['club.update', 'shifts.self']);
        $this->getJson(self::URL)->assertOk();
        $this->patchJson(self::URL, ['city' => 'Giza'])->assertConflict()->assertJsonPath('code', 'shift_required');
        $shift = $this->postJson('/api/v1/partner/shifts')->assertCreated()->json('data.id');
        $this->patchJson(self::URL, ['city' => 'Giza'])->assertOk()->assertJsonPath('data.city', 'Giza');
        $this->assertDatabaseHas('partner_actions', [
            'action' => 'club.update', 'actor_id' => $employee->id, 'shift_id' => $shift,
        ]);
        $employee->revokePermissionTo('club.update');
        $this->patchJson(self::URL, ['city' => 'Alex'])->assertForbidden();
        $this->assertSame('Giza', $this->club->fresh()->city);
    }

    public function test_logo_and_gallery_management_are_scoped_by_club_and_media_collection(): void
    {
        $pitch = Pitch::factory()->for($this->club)->create(['status' => 'active']);
        $other = Tenant::factory()->create(['phone' => '01000000553']);
        $foreign = $other->addMedia($this->image())->toMediaCollection('images');
        $pitchPhoto = $pitch->addMedia($this->image())->toMediaCollection('images');
        $created = $this->postJson(self::URL, ['logo' => $this->image(), 'images' => [$this->image(), $this->image()]])
            ->assertOk()->assertJsonCount(2, 'data.images')->json('data');
        $first = $created['images'][0];
        $oldLogo = $this->club->fresh()->getFirstMedia('logo');
        $this->assertSame($oldLogo->getUrl(), $created['logo_url']);
        $this->getJson('/api/v1/player/explore')->assertOk()->assertJsonPath('data.0.cover_url', $first['url']);
        $this->getJson("/api/v1/player/pitches/{$pitch->id}")->assertOk()
            ->assertJsonPath('data.venue.images', $created['images'])->assertJsonCount(1, 'data.images');

        foreach ([$foreign, $pitchPhoto, $oldLogo] as $invalid) {
            $this->postJson(self::URL, ['delete_media_ids' => [$first['id'], $invalid->id], 'city' => 'Hacked'])
                ->assertUnprocessable()->assertJsonValidationErrors('delete_media_ids');
            $this->assertDatabaseHas('media', ['id' => $invalid->id]);
        }
        $this->assertSame($this->club->city, $this->club->fresh()->city);
        $this->postJson(self::URL, ['delete_media_ids' => [$first['id']], 'logo' => $this->image()])
            ->assertOk()->assertJsonPath('data.images', [$created['images'][1]]);
        $this->assertDatabaseMissing('media', ['id' => $first['id']]);
        $this->assertDatabaseMissing('media', ['id' => $oldLogo->id]);
        Storage::disk($this->disk)->assertMissing($oldLogo->getPathRelativeToRoot());
        $this->postJson(self::URL, ['replace_images' => true, 'images' => [$this->image()], 'remove_logo' => true])
            ->assertOk()->assertJsonPath('data.logo_url', null)->assertJsonCount(1, 'data.images');
        $this->assertDatabaseMissing('media', ['id' => $created['images'][1]['id']]);
        $this->assertCount(3, Storage::disk($this->disk)->allFiles());
    }

    public function test_failed_write_preserves_old_files_and_cleans_up_new_uploads(): void
    {
        $this->postJson(self::URL, ['logo' => $this->image(), 'images' => [$this->image()]])->assertOk();
        $files = Storage::disk($this->disk)->allFiles();
        Event::listen('eloquent.updating: '.Tenant::class, function () {
            throw ValidationException::withMessages(['name' => 'Simulated failure after upload']);
        });
        $this->postJson(self::URL, [
            'name' => 'Failed', 'logo' => $this->image(), 'replace_images' => true, 'images' => [$this->image()],
        ])->assertUnprocessable()->assertJsonValidationErrors('name');
        $this->assertSame($files, Storage::disk($this->disk)->allFiles());
        $this->assertSame($this->club->name, $this->club->fresh()->name);
        $this->assertDatabaseCount('media', 2);
        $this->assertDatabaseCount('partner_actions', 1);
    }

    /** A 1x1 PNG, independent of the optional GD extension. */
    private function image(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('club.png', base64_decode(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
        ));
    }
}
