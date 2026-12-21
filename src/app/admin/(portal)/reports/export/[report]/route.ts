import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { REPORTS, buildReport, type ReportKey } from "@/lib/reports";
import { toCsv, toXlsx } from "@/lib/spreadsheet";

export async function GET(request: NextRequest, { params }: RouteContext<"/admin/reports/export/[report]">) {
  const { report } = await params;
  if (!(report in REPORTS) && report !== "event-guests") return NextResponse.json({ error: "Unknown report" }, { status: 404 });

  await requireAdmin();
  const { title, sheets } = await buildReport(report as ReportKey, request.nextUrl.searchParams);
  const stamp = new Date().toISOString().slice(0, 10);
  const base = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${stamp}`;

  if (request.nextUrl.searchParams.get("format") === "csv") {
    return new NextResponse(toCsv(sheets[0] ?? { name: "Empty", columns: [], rows: [] }), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${base}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  }

  const body = await toXlsx(sheets, title);
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${base}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
