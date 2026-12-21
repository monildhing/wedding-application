"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import Papa from "papaparse";
import { CheckCircle2, Download, FileSpreadsheet, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { importGuests, type ImportRow } from "../actions";

const COLUMNS = [
  "family",
  "salutation",
  "side",
  "relationship",
  "city",
  "first_name",
  "last_name",
  "phone",
  "email",
  "age_group",
  "primary",
  "needs_room",
  "vip",
  "tags",
  "notes",
] as const;

const SAMPLE = [
  ["Shah Family", "Mr. & Mrs. Rajesh Shah and family", "groom", "Mama", "Mumbai", "Rajesh", "Shah", "+91 98765 43210", "", "adult", "yes", "yes", "no", "elders", ""],
  ["Shah Family", "", "", "", "", "Meena", "Shah", "", "", "adult", "no", "yes", "", "", ""],
  ["Shah Family", "", "", "", "", "Vihaan", "Shah", "", "", "child", "no", "yes", "", "", ""],
  ["Patel Family", "Mr. Hemant Patel", "bride", "Family friends", "Ahmedabad", "Hemant", "Patel", "9876500000", "", "adult", "yes", "no", "", "local", ""],
];

const truthy = (v: string | undefined) => /^(y|yes|true|1|x)$/i.test((v ?? "").trim());
const normaliseHeader = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

function toRows(records: Record<string, string>[]): ImportRow[] {
  let lastFamily = "";
  return records
    .map((r) => {
      const family = (r.family ?? r.family_name ?? "").trim() || lastFamily;
      lastFamily = family;
      return {
        family,
        salutation: r.salutation ?? "",
        side: ((r.side ?? "").toLowerCase().trim() || "both") as ImportRow["side"],
        relationship: r.relationship ?? r.relation ?? "",
        city: r.city ?? "",
        first_name: (r.first_name ?? r.name ?? "").trim(),
        last_name: r.last_name ?? r.surname ?? "",
        phone: r.phone ?? r.mobile ?? r.whatsapp ?? "",
        email: r.email ?? "",
        age_group: ((r.age_group ?? "adult").toLowerCase().trim() || "adult") as ImportRow["age_group"],
        primary: truthy(r.primary),
        needs_room: r.needs_room === undefined || r.needs_room === "" ? true : truthy(r.needs_room),
        vip: truthy(r.vip),
        tags: r.tags ?? "",
        notes: r.notes ?? "",
      };
    })
    .filter((r) => r.first_name);
}

export function ImportClient() {
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState<{ families: number; guests: number; errors: string[] } | null>(null);
  const [pending, start] = useTransition();
  const toast = useToast();

  const downloadTemplate = () => {
    const csv = Papa.unparse({ fields: [...COLUMNS], data: SAMPLE });
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "guest-list-template.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const onFile = (file: File) => {
    setFileName(file.name);
    setResult(null);
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: normaliseHeader,
      complete: (res) => {
        const parsed = toRows(res.data);
        if (!parsed.length) toast.error("No guests found", "Check that the file has a header row with first_name and family columns.");
        setRows(parsed);
      },
      error: (err) => toast.error("Could not read the file", err.message),
    });
  };

  const families = rows ? new Set(rows.map((r) => r.family.toLowerCase())).size : 0;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader
          title="1. Prepare your spreadsheet"
          description="One row per guest. Rows with the same family name become one family (a blank family cell continues the family above)."
          icon={<FileSpreadsheet />}
        />
        <CardBody className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-1.5">
            {COLUMNS.map((c) => (
              <code key={c} className="rounded-md bg-ivory px-2 py-0.5 text-xs ring-1 ring-line">
                {c}
              </code>
            ))}
          </div>
          <p className="text-sm text-muted">
            <b>side</b>: bride / groom / both · <b>age_group</b>: adult / child / infant · <b>primary</b>, <b>needs_room</b>, <b>vip</b>: yes / no. Phone numbers without a country code are treated as Indian (+91).
          </p>
          <div>
            <Button variant="secondary" icon={<Download />} onClick={downloadTemplate}>
              Download template
            </Button>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="2. Upload CSV" description="Export from Excel or Google Sheets as .csv" icon={<Upload />} />
        <CardBody>
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line-strong bg-ivory/50 px-6 py-10 text-center hover:border-gold">
            <Upload className="size-6 text-gold-dark" />
            <span className="font-semibold">{fileName || "Choose a CSV file"}</span>
            <span className="text-sm text-muted">or drop it here</span>
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
        </CardBody>
      </Card>

      {rows && rows.length > 0 && !result && (
        <Card>
          <CardHeader
            title="3. Review & import"
            description={`${families} families · ${rows.length} guests found`}
            action={
              <Button
                loading={pending}
                onClick={() =>
                  start(async () => {
                    const r = await importGuests(rows);
                    if (r.ok && r.data) {
                      setResult(r.data);
                      toast.success(r.message ?? "Imported");
                    } else if (!r.ok) toast.error(r.error);
                  })
                }
              >
                Import {rows.length} guests
              </Button>
            }
          />
          <CardBody className="p-0 sm:p-0">
            <div className="max-h-[420px] overflow-auto">
              <table className="table-base">
                <thead className="sticky top-0 bg-ivory">
                  <tr>
                    <th>Family</th>
                    <th>Name</th>
                    <th>Phone</th>
                    <th>Side</th>
                    <th>Age</th>
                    <th>Primary</th>
                    <th>Room</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 200).map((r, i) => (
                    <tr key={i}>
                      <td className="font-medium">{r.family}</td>
                      <td>
                        {r.first_name} {r.last_name}
                      </td>
                      <td className="text-muted">{r.phone}</td>
                      <td>{r.side}</td>
                      <td>{r.age_group}</td>
                      <td>{r.primary ? "✓" : ""}</td>
                      <td>{r.needs_room ? "✓" : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length > 200 && <p className="px-6 py-3 text-sm text-muted">Showing the first 200 rows.</p>}
          </CardBody>
        </Card>
      )}

      {result && (
        <Card>
          <CardBody className="flex flex-col gap-3">
            <p className="flex items-center gap-2 font-serif text-2xl font-semibold text-sage-dark">
              <CheckCircle2 className="size-6" /> Imported {result.families} families · {result.guests} guests
            </p>
            {result.errors.length > 0 && (
              <div className="rounded-xl bg-gold-50 p-3 text-sm">
                <p className="mb-1 font-semibold">Some rows need attention:</p>
                <ul className="list-disc pl-5">
                  {result.errors.slice(0, 30).map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </div>
            )}
            <Link href="/admin/guests" className="font-semibold text-maroon hover:underline">
              View guest list →
            </Link>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
