import type { Metadata } from "next";
import Link from "next/link";
import { BedDouble, CalendarHeart, Car, ClipboardList, PhoneCall, PlaneLanding, PlaneTakeoff, Utensils } from "lucide-react";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { requireAdmin } from "@/lib/auth";
import { REPORTS } from "@/lib/reports";

export const metadata: Metadata = { title: "Reports & Exports" };

const ICONS: Record<keyof typeof REPORTS, React.ReactNode> = {
  guests: <ClipboardList />,
  "event-headcount": <CalendarHeart />,
  catering: <Utensils />,
  rooming: <BedDouble />,
  arrivals: <PlaneLanding />,
  departures: <PlaneTakeoff />,
  pending: <PhoneCall />,
  contacts: <PhoneCall />,
};

export default async function ReportsPage() {
  await requireAdmin();
  return (
    <>
      <PageHeader title="Reports & Exports" description="Download Excel workbooks for caterers, hotels, transport and your own follow-ups." />

      <Link href="/admin/reports/travel" className="card mb-6 flex items-center gap-4 p-5 transition-shadow hover:shadow-[var(--shadow-lift)]">
        <span className="grid size-12 place-items-center rounded-2xl bg-maroon text-cream">
          <Car className="size-6" />
        </span>
        <span className="flex-1">
          <span className="block font-serif text-2xl font-semibold text-maroon">Travel & pickup board</span>
          <span className="text-sm text-muted">Day-by-day arrivals and departures — mark pickups as arranged and add driver details.</span>
        </span>
        <span className="text-sm font-semibold text-maroon">Open →</span>
      </Link>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {(Object.keys(REPORTS) as (keyof typeof REPORTS)[]).map((key) => (
          <Card key={key} className="flex flex-col p-5">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gold-50 text-gold-dark [&_svg]:size-5">{ICONS[key]}</span>
              <div>
                <h2 className="font-serif text-xl font-semibold text-maroon">{REPORTS[key].title}</h2>
                <p className="mt-0.5 text-sm text-muted">{REPORTS[key].description}</p>
              </div>
            </div>
            <div className="mt-4 flex gap-2 pl-13">
              <a href={`/admin/reports/export/${key}`} className="inline-flex h-9 items-center rounded-lg bg-maroon px-3.5 text-sm font-semibold text-cream hover:bg-maroon-dark">
                Excel
              </a>
              <a href={`/admin/reports/export/${key}?format=csv`} className="inline-flex h-9 items-center rounded-lg border border-line-strong px-3.5 text-sm font-semibold hover:border-gold">
                CSV
              </a>
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
