import { NextResponse, type NextRequest } from "next/server";
import { PHRASES } from "@/lib/calls/agent";
import { answerCall, continueCall, type CallReply } from "@/lib/calls/service";
import { twimlResponse, twimlSayAndHangUp, twimlSayAndListen, verifyTwilioRequest } from "@/lib/calls/twilio";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Twilio voice webhook. Without `turn` the guest just picked up (we greet);
 * with `turn` it carries their spoken reply (SpeechResult). Answers with TwiML
 * that speaks the agent's words and listens for the next reply.
 */
export async function POST(request: NextRequest) {
  const params = new URLSearchParams(await request.text());
  const { pathname, search, searchParams } = request.nextUrl;
  if (!verifyTwilioRequest(pathname + search, params, request.headers.get("x-twilio-signature"))) {
    return new NextResponse("Invalid signature", { status: 403 });
  }

  const callId = searchParams.get("call") ?? "";
  const sid = params.get("CallSid") ?? "";
  const turn = searchParams.get("turn");

  let reply: CallReply;
  try {
    reply = turn === null ? await answerCall(callId, sid) : await continueCall(callId, sid, Number(turn), params.get("SpeechResult") ?? "");
  } catch (e) {
    console.error("[calls] voice webhook failed", callId, e);
    return twimlResponse(twimlSayAndHangUp(PHRASES["en-IN"].trouble, "en-IN"));
  }

  if (reply.hangup) return twimlResponse(twimlSayAndHangUp(reply.say, reply.language));
  const action = `${env.calls.publicUrl}/api/calls/twilio/voice?call=${encodeURIComponent(callId)}&turn=${reply.turn}`;
  return twimlResponse(twimlSayAndListen(reply.say, reply.language, action, reply.hints));
}
