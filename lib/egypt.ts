export const GOVERNORATES = [
  "Cairo", "Giza", "Alexandria", "Qalyubia", "Sharqia", "Dakahlia", "Gharbia", "Monufia", "Beheira", "Kafr El Sheikh",
  "Damietta", "Port Said", "Ismailia", "Suez", "North Sinai", "South Sinai", "Faiyum", "Beni Suef", "Minya", "Asyut",
  "Sohag", "Qena", "Luxor", "Aswan", "Red Sea", "New Valley", "Matrouh",
] as const;

export type Governorate = (typeof GOVERNORATES)[number];

/** Everywhere we deliver: the 27 governorates plus the North Coast resort strip (priced separately). */
export const DELIVERY_DESTINATIONS = [...GOVERNORATES, "North Coast"] as const;
export type DeliveryDestination = (typeof DELIVERY_DESTINATIONS)[number];

/** Delivery price per region in whole EGP, as set by the store owner. */
export const SHIPPING_REGIONS: readonly {
  id: string;
  en: string;
  ar: string;
  fee: number;
  destinations: readonly DeliveryDestination[];
}[] = [
  { id: "cairo-giza", en: "Cairo & Giza", ar: "القاهرة والجيزة", fee: 75, destinations: ["Cairo", "Giza"] },
  { id: "alex-beheira", en: "Alexandria & Beheira", ar: "الإسكندرية والبحيرة", fee: 85, destinations: ["Alexandria", "Beheira"] },
  {
    id: "delta-canal", en: "Delta & Canal", ar: "الدلتا والقناة", fee: 85,
    destinations: ["Dakahlia", "Qalyubia", "Gharbia", "Kafr El Sheikh", "Monufia", "Sharqia", "Damietta", "Ismailia", "Port Said", "Suez"],
  },
  { id: "north-upper", en: "North Upper Egypt", ar: "شمال الصعيد", fee: 100, destinations: ["Faiyum", "Beni Suef", "Minya", "Asyut", "Sohag"] },
  { id: "south-upper", en: "South Upper Egypt", ar: "جنوب الصعيد", fee: 110, destinations: ["Qena", "Luxor", "Aswan", "Red Sea", "Matrouh"] },
  { id: "north-coast", en: "North Coast", ar: "الساحل الشمالي", fee: 120, destinations: ["North Coast"] },
  { id: "sinai-valley", en: "Sinai & New Valley", ar: "سيناء والوادي الجديد", fee: 140, destinations: ["North Sinai", "South Sinai", "New Valley"] },
];

/** Delivery fee (whole EGP) for a destination, or null when it isn't one we ship to. */
export function governorateShippingFee(destination: string | null | undefined): number | null {
  const region = SHIPPING_REGIONS.find((r) => (r.destinations as readonly string[]).includes(destination ?? ""));
  return region ? region.fee : null;
}

/**
 * Egyptian mobile (010/011/012/015) or landline, with optional +20 / 0020 prefix.
 * Spaces and dashes are ignored.
 */
export function normalizeEgyptianPhone(raw: string): string | null {
  const digits = raw.replace(/[\s\-().]/g, "");
  const m = digits.match(/^(?:\+20|0020|20)?(0?1[0125]\d{8}|0?[2-9]\d{7,8})$/);
  if (!m) return null;
  const local = m[1].startsWith("0") ? m[1] : `0${m[1]}`;
  return local;
}

/** wa.me link for an Egyptian number in local format (01012345678). Empty string if it isn't one. */
export function whatsappLink(phone: string | null | undefined, text?: string) {
  const local = phone ? normalizeEgyptianPhone(phone) : null;
  if (!local || !/^01[0125]/.test(local)) return "";
  return `https://wa.me/20${local.slice(1)}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
