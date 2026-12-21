import { NextResponse, type NextRequest } from "next/server";
import { endSession } from "@/lib/session";

export async function POST(request: NextRequest) {
  await endSession();
  const to = request.nextUrl.searchParams.get("to") === "admin" ? "/admin/login" : "/login";
  return NextResponse.redirect(new URL(to, request.url), { status: 303 });
}
