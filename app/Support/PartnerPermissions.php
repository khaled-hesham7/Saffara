<?php

namespace App\Support;

use App\Models\User;

final class PartnerPermissions
{
    // Only these permissions belong to the partner API. Platform roles and
    // permissions installed by other modules are never staff assignments.
    private const GROUPS = [
        'بيانات النادي والعملاء' => [
            'club.view' => 'عرض بيانات النادي',
            'club.update' => 'تعديل بيانات النادي وصوره ومرافقه',
            'customers.view' => 'عرض بيانات العملاء وحجوزاتهم ومدفوعاتهم ونسب الغياب',
        ],
        'الملاعب' => [
            'pitches.view' => 'عرض الملاعب وتفاصيلها',
            'pitches.create' => 'إضافة ملعب',
            'pitches.update' => 'تعديل بيانات الملعب',
            'pitches.toggle_status' => 'تفعيل أو إيقاف ملعب',
            'pitches.delete' => 'حذف ملعب',
            'pitches.manage' => 'كل صلاحيات إدارة الملاعب',
        ],
        'جدول المواعيد' => [
            'slots.view' => 'عرض جدول الساعات والمواعيد',
            'slots.toggle_status' => 'قفل أو فتح ساعة معينة',
            'slots.toggle_day' => 'قفل أو فتح يوم كامل للملعب',
            'slots.update_price' => 'تعديل أسعار الساعات وتثبيتها',
        ],
        'الحجوزات' => [
            'bookings.view' => 'عرض سجل الحجوزات',
            'bookings.manual_create' => 'تسجيل حجز يدوي والمبلغ المستلم عند الحجز',
            'bookings.link_player' => 'إصدار وإلغاء دعوات ربط الحجوزات اليدوية بحساب اللاعب',
            'bookings.move' => 'نقل حجز قبل بدايته إلى موعد أو ملعب آخر داخل النادي',
            'bookings.cancel' => 'إلغاء حجز وتسجيل الاسترداد',
            'bookings.collect' => 'تحصيل باقي الحجز ودفعات الحجوزات الثابتة',
        ],
        'الحجوزات الثابتة' => [
            'recurring.view' => 'عرض الحجوزات الأسبوعية الثابتة',
            'recurring.create' => 'تثبيت حجز أسبوعي جديد',
            'recurring.update' => 'تعديل بيانات الحجز الثابت',
            'recurring.pause' => 'إيقاف مؤقت أو استئناف الحجز الثابت',
            'recurring.release_single' => 'اعتذار عن أسبوع واحد لحجز ثابت',
            'recurring.cancel' => 'إلغاء الحجز الثابت نهائيًا',
        ],
        'إحصائيات الملاعب' => [
            'reports.occupancy_view' => 'عرض ساعات التشغيل والإشغال والذروة والحجوزات القادمة',
        ],
        'التقارير المالية' => [
            'reports.financial_view' => 'عرض الإيرادات والتقارير وكشف الحركات',
        ],
        'الورديات' => [
            'shifts.self' => 'عرض وفتح وإغلاق وردياتي',
            'shifts.view_all' => 'عرض ورديات الفريق',
            'shifts.manage' => 'فتح وإغلاق ورديات الفريق بما فيها الإغلاق الإداري بسبب موثّق',
            'shifts.confirm' => 'تأكيد استلام عهدة موظف آخر',
        ],
        'المصروفات' => [
            'expenses.view' => 'عرض المصروفات',
            'expenses.create' => 'تسجيل مصروف',
            'expenses.update' => 'تعديل بيانات مصروف',
            'expenses.void' => 'إلغاء مصروف',
        ],
        'المحفظة' => [
            'wallet.view' => 'عرض رصيد المحفظة وطلبات السحب',
            'wallet.request_payout' => 'تقديم طلب سحب من المحفظة',
            'wallet.manage_payout_accounts' => 'عرض بيانات حسابات استلام السحب وإضافتها وتعديلها وأرشفتها',
        ],
        'الدفع أونلاين' => [
            'payment_policy.view' => 'عرض سياسة العربون',
            'payment_policy.update' => 'تعديل سياسة العربون',
        ],
        'اشتراك النادي' => [
            'subscription.view' => 'عرض تفاصيل الاشتراك',
            'subscription.pay' => 'عرض الاشتراك وإرسال مرجع السداد',
        ],
        'الموظفون' => [
            'activity.view' => 'عرض سجل إجراءات المالك والموظفين وورديات التنفيذ',
            'staff.view' => 'عرض حسابات فريق العمل',
            'staff.manage' => 'إدارة الموظفين والتفويض في حدود الصلاحيات الممنوحة',
        ],
    ];

    public static function catalog(): array
    {
        $permissions = [];
        foreach (self::GROUPS as $category => $entries) {
            foreach ($entries as $name => $label) {
                $permissions[$name] = ['label' => $label, 'category' => $category];
            }
        }

        return $permissions;
    }

    /** @return list<string> */
    public static function grantable(User $actor): array
    {
        $names = array_keys(self::catalog());
        if ($actor->hasRole('tenant_owner')) {
            return $names;
        }

        // Only the owner can appoint another manager.
        $held = $actor->getAllPermissions()->where('guard_name', 'web')->pluck('name')->all();

        return array_values(array_diff(array_intersect($names, $held), ['staff.manage']));
    }
}
