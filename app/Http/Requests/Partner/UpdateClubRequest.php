<?php

namespace App\Http\Requests\Partner;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

final class UpdateClubRequest extends FormRequest
{
    public const MAX_IMAGES = 20;

    public function rules(): array
    {
        $image = ['bail', 'required', 'file', 'max:5120', 'mimes:jpeg,jpg,png,webp', 'dimensions:min_width=1,min_height=1'];

        return [
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'phone' => ['sometimes', 'required', 'string', 'max:20', 'regex:/^\+?\p{Nd}[\p{Nd} .()\-]*$/u'],
            'city' => ['sometimes', 'required', 'string', 'max:100'],
            'address' => ['sometimes', 'required', 'string', 'max:4096'],
            'description' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'latitude' => ['sometimes', 'nullable', 'numeric', 'between:-90,90'],
            'longitude' => ['sometimes', 'nullable', 'numeric', 'between:-180,180'],
            'amenities' => ['sometimes', 'array', 'list', 'max:50'],
            'amenities.*' => ['bail', 'required', 'string', 'max:100', 'distinct:ignore_case'],
            'logo' => ['sometimes', ...$image],
            'remove_logo' => ['sometimes', 'boolean'],
            'images' => ['sometimes', 'array', 'list', 'min:1', 'max:'.self::MAX_IMAGES],
            'images.*' => $image,
            'replace_images' => ['sometimes', 'boolean'],
            'delete_media_ids' => ['sometimes', 'array', 'list', 'min:1', 'max:'.self::MAX_IMAGES],
            'delete_media_ids.*' => ['integer', 'min:1', 'distinct'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator) {
            // Reject changes to account ownership, market, status and financial terms,
            // including when a client accidentally resubmits the whole profile.
            $unknown = array_diff(array_keys($this->all()), array_keys($this->rules()), ['_method', '_token']);
            foreach ($unknown as $key) {
                $validator->errors()->add($key, 'الحقل غير متاح في تعديل بيانات النادي.');
            }
            if ($validator->errors()->isNotEmpty()) {
                return;
            }

            $data = $validator->validated();
            if (!array_diff_key($data, ['remove_logo' => true, 'replace_images' => true]) && !$this->boolean('remove_logo')) {
                $validator->errors()->add('club', 'أرسل بيانات لتحديث النادي.');
            }
            if ($this->has('latitude') !== $this->has('longitude')
                || $this->filled('latitude') !== $this->filled('longitude')) {
                $validator->errors()->add('latitude', 'أرسل إحداثيات الموقع معًا أو امسح الاثنين معًا.');
            }
            if ($this->boolean('remove_logo') && isset($data['logo'])) {
                $validator->errors()->add('logo', 'اختر تغيير الشعار أو حذفه.');
            }
            if ($this->boolean('replace_images') && (!isset($data['images']) || isset($data['delete_media_ids']))) {
                $validator->errors()->add('replace_images', 'لاستبدال المعرض أرسل الصور الجديدة بدون قائمة حذف.');
            }
        }];
    }
}
