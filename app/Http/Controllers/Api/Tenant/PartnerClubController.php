<?php

namespace App\Http\Controllers\Api\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Requests\Partner\UpdateClubRequest;
use App\Http\Resources\ClubResource;
use App\Models\Tenant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Spatie\MediaLibrary\MediaCollections\Filesystem;

final class PartnerClubController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        return response()->json([
            'success' => true,
            'data' => new ClubResource($request->user()->tenant()->operational()->with('media')->firstOrFail()),
        ]);
    }

    public function update(UpdateClubRequest $request): JsonResponse
    {
        // PartnerAction holds the club, actor and their shift through the audit write.
        $actor = $request->user()->fresh();
        $club = Tenant::operational()->lockForUpdate()->findOrFail($actor->tenant_id);
        abort_unless($actor->status === 'active' && ($actor->hasRole('tenant_owner') || $actor->can('club.update')), 403);

        $club->fill($request->safe()->only([
            'name', 'phone', 'city', 'address', 'description', 'latitude', 'longitude', 'amenities',
        ]));
        if ($request->hasAny(['images', 'logo', 'delete_media_ids']) || $request->boolean('remove_logo')) {
            $this->updateMedia($club, $request);
        }
        if ($club->isDirty()) {
            $club->save();
        }

        return response()->json([
            'success' => true, 'message' => 'تم تحديث بيانات النادي.',
            'data' => new ClubResource($club->fresh(['media'])),
        ]);
    }

    private function updateMedia(Tenant $club, UpdateClubRequest $request): void
    {
        $gallery = $club->getMedia('images');
        $ids = $request->validated('delete_media_ids', []);
        $remove = $gallery->whereIn('id', $ids);
        if ($remove->count() !== count($ids)) {
            throw ValidationException::withMessages(['delete_media_ids' => 'اختار صورًا موجودة بمعرض النادي فقط.']);
        }
        if ($request->boolean('replace_images')) {
            $remove = $gallery;
        }
        $images = $request->file('images', []);
        if ($gallery->count() - $remove->count() + count($images) > UpdateClubRequest::MAX_IMAGES) {
            throw ValidationException::withMessages(['images' => 'الحد الأقصى لمعرض النادي '.UpdateClubRequest::MAX_IMAGES.' صورة.']);
        }
        if ($request->hasFile('logo') || $request->boolean('remove_logo')) {
            $remove = $remove->merge($club->getMedia('logo'));
        }
        if ($remove->isNotEmpty()) {
            // Spatie's individual delete observer removes the file immediately.
            // Delete rows transactionally, then remove old files only after the audit commits.
            $club->media()->whereKey($remove->modelKeys())->delete();
            DB::afterCommit(function () use ($remove) {
                foreach ($remove as $media) {
                    rescue(fn () => app(Filesystem::class)->removeAllFiles($media));
                }
            });
        }
        if ($request->hasFile('logo')) {
            $this->upload($club, $request->file('logo'), 'logo');
        }
        foreach ($images as $image) {
            $this->upload($club, $image, 'images');
        }
    }

    private function upload(Tenant $club, UploadedFile $file, string $collection): void
    {
        $media = $club->addMedia($file)->preservingOriginal()
            ->usingFileName(Str::uuid().'.'.$file->extension())->toMediaCollection($collection);
        DB::afterRollBack(fn () => rescue(fn () => app(Filesystem::class)->removeAllFiles($media)));
    }
}
