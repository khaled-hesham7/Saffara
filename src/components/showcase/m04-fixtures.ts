import type { AccessContext } from "@/features/identity/access";
import type {
  ScheduleDayPayload,
  SchedulePitchRef,
} from "@/features/schedule/schedule-types";
import type { Locale } from "@/i18n/config";

export const M04_TODAY_DATE = "2026-12-24"; // Thursday operating shift -> Friday spillover
export const M04_FRIDAY_DATE = "2026-12-25";
export const M04_EMPTY_DATE = "2026-12-26";

export type M04RoleScenarioId = "owner" | "staff_limited" | "staff_readonly";

export function getM04VenueName(locale: Locale): string {
  return locale === "ar" ? "ملعب النيل (تجريبي)" : "Nile Venue (demo)";
}

export function getM04RoleContext(
  roleId: M04RoleScenarioId,
  locale: Locale
): { label: string; context: AccessContext } {
  const venue = getM04VenueName(locale);
  switch (roleId) {
    case "owner":
      return {
        label: locale === "ar" ? "مالك نشط" : "Active owner",
        context: {
          status: "active",
          role: "tenant_owner",
          userName: locale === "ar" ? "خالد عبد المنعم" : "Khaled Abdelmoneim",
          tenantName: venue,
        },
      };
    case "staff_limited":
      return {
        label: locale === "ar" ? "موظف بصلاحيات محدودة" : "Limited staff",
        context: {
          status: "active",
          role: "tenant_staff",
          permissions: ["slots.view", "pitches.view", "bookings.manual_create"],
          userName: locale === "ar" ? "كريم علي (محدود)" : "Karim Ali (limited)",
          tenantName: venue,
        },
      };
    case "staff_readonly":
      return {
        label: locale === "ar" ? "موظف عرض فقط" : "Read-only staff",
        context: {
          status: "active",
          role: "tenant_staff",
          permissions: ["slots.view", "pitches.view"],
          userName: locale === "ar" ? "يوسف طارق (عرض)" : "Youssef Tarek (view)",
          tenantName: venue,
        },
      };
  }
}

export function getM04Pitches(locale: Locale): readonly SchedulePitchRef[] {
  return [
    {
      id: 21,
      name: locale === "ar" ? "خماسي 1 (مسائي)" : "5-a-side Pitch 1 (overnight)",
      sportType: "football",
      openingTime: "18:00",
      closingTime: "03:00",
      slotDurationMinutes: 60,
    },
    {
      id: 22,
      name: locale === "ar" ? "ملعب بادل 1 (تجريبي)" : "Padel Court 1 (demo)",
      sportType: "padel",
      openingTime: "09:00",
      closingTime: "14:00",
      slotDurationMinutes: 60,
    },
    {
      id: 23,
      name:
        locale === "ar"
          ? "ملعب ساعات غير مؤكدة (تجريبي)"
          : "Unresolved Hours Pitch (demo)",
      sportType: "football",
      openingTime: "20:00",
      closingTime: "20:00", // equal opening & closing -> D29 unresolved
      slotDurationMinutes: 60,
    },
  ];
}

/**
 * Fictional A14-shaped schedule day payloads covering ALL required M04 states.
 * Excluded from normal production builds via webpack NormalModuleReplacementPlugin.
 */
export function getM04ScheduleDay(
  pitchId: number,
  operatingDate: string,
  locale: Locale
): ScheduleDayPayload {
  const isAr = locale === "ar";
  const pitches = getM04Pitches(locale);
  const pitch = pitches.find((p) => p.id === pitchId) ?? pitches[0];

  if (operatingDate === M04_EMPTY_DATE) {
    return {
      pitch: { id: pitch.id, name: pitch.name },
      date: operatingDate,
      stats: {
        total_slots: 0,
        available_slots: 0,
        booked_slots: 0,
        recurring_slots: 0,
        blocked_slots: 0,
        day_revenue: 0,
      },
      slots: [],
    };
  }

  // Pitch 3: Ambiguous equal hours (20:00 -> 20:00) proving D29 never guesses rollover
  if (pitch.id === 23) {
    return {
      pitch: { id: pitch.id, name: pitch.name },
      date: operatingDate,
      stats: {
        total_slots: 2,
        available_slots: 2,
        booked_slots: 0,
        recurring_slots: 0,
        blocked_slots: 0,
        day_revenue: 0,
      },
      slots: [
        {
          id: 901,
          pitch_id: 23,
          date: operatingDate,
          start_time: "23:00",
          end_time: "00:00",
          manual_price: 350,
          online_price: 370,
          status: "available",
          is_locked: false,
          is_recurring: false,
        },
        {
          id: 902,
          pitch_id: 23,
          date: operatingDate,
          start_time: "00:00",
          end_time: "01:00",
          manual_price: 350,
          online_price: 370,
          status: "available",
          is_locked: false,
          is_recurring: false,
        },
      ],
    };
  }

  // Pitch 2: Same-day padel with manual-only closure & missing customer data
  if (pitch.id === 22) {
    return {
      pitch: { id: pitch.id, name: pitch.name },
      date: operatingDate,
      stats: {
        total_slots: 5,
        available_slots: 2,
        booked_slots: 2,
        recurring_slots: 0,
        blocked_slots: 1,
        day_revenue: 600,
      },
      slots: [
        {
          id: 501,
          pitch_id: 22,
          date: operatingDate,
          start_time: "09:00",
          end_time: "10:00",
          manual_price: 300,
          online_price: 320,
          status: "blocked_manual",
          is_locked: false,
          is_recurring: false,
        },
        {
          id: 502,
          pitch_id: 22,
          date: operatingDate,
          start_time: "10:00",
          end_time: "11:00",
          manual_price: 300,
          online_price: 320,
          status: "booked",
          is_locked: false,
          is_recurring: false,
          booking: {
            id: 602,
            booking_code: "MNL-DEMO-502",
            customer_name: null, // missing data scenario
            customer_phone: null,
            booking_type: "manual",
            total_price: 300,
            paid_amount: 300,
            remaining_amount: 0,
            status: "confirmed",
          },
        },
        {
          id: 503,
          pitch_id: 22,
          date: operatingDate,
          start_time: "11:00",
          end_time: "12:00",
          manual_price: 300,
          online_price: 320,
          status: "available",
          is_locked: false,
          is_recurring: false,
        },
        {
          id: 504,
          pitch_id: 22,
          date: operatingDate,
          start_time: "12:00",
          end_time: "13:00",
          manual_price: 300,
          online_price: 320,
          status: "booked",
          is_locked: false,
          is_recurring: false,
          booking: {
            id: 604,
            booking_code: "MNL-DEMO-504",
            customer_name: isAr ? "طارق مجدي — Padel Duo" : "Tarek Magdy — Padel Duo",
            customer_phone: "01100000004",
            booking_type: "manual",
            total_price: 300,
            paid_amount: null, // unknown payment state (never inferred from confirmed!)
            remaining_amount: null,
            status: "confirmed",
          },
        },
        {
          id: 505,
          pitch_id: 22,
          date: operatingDate,
          start_time: "13:00",
          end_time: "14:00",
          manual_price: null, // missing price scenario
          online_price: null,
          status: "available",
          is_locked: false,
          is_recurring: false,
        },
      ],
    };
  }

  // Friday 2026-12-25 sample for Pitch 1
  if (operatingDate === M04_FRIDAY_DATE) {
    return {
      pitch: { id: pitch.id, name: pitch.name },
      date: operatingDate,
      stats: {
        total_slots: 4,
        available_slots: 2,
        booked_slots: 2,
        recurring_slots: 0,
        blocked_slots: 0,
        day_revenue: 800,
      },
      slots: [
        {
          id: 401,
          pitch_id: 21,
          date: operatingDate,
          start_time: "22:00",
          end_time: "23:00",
          manual_price: 400,
          online_price: 420,
          status: "available",
          is_locked: false,
          is_recurring: false,
        },
        {
          id: 402,
          pitch_id: 21,
          date: operatingDate,
          start_time: "23:00",
          end_time: "00:00",
          manual_price: 400,
          online_price: 420,
          status: "booked",
          is_locked: false,
          is_recurring: false,
          booking: {
            id: 702,
            booking_code: "MNL-DEMO-402",
            customer_name: isAr ? "فريق الجمعة" : "Friday Squad",
            customer_phone: "01200000002",
            booking_type: "manual",
            total_price: 400,
            paid_amount: 400,
            remaining_amount: 0,
            status: "confirmed",
          },
        },
        {
          id: 403,
          pitch_id: 21,
          date: operatingDate,
          start_time: "00:00",
          end_time: "01:00",
          manual_price: 400,
          online_price: 420,
          status: "booked",
          is_locked: false,
          is_recurring: false,
          booking: {
            id: 703,
            booking_code: "MNL-DEMO-403",
            customer_name: isAr ? "كابتن شريف — Zamalek 5" : "Capt. Sherif — Zamalek 5",
            customer_phone: "01000000099",
            booking_type: "manual",
            total_price: 400,
            paid_amount: 100,
            remaining_amount: 300,
            status: "confirmed",
          },
        },
        {
          id: 404,
          pitch_id: 21,
          date: operatingDate,
          start_time: "01:00",
          end_time: "02:00",
          manual_price: 400,
          online_price: 420,
          status: "available",
          is_locked: false,
          is_recurring: false,
        },
      ],
    };
  }

  // Primary M04 reference day: Thursday 2026-12-24 crossing into Friday 2026-12-25!
  // Intentionally unsorted in raw payload to prove chronological D29 ordering.
  return {
    pitch: { id: pitch.id, name: pitch.name },
    date: operatingDate,
    stats: {
      total_slots: 9,
      available_slots: 3, // 01:00 available, 21:00 blocked_online (manual open), 02:00 locked
      booked_slots: 4,
      recurring_slots: 1, // overlaps booked_slots intentionally (do not sum!)
      blocked_slots: 3,
      day_revenue: 1600,
    },
    slots: [
      {
        id: 308,
        pitch_id: 21,
        date: operatingDate,
        start_time: "01:00",
        end_time: "02:00",
        manual_price: 400,
        online_price: 420,
        status: "available",
        is_locked: false,
        is_recurring: false,
      },
      {
        id: 301,
        pitch_id: 21,
        date: operatingDate,
        start_time: "18:00",
        end_time: "19:00",
        manual_price: 350,
        online_price: 370,
        status: "expired",
        is_locked: false,
        is_recurring: false,
      },
      {
        id: 307,
        pitch_id: 21,
        date: operatingDate,
        start_time: "00:00",
        end_time: "01:00",
        manual_price: 400,
        online_price: 420,
        status: "booked",
        is_locked: false,
        is_recurring: false,
        booking: {
          id: 807,
          booking_code: "MNL-DEMO-307",
          customer_name: isAr ? "فريق عمر" : "Omar Team",
          customer_phone: "01000000007",
          booking_type: "manual",
          total_price: 400,
          paid_amount: 100,
          remaining_amount: 300,
          status: "confirmed",
        },
      },
      {
        id: 302,
        pitch_id: 21,
        date: operatingDate,
        start_time: "19:00",
        end_time: "20:00",
        manual_price: 400,
        online_price: 420,
        status: "booked",
        is_locked: false,
        is_recurring: false,
        booking: {
          id: 802,
          booking_code: "MNL-DEMO-302",
          customer_name: isAr ? "كريم سليم — Alpha FC" : "Karim Selim — Alpha FC",
          customer_phone: "01000000002",
          booking_type: "manual",
          total_price: 400,
          paid_amount: 400,
          remaining_amount: 0,
          status: "confirmed",
        },
      },
      {
        id: 303,
        pitch_id: 21,
        date: operatingDate,
        start_time: "20:00",
        end_time: "21:00",
        manual_price: 400,
        online_price: 420,
        status: "booked",
        is_locked: false,
        is_recurring: false,
        booking: {
          id: 803,
          booking_code: "MNL-DEMO-303",
          customer_name: isAr
            ? "محمد عبد الرحمن إبراهيم أبو المجد"
            : "Mohamed Abdelrahman Ibrahim Abo Elmagd",
          customer_phone: "01000000003",
          booking_type: "manual",
          total_price: 400,
          paid_amount: 0,
          remaining_amount: 400,
          status: "confirmed",
        },
      },
      {
        id: 304,
        pitch_id: 21,
        date: operatingDate,
        start_time: "21:00",
        end_time: "22:00",
        manual_price: 400,
        online_price: 420,
        status: "blocked_online",
        is_locked: false,
        is_recurring: false,
      },
      {
        id: 305,
        pitch_id: 21,
        date: operatingDate,
        start_time: "22:00",
        end_time: "23:00",
        manual_price: 400,
        online_price: 420,
        status: "blocked_all",
        is_locked: false,
        is_recurring: false,
      },
      {
        id: 306,
        pitch_id: 21,
        date: operatingDate,
        start_time: "23:00",
        end_time: "00:00",
        manual_price: 400,
        online_price: 420,
        status: "booked",
        is_locked: false,
        is_recurring: true,
        recurring: {
          schedule_id: 71,
          customer_name: isAr ? "فريق الخميس" : "Thursday Crew",
          customer_phone: "01000000006",
          agreed_price: 400,
        },
        booking: {
          id: 806,
          booking_code: "REC-DEMO-306",
          customer_name: isAr ? "فريق الخميس" : "Thursday Crew",
          customer_phone: "01000000006",
          booking_type: "recurring",
          total_price: 400,
          paid_amount: null, // payment status intentionally unknown
          remaining_amount: null,
          status: "confirmed",
        },
      },
      {
        id: 309,
        pitch_id: 21,
        date: operatingDate,
        start_time: "02:00",
        end_time: "03:00",
        manual_price: 400,
        online_price: 420,
        status: "available",
        is_locked: true,
        is_recurring: false,
      },
    ],
  };
}
