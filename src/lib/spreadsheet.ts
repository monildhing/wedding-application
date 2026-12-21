import "server-only";
import ExcelJS from "exceljs";

export interface Sheet {
  name: string;
  columns: { header: string; key: string; width?: number }[];
  rows: Record<string, string | number | boolean | null | undefined>[];
}

export async function toXlsx(sheets: Sheet[], title: string) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Wedding desk";
  wb.title = title;
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Sheet");
    ws.columns = s.columns.map((c) => ({ header: c.header, key: c.key, width: c.width ?? Math.max(12, c.header.length + 4) }));
    const header = ws.getRow(1);
    header.font = { bold: true, color: { argb: "FFFFFDF9" } };
    header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF702B35" } };
    header.alignment = { vertical: "middle" };
    header.height = 22;
    ws.views = [{ state: "frozen", ySplit: 1 }];
    for (const r of s.rows) {
      // Cells are written as typed values, never formulas, so data cannot inject formulas.
      ws.addRow(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "boolean" ? (v ? "Yes" : "No") : (v ?? "")])));
    }
    if (s.rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: s.columns.length } };
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function csvCell(v: unknown) {
  let s = typeof v === "boolean" ? (v ? "Yes" : "No") : v === null || v === undefined ? "" : String(v);
  // Neutralise spreadsheet formula injection (OWASP).
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(sheet: Sheet) {
  const lines = [sheet.columns.map((c) => csvCell(c.header)).join(",")];
  for (const r of sheet.rows) lines.push(sheet.columns.map((c) => csvCell(r[c.key])).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";
}
