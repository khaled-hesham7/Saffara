import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { PitchDetailClient } from "@/features/discovery/components/PitchDetailClient";
import type { PlayerPitchDetail } from "@/features/discovery/adapters/types";
import type { PlayingDateAvailabilityPayload, ResolvedPlayingSlot, } from "@/features/discovery/playing-date";
vi.mock("next/navigation", () => ({
    useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
    usePathname: () => "/en/pitches/134",
    useSearchParams: () => new URLSearchParams(),
}));
const PITCH_134_SAMPLE: PlayerPitchDetail = {
    id: 134,
    name: "Champions 7-a-side",
    description: "Outdoor floodlit pitch",
    sportType: "football",
    courtSize: "7v7",
    surfaceType: "Artificial Grass",
    isIndoor: false,
    onlineDayPrice: 255,
    onlineNightPrice: 335,
    nightStartAt: "17:00",
    openingTime: "08:00",
    closingTime: "23:00",
    slotDurationMinutes: 60,
    venueTimeZone: "Africa/Cairo",
    currency: "EGP",
    countryCode: "EG",
    amenities: ["Night lighting"],
    images: [],
    videos: [],
    distanceKm: null,
    venue: {
        id: 45,
        name: "Safwa Maamoura",
        city: "Alexandria",
        address: "Sports Street",
        phone: "01200000045",
        description: null,
        logoUrl: null,
        latitude: null,
        longitude: null,
    },
};
function makeSlot(overrides: Partial<ResolvedPlayingSlot> & {
    id: number;
    actualDate: string;
    startTime: string;
    endTime: string;
}): ResolvedPlayingSlot {
    const endActualDate = overrides.endActualDate ??
        (overrides.endTime <= overrides.startTime
            ? addOneDay(overrides.actualDate)
            : overrides.actualDate);
    return {
        operatingDate: overrides.actualDate,
        isOvernightRollover: false,
        unresolvedDateReason: null,
        timeLabel: `${overrides.startTime} - ${overrides.endTime}`,
        onlinePrice: 335,
        currency: "EGP",
        endActualDate,
        endsOnNextCalendarDay: endActualDate !== overrides.actualDate,
        eligibility: "selectable",
        ...overrides,
    };
}
function addOneDay(iso: string): string {
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + 1));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}
function makePayload(playingDate: string, slots: ResolvedPlayingSlot[], extra?: Partial<PlayingDateAvailabilityPayload>): PlayingDateAvailabilityPayload {
    return {
        playingDate,
        pitch: { id: 134, name: "Champions 7-a-side" },
        coverageStatus: "complete",
        partialReasons: [],
        requestedOperatingDates: [playingDate],
        failedOperatingDates: [],
        skippedOperatingDates: [],
        slots,
        ...extra,
    };
}
const DEC_28_LIVE_LIKE = makePayload("2026-12-28", [
    makeSlot({ id: 146739, actualDate: "2026-12-28", startTime: "16:00", endTime: "17:00", onlinePrice: 255 }),
    // Gap: 17:00–19:00 unavailable!
    makeSlot({ id: 146742, actualDate: "2026-12-28", startTime: "19:00", endTime: "20:00", onlinePrice: 335 }),
    makeSlot({ id: 146743, actualDate: "2026-12-28", startTime: "20:00", endTime: "21:00", onlinePrice: 335 }),
    makeSlot({ id: 146744, actualDate: "2026-12-28", startTime: "21:00", endTime: "22:00", onlinePrice: 335 }),
    makeSlot({ id: 146745, actualDate: "2026-12-28", startTime: "22:00", endTime: "23:00", onlinePrice: 335 }),
]);
afterEach(() => {
    vi.restoreAllMocks();
});
const day = '2026-12-28', tom = '2026-12-29';
const mount = (data = DEC_28_LIVE_LIKE) => { render(<PitchDetailClient locale="en" pitch={{ ...PITCH_134_SAMPLE, closingTime: "03:00" }} initialDate={day} todayIsoDate={day} initialAvailability={data} initialSlotsError={null} source="live"/>); return userEvent.setup(); };
const btn = (name: RegExp) => screen.getByRole("button", { name });
const call = () => Boolean(screen.queryByRole("link", { name: /Call to confirm time and price/i }));
const res = (data: PlayingDateAvailabilityPayload) => new Response(JSON.stringify({ ok: true, source: "live", data }), { status: 200, headers: { "Content-Type": "application/json" } });
const next = makePayload(day, DEC_28_LIVE_LIKE.slots.map(s => s.id === 146743 ? { ...s, onlinePrice: 380 } : s));
const refresh = /Refresh times/i;
const pair = async (user: ReturnType<typeof userEvent.setup>) => { await user.click(btn(/7:00 PM.*8:00 PM/i)); await user.click(btn(/8:00 PM.*9:00 PM/i)); };
afterEach(() => { vi.unstubAllGlobals(); });
for (const kind of ['refresh again', 'add adjacent period', 'trim unchanged period']) {
    it('keeps price change pending after ' + kind, async () => {
        vi.stubGlobal("fetch", vi.fn(async () => res(next)));
        const user = mount();
        await pair(user);
        await user.click(btn(refresh));
        await screen.findByRole('button', { name: /Confirm updated price|Accept updated/i });
        expect(call()).toBe(false);
        await user.click(btn(kind === 'refresh again' ? refresh : kind === 'add adjacent period' ? /9:00 PM.*10:00 PM/i : /7:00 PM.*8:00 PM/i));
        await waitFor(() => expect(Boolean(screen.queryByRole('button', { name: /8:00 PM.*9:00 PM/i }))).toBe(true));
        expect(call()).toBe(false);
    });
}
it('respects clear while refresh is pending', async () => {
    let finish!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(resolve => { finish = resolve; })));
    const user = mount();
    await pair(user);
    await user.click(btn(refresh));
    await user.click(within(document.getElementById('s04-contact-section')!).getByRole('button', { name: /Clear selection/i }));
    expect(call()).toBe(false);
    finish(res(DEC_28_LIVE_LIKE));
    await screen.findByRole('button', { name: /8:00 PM.*9:00 PM/i });
    expect(document.querySelectorAll("button[aria-pressed=true]").length).toBe(0);
});
const s23 = makeSlot({ id: 1, actualDate: day, startTime: "23:00", endTime: "00:00" });
const s00 = makeSlot({ id: 2, actualDate: tom, operatingDate: day, startTime: "00:00", endTime: "01:00", isOvernightRollover: true });
const s01 = makeSlot({ ...s00, id: 3, actualDate: tom, startTime: "01:00", endTime: "02:00" });
const night = makePayload(day, [s23]);
const nextNight = makePayload(tom, [s00, s01]);
async function midnight(user: ReturnType<typeof userEvent.setup>) {
    await user.click(btn(/11:00 PM.*12:00 AM/i));
    await user.click(btn(/Load times after midnight/i));
    await user.click(await screen.findByRole("button", { name: /12:00 AM.*1:00 AM/i }));
    expect(call()).toBe(true);
}
it('allows third consecutive period after 01:00', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => res(nextNight)));
    const user = mount(night);
    await midnight(user);
    expect(!!screen.queryByRole('button', { name: /1:00 AM.*2:00 AM/i })).toBe(true);
});
it('does not allow reselecting a removed midnight slot from its previous snapshot', async () => {
    const f = vi.fn().mockResolvedValueOnce(res(nextNight)).mockResolvedValueOnce(res(night)).mockResolvedValueOnce(res(makePayload(tom, [])));
    vi.stubGlobal("fetch", f);
    const user = mount(night);
    await midnight(user);
    await user.click(btn(refresh));
    await screen.findByText(/no longer in the online list/i);
    expect(call()).toBe(false);
    const gone = screen.queryByRole('button', { name: /12:00 AM.*1:00 AM/i });
    if (gone)
        await user.click(gone);
    expect(call()).toBe(false);
});

it('does not verify a retained midnight slot if its read fails while another price changes', async () => {
  const s22 = makeSlot({id:4,actualDate:day,startTime:"22:00",endTime:"23:00"});
  const start = makePayload(day,[s22,s23]);
  const changed = makePayload(day,[s22,{...s23,onlinePrice:380}]);
  const f = vi.fn().mockResolvedValueOnce(res(nextNight))
    .mockResolvedValueOnce(res(changed)).mockRejectedValueOnce(new Error('next day offline'));
  vi.stubGlobal('fetch',f);
  const user = mount(start);
  await midnight(user);
  await user.click(btn(refresh));
  await waitFor(()=>expect(f).toHaveBeenCalledTimes(3));
  expect(call()).toBe(false);
  await user.click(await screen.findByRole('button',{name:/10:00 PM.*11:00 PM/i}));
  const accept = screen.queryByRole('button',{name:/Confirm updated price|Accept updated/i});
  if (accept) await user.click(accept);
  expect(call()).toBe(false);
});

it('does not allow a previously loaded but unselected midnight slot to survive a refresh that removes it', async () => {
  let available = true;
  vi.stubGlobal('fetch', vi.fn(async (url:string) => {
    if (String(url).includes('playing_date='+tom)) {
      return res(available ? nextNight : makePayload(tom,[]));
    }
    return res(night);
  }));
  const user=mount(night);
  await user.click(btn(/11:00 PM.*12:00 AM/i));
  await user.click(btn(/Load times after midnight/i));
  await screen.findByRole("button",{name:/12:00 AM.*1:00 AM/i});
  available=false;
  await user.click(btn(refresh));
  await screen.findByRole("button",{name:/11:00 PM.*12:00 AM/i});
  const stale = screen.queryByRole('button',{name:/12:00 AM.*1:00 AM/i});
  if(stale) await user.click(stale);
  const selected = document.querySelectorAll('button[aria-pressed="true"]:not([aria-label])');
  expect(selected.length===2 && call()).toBe(false);
});

it('keeps the range unverified if a second refresh fails before price acceptance', async () => {
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(res(next)).mockRejectedValueOnce(new Error('offline')));
  const user=mount();
  await pair(user);
  await user.click(btn(refresh));
  await screen.findByRole('button',{name:/Confirm updated price|Accept updated/i});
  await user.click(btn(refresh));
  expect(call()).toBe(false);
  const accept=screen.queryByRole('button',{name:/Confirm updated price|Accept updated/i});
  if(accept) await user.click(accept);
  expect(call()).toBe(false);
});
