/**
 * Isolated synthetic fixtures shaped strictly from Laravel c4b9b20 resources:
 * - ExploreVenueResource.php (A42)
 * - PlayerPitchDetailResource.php (A43)
 * - PlayerPitchExploreController::availableSlots (A44)
 *
 * TEST-ONLY — never imported by production code and never contains real customer data.
 */

export const FIXTURE_A42_VALID = {
  success: true,
  message: "Synthetic explore fixture.",
  meta: {
    applied_filters: {
      has_coordinates: true,
      latitude: 30.0444,
      longitude: 31.2357,
      sport_type: "football",
      city: "Cairo",
      date: "2026-12-24",
      time: "23:00",
      time_from: null,
      time_to: null,
      sort: "distance",
    },
    pagination: {
      current_page: 2,
      per_page: 10,
      total: 15,
      last_page: 2,
    },
  },
  data: [
    {
      id: 10,
      name: "Sample Club (fixture)",
      slug: "sample-club",
      city: "Cairo",
      address: "10 Example Street",
      phone: "01000000003",
      logo_url: null,
      distance_km: 0, // zero distance must be preserved!
      sports_available: ["football"],
      starting_price: 0, // zero starting price must be preserved!
      pitches_count: 1,
      pitches: [
        {
          id: 21,
          name: "Court 1",
          sport_type: "football",
          court_size: null,
          surface_type: "artificial",
          is_indoor: false,
          online_day_price: 0,
          online_night_price: 420,
          starting_price: 0,
          primary_image_url: null,
        },
      ],
    },
  ],
};

export const FIXTURE_A42_EMPTY = {
  success: true,
  message: "No venues matched.",
  meta: {
    applied_filters: {
      has_coordinates: false,
      latitude: null,
      longitude: null,
      sport_type: null,
      city: "Aswan",
      date: null,
      time: null,
      time_from: null,
      time_to: null,
      sort: "-created_at",
    },
    pagination: {
      current_page: 1,
      per_page: 15,
      total: 0,
      last_page: 1,
    },
  },
  data: [],
};

export const FIXTURE_A43_VALID = {
  success: true,
  data: {
    id: 21,
    name: "Court 1",
    description: "Outdoor 5-a-side fixture court",
    sport_type: "football",
    court_size: "5x5",
    surface_type: "artificial",
    is_indoor: false,
    online_day_price: 0,
    online_night_price: 420.5,
    night_start_at: "17:00",
    opening_time: "18:00",
    closing_time: "03:00",
    slot_duration_minutes: 60,
    amenities: ["lighting", "parking"],
    images: [{ id: 61, url: "https://media.example.test/61.jpg" }],
    videos: [
      { id: 71, url: "https://media.example.test/71.mp4", mime_type: "video/mp4" },
    ],
    distance_km: 0,
    venue: {
      id: 10,
      name: "Sample Club (fixture)",
      city: "Cairo",
      address: "10 Example Street",
      phone: "01000000003",
      description: null,
      logo_url: null,
      latitude: 0,
      longitude: 31.2357,
    },
  },
};

export const FIXTURE_A44_OVERNIGHT = {
  success: true,
  data: {
    pitch: {
      id: 21,
      name: "Court 1",
    },
    date: "2026-12-24",
    available_count: 3,
    slots: [
      {
        id: 301,
        date: "2026-12-24",
        start_time: "23:00",
        end_time: "00:00",
        time_label: "23:00 - 00:00",
        online_price: 420,
      },
      {
        id: 302,
        date: "2026-12-24", // Backend keeps operating date for overnight slot (D29)
        start_time: "00:00",
        end_time: "01:00",
        time_label: "00:00 - 01:00",
        online_price: 0, // Zero price preserved!
      },
      {
        id: 303,
        date: "2026-12-24",
        start_time: "01:00",
        end_time: "02:00",
        time_label: "01:00 - 02:00",
        online_price: null, // Explicit null preserved distinctly from 0 and missing!
      },
    ],
  },
};
