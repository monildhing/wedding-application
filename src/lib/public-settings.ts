import "server-only";
import { cache } from "react";
import { SETTINGS_ID, db } from "@/lib/db";
import type { WeddingSettings } from "@/lib/types";

type PublicWeddingInfo = Pick<
  WeddingSettings,
  "groom_name" | "bride_name" | "start_date" | "end_date" | "city" | "support_phone" | "support_name" | "hashtag"
>;

/**
 * The few non-sensitive details shown on public pages (login, invitation
 * landing) before a visitor is authenticated.
 */
export const getPublicWeddingInfo = cache(async (): Promise<PublicWeddingInfo | null> => {
  try {
    return await (await db()).settings.findOne<PublicWeddingInfo>(
      { _id: SETTINGS_ID },
      { projection: { _id: 0, groom_name: 1, bride_name: 1, start_date: 1, end_date: 1, city: 1, support_phone: 1, support_name: 1, hashtag: 1 } },
    );
  } catch {
    return null;
  }
});
