import { createHmac } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { db, nowIso } from "@/lib/db";
import { env } from "@/lib/env";
import { safeEqual } from "@/lib/tokens";

export const dynamic = "force-dynamic";

/** Meta webhook verification handshake. */
export function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  if (p.get("hub.mode") === "subscribe" && env.whatsapp.verifyToken && p.get("hub.verify_token") === env.whatsapp.verifyToken) {
    return new NextResponse(p.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

const RANK: Record<string, number> = { queued: 0, sending: 1, sent: 2, delivered: 3, read: 4, failed: 5 };

type StatusUpdate = {
  id: string;
  status: "sent" | "delivered" | "read" | "failed";
  timestamp?: string;
  errors?: { title?: string; message?: string; error_data?: { details?: string } }[];
};

/** Delivery / read receipts from the WhatsApp Cloud API. */
export async function POST(request: NextRequest) {
  const raw = await request.text();
  const signature = request.headers.get("x-hub-signature-256") ?? "";
  if (!env.whatsapp.appSecret) return new NextResponse("Webhook secret not configured", { status: 503 });
  const expected = "sha256=" + createHmac("sha256", env.whatsapp.appSecret).update(raw, "utf8").digest("hex");
  if (!safeEqual(signature, expected)) return new NextResponse("Invalid signature", { status: 401 });

  let payload: { entry?: { changes?: { value?: { statuses?: StatusUpdate[] } }[] }[] };
  try {
    payload = JSON.parse(raw);
  } catch {
    return new NextResponse("Bad request", { status: 400 });
  }

  const statuses = (payload.entry ?? []).flatMap((e) => (e.changes ?? []).flatMap((c) => c.value?.statuses ?? []));
  if (!statuses.length) return NextResponse.json({ ok: true });

  const d = await db();
  for (const s of statuses) {
    const msg = await d.messages.findOne({ provider_message_id: s.id }, { projection: { _id: 0, id: 1, status: 1 } });
    if (!msg) continue;
    // Receipts can arrive out of order: never move a message backwards.
    if ((RANK[s.status] ?? 0) <= (RANK[msg.status] ?? 0) && s.status !== "failed") continue;
    const at = s.timestamp ? new Date(Number(s.timestamp) * 1000).toISOString() : new Date().toISOString();
    const update: Record<string, unknown> = { status: s.status, updated_at: nowIso() };
    if (s.status === "delivered") update.delivered_at = at;
    if (s.status === "read") update.read_at = at;
    if (s.status === "failed") {
      update.failed_at = at;
      update.error = s.errors?.[0]?.error_data?.details ?? s.errors?.[0]?.message ?? s.errors?.[0]?.title ?? "Delivery failed";
    }
    await d.messages.updateOne({ _id: msg.id }, { $set: update });
  }
  return NextResponse.json({ ok: true });
}
