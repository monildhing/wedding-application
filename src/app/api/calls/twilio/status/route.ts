import { NextResponse, after, type NextRequest } from "next/server";
import { dispatchDueCalls, handleCallStatus } from "@/lib/calls/service";
import { verifyTwilioRequest } from "@/lib/calls/twilio";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Twilio call progress (ringing, answered, completed, busy, no-answer …). */
export async function POST(request: NextRequest) {
  const params = new URLSearchParams(await request.text());
  const { pathname, search, searchParams } = request.nextUrl;
  if (!verifyTwilioRequest(pathname + search, params, request.headers.get("x-twilio-signature"))) {
    return new NextResponse("Invalid signature", { status: 403 });
  }

  const duration = Number(params.get("CallDuration"));
  const lineFreed = await handleCallStatus(
    searchParams.get("call") ?? "",
    params.get("CallSid") ?? "",
    params.get("CallStatus") ?? "",
    Number.isFinite(duration) && params.has("CallDuration") ? duration : null,
  );

  // A line just became free: dial the next queued call without waiting for the scheduler.
  if (lineFreed) {
    after(() => dispatchDueCalls().catch((e) => console.error("[calls] dispatch after status failed", e)));
  }
  return new NextResponse(null, { status: 204 });
}
