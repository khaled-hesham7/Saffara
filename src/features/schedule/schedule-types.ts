/**
 * Schedule presentation & contract-aligned types for Suffara S10 (M04 prototype).
 *
 * Shaped directly from verified Laravel contracts A14, A18, A19 (c4b9b20)
 * in frontend-handoff/09-API-CONTRACTS.md.
 * No invented backend fields or capabilities.
 */

import type { OvernightDateUnresolvedReason } from "@/lib/format";

export type SlotAvailabilityStatus =
  | "available"
  | "booked"
  | "blocked_online"
  | "blocked_manual"
  | "blocked_all"
  | "expired"
  | "unknown";

export type PaymentDisplayState =
  | "none"
  | "paid"
  | "deposit"
  | "unpaid"
  | "unknown";

export type PaymentIntent = "unpaid" | "deposit" | "full";

export interface SchedulePitchRef {
  readonly id: number;
  readonly name: string;
  readonly sportType: string;
  readonly openingTime: string | null;
  readonly closingTime: string | null;
  readonly slotDurationMinutes: number;
}

/** Nested booking object as shaped by A14 PitchSlotResource.booking */
export interface SlotBookingSummary {
  readonly id: number;
  readonly booking_code: string | null;
  readonly customer_name: string | null;
  readonly customer_phone: string | null;
  readonly booking_type: "manual" | "online" | "recurring" | string | null;
  readonly total_price: string | number | null;
  readonly paid_amount: string | number | null;
  readonly remaining_amount: string | number | null;
  readonly status: string | null;
}

/** Nested recurring object as shaped by A14 PitchSlotResource.recurring */
export interface SlotRecurringSummary {
  readonly schedule_id: number;
  readonly customer_name: string | null;
  readonly customer_phone: string | null;
  readonly agreed_price: string | number | null;
}

/** Raw A14 PitchSlot item */
export interface RawPitchSlot {
  readonly id: number;
  readonly pitch_id: number;
  readonly date: string; // backend operating date YYYY-MM-DD
  readonly start_time: string; // HH:mm or HH:mm:ss
  readonly end_time: string; // HH:mm or HH:mm:ss
  readonly time_label?: string | null;
  readonly manual_price: string | number | null;
  readonly online_price: string | number | null;
  readonly status: SlotAvailabilityStatus;
  readonly is_locked: boolean;
  readonly is_recurring: boolean;
  readonly recurring?: SlotRecurringSummary | null;
  readonly booking?: SlotBookingSummary | null;
}

/** A14 stats summary (note: booked_slots and recurring_slots can overlap). */
export interface ScheduleStats {
  readonly total_slots: number;
  readonly available_slots: number;
  readonly booked_slots: number;
  readonly recurring_slots: number;
  readonly blocked_slots: number;
  readonly day_revenue: number | null; // booked value, NOT cash received
}

export interface ScheduleDayPayload {
  readonly pitch: { readonly id: number; readonly name: string };
  readonly date: string;
  readonly stats: ScheduleStats;
  readonly slots: readonly RawPitchSlot[];
}

export interface ResolvedScheduleSlot {
  readonly raw: RawPitchSlot;
  readonly id: number;
  readonly operatingDate: string;
  readonly actualDate: string | null;
  readonly endActualDate: string | null;
  readonly isOvernightRollover: boolean;
  readonly endsOnNextCalendarDay: boolean;
  readonly unresolvedReason: OvernightDateUnresolvedReason | null;
  readonly durationMinutes: number | null;
  readonly paymentState: PaymentDisplayState;
  readonly totalMinorUnits: number | null;
  readonly paidMinorUnits: number | null;
  readonly remainingMinorUnits: number | null;
  readonly sortKeyDate: string;
  readonly sortKeySeconds: number;
  readonly startsNewCalendarDay: boolean;
}

export type ScheduleViewMode = "normal" | "loading" | "empty" | "error" | "stale";

export type ConflictSimulationMode =
  | "none"
  | "slot_unavailable"
  | "price_changed"
  | "slot_locked"
  | "operation_failed";

export interface ManualBookingDraft {
  customerName: string;
  customerPhone: string;
  paymentIntent: PaymentIntent | "";
  depositInput: string;
  notes: string;
}

export interface ManualBookingFieldErrors {
  customerName?: string;
  customerPhone?: string;
  paymentIntent?: string;
  depositInput?: string;
}

export interface ManualBookingEvaluation {
  readonly isValid: boolean;
  readonly errors: ManualBookingFieldErrors;
  readonly manualPriceMinor: number | null;
  readonly paidMinor: number | null;
  readonly remainingMinor: number | null;
  readonly depositPayloadMinor: number | null;
}
