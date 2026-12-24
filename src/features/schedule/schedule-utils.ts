import {
  formatCurrency,
  normalizeDigits,
  resolveActualCalendarDate,
} from "@/lib/format";
import { parseExactDecimalInput } from "@/lib/money";
import type { Locale } from "@/i18n/config";
import type {
  ManualBookingDraft,
  ManualBookingEvaluation,
  ManualBookingFieldErrors,
  PaymentDisplayState,
  RawPitchSlot,
  ResolvedScheduleSlot,
  SlotBookingSummary,
} from "./schedule-types";

function parseClockSeconds(clock: string | null | undefined): number | null {
  if (!clock) {
    return null;
  }
  const match = normalizeDigits(clock.trim()).match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) {
    return null;
  }
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  const ss = match[3] !== undefined ? Number(match[3]) : 0;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) {
    return null;
  }
  return hh * 3600 + mm * 60 + ss;
}

export function addDaysToIsoDate(isoDate: string, deltaDays: number): string {
  const match = normalizeDigits(isoDate.trim()).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return isoDate;
  }
  const utc = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  );
  utc.setUTCDate(utc.getUTCDate() + deltaDays);
  const y = String(utc.getUTCFullYear()).padStart(4, "0");
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function computeDurationMinutes(
  startTime: string | null | undefined,
  endTime: string | null | undefined
): number | null {
  const startSec = parseClockSeconds(startTime);
  const endSec = parseClockSeconds(endTime);
  if (startSec === null || endSec === null) {
    return null;
  }
  let diff = endSec - startSec;
  if (diff <= 0) {
    diff += 86_400;
  }
  const minutes = Math.round(diff / 60);
  return minutes > 0 && minutes < 1440 ? minutes : null;
}

function parseApiMoneyToMinor(
  value: string | number | null | undefined
): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const raw = typeof value === "number" ? String(value) : value;
  const parsed = parseExactDecimalInput(raw, { maxDecimals: 2 });
  return parsed.status === "valid" ? parsed.minorUnits : null;
}

/**
 * Formats integer minor units (piasters) as EGP currency without floating-point drift.
 */
export function formatMinorCurrency(
  minorUnits: number | null | undefined,
  locale: Locale,
  currency = "EGP"
): string {
  if (minorUnits === null || minorUnits === undefined || !Number.isFinite(minorUnits)) {
    return locale === "ar" ? "غير متاح" : "Unavailable";
  }
  return formatCurrency(minorUnits / 100, locale, currency);
}

/**
 * Derives payment state STRICTLY from explicit numeric payment fields.
 * NEVER infers paid/unpaid from booking status or slot status!
 */
export function derivePaymentDisplayState(
  booking: SlotBookingSummary | null | undefined
): {
  paymentState: PaymentDisplayState;
  totalMinorUnits: number | null;
  paidMinorUnits: number | null;
  remainingMinorUnits: number | null;
} {
  if (!booking) {
    return {
      paymentState: "none",
      totalMinorUnits: null,
      paidMinorUnits: null,
      remainingMinorUnits: null,
    };
  }

  const totalMinor = parseApiMoneyToMinor(booking.total_price);
  const paidMinor = parseApiMoneyToMinor(booking.paid_amount);
  const remainingMinor = parseApiMoneyToMinor(booking.remaining_amount);

  if (totalMinor === null || paidMinor === null || remainingMinor === null) {
    return {
      paymentState: "unknown",
      totalMinorUnits: totalMinor,
      paidMinorUnits: paidMinor,
      remainingMinorUnits: remainingMinor,
    };
  }

  // Consistency check: if paid + remaining !== total, surface unknown instead of guessing
  if (paidMinor + remainingMinor !== totalMinor) {
    return {
      paymentState: "unknown",
      totalMinorUnits: totalMinor,
      paidMinorUnits: paidMinor,
      remainingMinorUnits: remainingMinor,
    };
  }

  if (paidMinor === 0 && remainingMinor === totalMinor && totalMinor > 0) {
    return {
      paymentState: "unpaid",
      totalMinorUnits: totalMinor,
      paidMinorUnits: paidMinor,
      remainingMinorUnits: remainingMinor,
    };
  }

  if (remainingMinor === 0 && paidMinor === totalMinor) {
    return {
      paymentState: "paid",
      totalMinorUnits: totalMinor,
      paidMinorUnits: paidMinor,
      remainingMinorUnits: remainingMinor,
    };
  }

  if (paidMinor > 0 && remainingMinor > 0) {
    return {
      paymentState: "deposit",
      totalMinorUnits: totalMinor,
      paidMinorUnits: paidMinor,
      remainingMinorUnits: remainingMinor,
    };
  }

  return {
    paymentState: "unknown",
    totalMinorUnits: totalMinor,
    paidMinorUnits: paidMinor,
    remainingMinorUnits: remainingMinor,
  };
}

/**
 * Resolves D29 actual calendar dates using verified opening & closing times,
 * preserves original slot identity & backend operating date, sorts chronologically,
 * and marks calendar-day separator boundaries.
 */
export function resolveScheduleSlotsChronologically(
  slots: readonly RawPitchSlot[],
  operatingDate: string,
  openingTime: string | null | undefined,
  closingTime: string | null | undefined
): readonly ResolvedScheduleSlot[] {
  const mapped = slots.map((raw, index) => {
    const startSec = parseClockSeconds(raw.start_time);
    const endSec = parseClockSeconds(raw.end_time);
    const d29 = resolveActualCalendarDate(
      operatingDate,
      raw.start_time,
      openingTime,
      closingTime
    );

    const actualDate = d29.status === "resolved" ? d29.actualDate : null;
    const isOvernightRollover =
      d29.status === "resolved" ? d29.isOvernightRollover : false;
    const endsOnNextCalendarDay =
      actualDate !== null &&
      startSec !== null &&
      endSec !== null &&
      endSec <= startSec;
    const endActualDate =
      actualDate === null
        ? null
        : endsOnNextCalendarDay
        ? addDaysToIsoDate(actualDate, 1)
        : actualDate;

    const payment = derivePaymentDisplayState(raw.booking);

    return {
      index,
      item: {
        raw,
        id: raw.id,
        operatingDate: raw.date,
        actualDate,
        endActualDate,
        isOvernightRollover,
        endsOnNextCalendarDay,
        unresolvedReason: d29.status === "unresolved" ? d29.reason : null,
        durationMinutes: computeDurationMinutes(raw.start_time, raw.end_time),
        paymentState: payment.paymentState,
        totalMinorUnits: payment.totalMinorUnits,
        paidMinorUnits: payment.paidMinorUnits,
        remainingMinorUnits: payment.remainingMinorUnits,
        sortKeyDate: actualDate ?? "9999-99-99",
        sortKeySeconds: startSec ?? 99_999,
        startsNewCalendarDay: false,
      } satisfies ResolvedScheduleSlot,
    };
  });

  mapped.sort((a, b) => {
    if (a.item.sortKeyDate !== b.item.sortKeyDate) {
      return a.item.sortKeyDate.localeCompare(b.item.sortKeyDate);
    }
    if (a.item.sortKeySeconds !== b.item.sortKeySeconds) {
      return a.item.sortKeySeconds - b.item.sortKeySeconds;
    }
    if (a.item.id !== b.item.id) {
      return a.item.id - b.item.id;
    }
    return a.index - b.index;
  });

  let previousActualDate: string | null = null;
  return mapped.map(({ item }) => {
    const startsNewCalendarDay =
      item.actualDate !== null &&
      previousActualDate !== null &&
      item.actualDate !== previousActualDate;
    if (item.actualDate !== null) {
      previousActualDate = item.actualDate;
    }
    return startsNewCalendarDay
      ? { ...item, startsNewCalendarDay: true }
      : item;
  });
}

export function isSlotEligibleForManualBooking(slot: ResolvedScheduleSlot): boolean {
  if (slot.raw.is_locked || slot.raw.is_recurring) {
    return false;
  }
  if (slot.unresolvedReason !== null) {
    return false;
  }
  return slot.raw.status === "available" || slot.raw.status === "blocked_online";
}

/**
 * Exact-decimal validation & balance calculation for S10 manual booking draft (A18).
 * - Uses integer minor units via parseExactDecimalInput (zero floating-point math).
 * - Never preselects a payment choice.
 * - EGP 400 examples: unpaid -> 400 due, deposit 100 -> 300 due, full -> 0 due.
 */
export function evaluateManualBookingDraft(
  draft: ManualBookingDraft,
  manualPriceRaw: string | number | null | undefined,
  locale: Locale
): ManualBookingEvaluation {
  const errors: ManualBookingFieldErrors = {};
  const manualPriceMinor = parseApiMoneyToMinor(manualPriceRaw);

  const name = draft.customerName.trim();
  if (!name) {
    errors.customerName =
      locale === "ar" ? "اسم العميل مطلوب." : "Customer name is required.";
  } else if (name.length > 100) {
    errors.customerName =
      locale === "ar"
        ? "اسم العميل يجب ألا يزيد عن 100 حرف."
        : "Customer name must be 100 characters or fewer.";
  }

  const normalizedPhone = normalizeDigits(draft.customerPhone.trim());
  if (!normalizedPhone) {
    errors.customerPhone =
      locale === "ar" ? "رقم هاتف العميل مطلوب." : "Customer phone is required.";
  } else if (normalizedPhone.length > 20 || !/^[+]?\d[\d\s-]{6,}$/.test(normalizedPhone)) {
    errors.customerPhone =
      locale === "ar"
        ? "أدخل رقم هاتف صحيحاً (حتى 20 حرفاً مع الحفاظ على الصفر البادئ)."
        : "Enter a valid phone number (max 20 characters, keeping leading zero).";
  }

  if (draft.paymentIntent === "") {
    errors.paymentIntent =
      locale === "ar"
        ? "اختر طريقة الدفع صراحةً قبل المتابعة (لا يوجد اختيار افتراضي)."
        : "Choose a payment intent explicitly before continuing (no default is preselected).";
  }

  let paidMinor: number | null = null;
  let remainingMinor: number | null = null;
  let depositPayloadMinor: number | null = null;

  if (manualPriceMinor !== null) {
    if (draft.paymentIntent === "unpaid") {
      paidMinor = 0;
      remainingMinor = manualPriceMinor;
      depositPayloadMinor = 0;
    } else if (draft.paymentIntent === "full") {
      paidMinor = manualPriceMinor;
      remainingMinor = 0;
      depositPayloadMinor = manualPriceMinor;
    } else if (draft.paymentIntent === "deposit") {
      const parsedDeposit = parseExactDecimalInput(draft.depositInput, {
        maxDecimals: 2,
        allowNegative: false,
      });

      if (parsedDeposit.status === "empty") {
        errors.depositInput =
          locale === "ar"
            ? "أدخل قيمة العربون."
            : "Enter the deposit amount.";
      } else if (parsedDeposit.status === "invalid") {
        const msgByReason: Record<string, Record<Locale, string>> = {
          scientific_notation: {
            ar: "الصيغة العلمية غير مدعومة (مثل 1e2).",
            en: "Scientific notation (e.g. 1e2) is not accepted.",
          },
          hex_notation: {
            ar: "الصيغة الست عشرية غير مدعومة.",
            en: "Hexadecimal notation is not accepted.",
          },
          invalid_separator: {
            ar: "استخدم نقطة عشرية واحدة فقط بدون فواصل آلاف أو مسافات.",
            en: "Use a single decimal point without commas or spaces.",
          },
          unsupported_precision: {
            ar: "الحد الأقصى خانـتان عشريتان فقط (قروش).",
            en: "Maximum 2 decimal places allowed.",
          },
          negative_not_allowed: {
            ar: "لا يمكن إدخال مبلغ سالب.",
            en: "Negative amounts are not allowed.",
          },
          invalid_format: {
            ar: "أدخل مبلغاً رقمياً صالحاً.",
            en: "Enter a valid numeric amount.",
          },
        };
        errors.depositInput = msgByReason[parsedDeposit.reason][locale];
      } else if (parsedDeposit.minorUnits > manualPriceMinor) {
        errors.depositInput =
          locale === "ar"
            ? "لا يمكن أن يتجاوز العربون السعر اليدوي."
            : "Deposit cannot exceed the manual price.";
      } else if (parsedDeposit.minorUnits === 0) {
        errors.depositInput =
          locale === "ar"
            ? "للمبلغ الصفري اختر «بدون دفع» بدلاً من عربون."
            : "For zero payment, choose Unpaid instead of Deposit.";
      } else if (parsedDeposit.minorUnits === manualPriceMinor) {
        errors.depositInput =
          locale === "ar"
            ? "لسداد كامل المبلغ اختر «دفع كامل» بدلاً من عربون."
            : "For the full amount, choose Full payment instead of Deposit.";
      } else {
        paidMinor = parsedDeposit.minorUnits;
        remainingMinor = manualPriceMinor - parsedDeposit.minorUnits;
        depositPayloadMinor = parsedDeposit.minorUnits;
      }
    }
  }

  return {
    isValid: Object.keys(errors).length === 0 && manualPriceMinor !== null,
    errors,
    manualPriceMinor,
    paidMinor,
    remainingMinor,
    depositPayloadMinor,
  };
}

/** Stale-response guard so late responses never overwrite active pitch/date. */
export function isRequestCurrent(
  requestToken: number,
  activeToken: number
): boolean {
  return requestToken === activeToken;
}
