import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { buildExport, type ExportDataset } from "@/lib/report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DATASETS: ExportDataset[] = ["payments", "clients", "loans", "schedules"];

export async function GET(request: Request) {
  const session = await getSession();
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const url = new URL(request.url);
  const dataset = (url.searchParams.get("dataset") ?? "payments") as ExportDataset;
  const format = url.searchParams.get("format") ?? "xlsx";
  if (!DATASETS.includes(dataset)) {
    return NextResponse.json({ error: "Unknown dataset" }, { status: 400 });
  }

  const table = await buildExport(dataset);
  const stamp = new Date().toISOString().slice(0, 10);
  const fileBase = `my-loan-tracker-${dataset}-${stamp}`;

  await logAudit({
    actorId: session.id,
    action: "EXPORT",
    entity: "Report",
    entityId: dataset,
    after: { format, rows: table.rows.length },
  });

  if (format === "pdf") {
    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
    doc.setFontSize(14);
    doc.text("My Loan Tracker", 40, 40);
    doc.setFontSize(10);
    doc.text(`${table.title} report · generated ${stamp} · amounts in INR`, 40, 56);
    autoTable(doc, {
      head: [table.columns],
      body: table.rows.map((row) => row.map((cell) => String(cell))),
      startY: 72,
      styles: { fontSize: 7, cellPadding: 3 },
      headStyles: { fillColor: [29, 42, 73] },
      margin: { left: 24, right: 24 },
    });
    const buffer = Buffer.from(doc.output("arraybuffer"));
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${fileBase}.pdf"`,
      },
    });
  }

  const worksheet = XLSX.utils.aoa_to_sheet([table.columns, ...table.rows]);
  worksheet["!cols"] = table.columns.map(() => ({ wch: 18 }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, table.title.slice(0, 31));
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${fileBase}.xlsx"`,
    },
  });
}
