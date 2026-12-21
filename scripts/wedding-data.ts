/**
 * The wedding's details, from the bride's side of the online invitation
 * (https://monildhing.github.io/monil-steffi-wedding-invitation/bride/),
 * plus the hotel rooms the families have booked.
 *
 * `npm run db:setup` writes them into an empty database and `npm run db:seed`
 * rewrites them into an existing one (see scripts/db.ts). Once guests are
 * added, change the details in the admin portal instead.
 */
import type { Contact, Hotel, WeddingEvent, WeddingSettings } from "@/lib/types";

export const VENUE = {
  name: "Paradise Bliss",
  address: "Udaipur, Rajasthan, India",
  map_url:
    "https://www.google.com/maps/place/Hotel+Paradise+Bliss/@24.6141053,73.7204119,17z/data=!4m9!3m8!1s0x3967e52bcff10535:0xad806dbb2bee3455!5m2!4m1!1i2!8m2!3d24.6141053!4d73.7204119!16s%2Fg%2F11x5l9d7qs",
};

export const SETTINGS = {
  groom_name: "Monil",
  groom_full_name: "Monil Dhing",
  groom_parents: "Azad & Ajay Dhing",
  bride_name: "Steffi",
  bride_full_name: "Steffi Khatol",
  bride_parents: "Prabha & Sushil Khatol",
  start_date: "2027-01-23",
  end_date: "2027-01-24",
  city: "Udaipur, Rajasthan",
  venue_name: VENUE.name,
  venue_address: VENUE.address,
  venue_map_url: VENUE.map_url,
  timezone: "Asia/Kolkata",
  hashtag: null,
  welcome_title: "Thank You",
  welcome_message:
    "Your love, blessings and presence mean the world to us. We cannot wait to celebrate these beautiful moments with you and create memories that will last a lifetime.",
  invitation_quote:
    "With the divine blessings of Lord Ganesha, we joyfully invite you to join us as we celebrate the beginning of a beautiful journey of love, togetherness and lifelong companionship.",
  rsvp_deadline: null,
  support_name: "Sushil Khatol",
  support_phone: "+919928800354",
  default_country: "IN",
  arrival_points: ["Maharana Pratap Airport, Udaipur (UDR)", "Udaipur City railway station (UDZ)", "Arriving by road"],
  expected_guests: null,
  expected_rooms: null,
} satisfies Partial<WeddingSettings>;

/** All at Paradise Bliss. `starts` is Indian time; the invitation gives start times only. */
export const EVENTS: (Pick<WeddingEvent, "name" | "description"> & { starts: string })[] = [
  {
    name: "Sava Haath Kaam / Tani Toran",
    starts: "2027-01-23T09:15",
    description:
      "Our celebrations begin on an auspicious note with the traditional Sava Haath Kaam and Tani Toran rituals, seeking blessings for the joyful days ahead.",
  },
  {
    name: "Carnival",
    starts: "2027-01-23T11:15",
    description:
      "Let the fun begin! Join us for a day full of masti, laughter, delicious lunch, exciting games, fun stalls and unforgettable memories.",
  },
  {
    name: "Battisi & Mayra",
    starts: "2027-01-23T15:15",
    description:
      "An auspicious family celebration. We warmly welcome Mama and the entire Nanihal as they join us with love and blessings for the Battisi & Mayra ceremonies.",
  },
  {
    name: "Tika & Pagepadni",
    starts: "2027-01-23T18:15",
    description:
      "An evening of togetherness as both families come together to exchange blessings, meet, greet and celebrate the beautiful union.",
  },
  {
    name: "Sangeet",
    starts: "2027-01-23T19:15",
    description:
      "An evening filled with music, dance, laughter and celebration! Join us as our loved ones take the stage with special dance performances to celebrate the bride and groom, followed by a delightful dinner.",
  },
  {
    name: "Jhol / Mama Chuda",
    starts: "2027-01-24T08:15",
    description:
      "A tender morning of tradition as the bride's Mama blesses her with her wedding chuda, surrounded by the love of the whole family.",
  },
  {
    name: "Barat Aagman",
    starts: "2027-01-24T11:15",
    description:
      "The big day is here! Join us in welcoming the groom's Barat to Paradise Bliss, followed by the wedding ceremony, varmala and sacred pheras.",
  },
];

/**
 * Rooms are numbered floor × 100 + n (201–204, 301–312 … 701–712); without a
 * floor they are numbered 1, 2, 3 …
 */
export const HOTELS: { hotel: Pick<Hotel, "name"> & Partial<Hotel>; floors: { floor: number | null; rooms: number }[] }[] = [
  {
    hotel: { name: "Paradise Bliss", address: VENUE.address, city: "Udaipur", map_url: VENUE.map_url },
    floors: [
      { floor: 2, rooms: 4 },
      ...[3, 4, 5, 6, 7].map((floor) => ({ floor, rooms: 12 })),
    ],
  },
  {
    hotel: {
      name: "Yois Hotel",
      address: "Udaipur, Rajasthan, India",
      city: "Udaipur",
      map_url: "https://www.google.com/maps/search/?api=1&query=Yois%20Hotel%20Udaipur",
    },
    floors: [{ floor: null, rooms: 25 }],
  },
];

/** "For any queries, please reach out to" on the invitation. */
export const CONTACTS: Pick<Contact, "name" | "role" | "phone">[] = [
  { name: "Sushil Khatol", role: "Father of the bride", phone: "+919928800354" },
  { name: "Paras Pugalia", role: "Pugalia family (Nanihal)", phone: "+919829370473" },
  { name: "Ayushi Khatol", role: "Khatol family", phone: "+919954053027" },
];
