import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { loanTotals } from "@/lib/finance";
import { fmtDate, money } from "@/lib/format";
import { getDashboard } from "@/lib/data";
import { Flash } from "@/components/flash";
import { RestoreBackup } from "@/components/restore-backup";
import { StatusBadge } from "@/components/status-badge";

export const dynamic = "force-dynamic";

const EXPORTS = [
  { dataset: "payments", label: "Payments" },
  { dataset: "clients", label: "Clients" },
  { dataset: "loans", label: "Loans" },
  { dataset: "schedules", label: "Payment schedules" },
];

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  await requireAdmin();
  const { ok, err } = await searchParams;
  const data = await getDashboard();

  const clients = await prisma.client.findMany({
    include: { loans: { include: { payments: { where: { status: "CONFIRMED" } } } } },
    orderBy: { fullName: "asc" },
  });

  const rows = clients.map((client) => {
    const totals = client.loans.map((loan) => loanTotals(loan, loan.payments));
    return {
      id: client.id,
      code: client.clientCode,
      name: client.fullName,
      status: client.status,
      principal: totals.reduce((s, t) => s + t.principal, 0),
      paid: totals.reduce((s, t) => s + t.totalPaid, 0),
      outstanding: totals.reduce((s, t) => s + t.outstandingPrincipal, 0),
      remaining: totals.reduce((s, t) => s + t.totalRemaining, 0),
    };
  });

  return (
    <div className="space-y-6">
      <Flash ok={ok} err={err} />

      <div>
        <h1 className="text-xl font-bold text-navy-900 sm:text-2xl">Reports and exports</h1>
        <p className="mt-1 text-sm text-navy-500">
          Download financial records for accounting, or keep a JSON backup of the whole database.
        </p>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card card-pad">
          <p className="text-[11px] uppercase tracking-wide text-navy-500">Principal lent</p>
          <p className="mt-1 text-lg font-bold">{money(data.totalPrincipal)}</p>
        </div>
        <div className="card card-pad">
          <p className="text-[11px] uppercase tracking-wide text-navy-500">Principal recovered</p>
          <p className="mt-1 text-lg font-bold text-paid">{money(data.principalRecovered)}</p>
        </div>
        <div className="card card-pad">
          <p className="text-[11px] uppercase tracking-wide text-navy-500">Interest collected</p>
          <p className="mt-1 text-lg font-bold">{money(data.interestCollected)}</p>
        </div>
        <div className="card card-pad">
          <p className="text-[11px] uppercase tracking-wide text-navy-500">Outstanding principal</p>
          <p className="mt-1 text-lg font-bold text-amber-600">{money(data.outstandingPrincipal)}</p>
        </div>
      </section>

      <section className="card card-pad">
        <h2 className="text-sm font-semibold text-navy-900">Download reports</h2>
        <p className="mt-1 text-xs text-navy-500">
          Excel files open in Microsoft Excel, Google Sheets or LibreOffice. PDF files are ready to
          print or share.
        </p>
        <div className="mt-4 space-y-3">
          {EXPORTS.map((item) => (
            <div key={item.dataset} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-navy-100 px-3 py-2">
              <span className="text-sm font-medium text-navy-800">{item.label}</span>
              <div className="flex gap-2">
                <a
                  href={`/api/admin/export?dataset=${item.dataset}&format=xlsx`}
                  className="btn-secondary text-xs"
                >
                  Excel
                </a>
                <a
                  href={`/api/admin/export?dataset=${item.dataset}&format=pdf`}
                  className="btn-secondary text-xs"
                >
                  PDF
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="border-b border-navy-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-navy-900">Client balances</h2>
          <p className="mt-0.5 text-xs text-navy-500">Confirmed payments only.</p>
        </div>
        <div className="table-wrap">
          <table className="w-full">
            <thead className="bg-navy-50/70">
              <tr>
                <th className="th">Client ID</th>
                <th className="th">Name</th>
                <th className="th text-right">Principal</th>
                <th className="th text-right">Total paid</th>
                <th className="th text-right">Outstanding principal</th>
                <th className="th text-right">Total remaining</th>
                <th className="th">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-100">
              {rows.length === 0 ? (
                <tr><td className="td text-navy-500" colSpan={7}>No clients yet.</td></tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id}>
                    <td className="td font-mono text-xs">{row.code}</td>
                    <td className="td">
                      <Link href={`/admin/clients/${row.id}`} className="hover:underline">{row.name}</Link>
                    </td>
                    <td className="td text-right">{money(row.principal)}</td>
                    <td className="td text-right">{money(row.paid)}</td>
                    <td className="td text-right">{money(row.outstanding)}</td>
                    <td className="td text-right">{money(row.remaining)}</td>
                    <td className="td"><StatusBadge status={row.status} /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="card card-pad">
          <h2 className="text-sm font-semibold text-navy-900">Backup</h2>
          <p className="mt-1 text-xs text-navy-500">
            The backup is a JSON file with all clients, loans, payments, receipts, notifications and
            audit logs.
          </p>
          <a href="/api/admin/backup" className="btn-primary mt-3 text-xs">
            Download backup
          </a>
          <p className="mt-3 text-[11px] text-navy-400">
            Keep backups in a safe place. They contain personal data.
          </p>
        </div>
        <div className="card card-pad">
          <h2 className="text-sm font-semibold text-navy-900">Restore</h2>
          <div className="mt-2">
            <RestoreBackup />
          </div>
        </div>
      </section>

      <p className="text-xs text-navy-400">
        Report generated {fmtDate(new Date())}. Interest terms are entered by you; the app does not
        decide whether a rate is lawful.
      </p>
    </div>
  );
}
