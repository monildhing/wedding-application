import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/min";

/**
 * Normalises user input to E.164 (+919876543210). Numbers without a country
 * code are interpreted in `defaultCountry` (India by default).
 * Returns null when the number is not valid.
 */
export function toE164(input: string | null | undefined, defaultCountry: string = "IN"): string | null {
  if (!input) return null;
  const cleaned = input.trim().replace(/^00/, "+");
  if (!cleaned) return null;
  const parsed = parsePhoneNumberFromString(cleaned, defaultCountry as CountryCode);
  if (!parsed || !parsed.isValid()) return null;
  return parsed.number;
}

/** Human-friendly formatting, e.g. +91 98765 43210 */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return "";
  const parsed = parsePhoneNumberFromString(e164);
  return parsed ? parsed.formatInternational() : e164;
}

/** wa.me expects digits only, without the leading + */
export function whatsappLink(e164: string, text?: string) {
  const digits = e164.replace(/[^0-9]/g, "");
  const query = text ? `?text=${encodeURIComponent(text)}` : "";
  return `https://wa.me/${digits}${query}`;
}

export function telLink(phone: string) {
  return `tel:${phone.replace(/[^0-9+]/g, "")}`;
}
