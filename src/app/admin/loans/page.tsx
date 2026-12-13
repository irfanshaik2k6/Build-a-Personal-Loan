import Link from "next/link";
import { prisma } from "@/lib/db";
import { fmtDate, money } from "@/lib/format";
import { loanTotals } from "@/lib/finance";
import { StatusBadge } from "@/components/status-badge";
import { Flash } from "@/components/flash";
import { FREQUENCY_LABELS, type Frequency } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function LoansPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; ok?: string; err?: string }>;
}) {
  const params = await searchParams;
  const q = (params.q ?? "").trim().toLowerCase();
  const status = params.status ?? "ALL";

  const loans = await prisma.loan.findMany({
    include: {
      client: true,
      schedules: { orderBy: { periodNumber: "asc" } },
      payments: { where: { status: "CONFIRMED" } },
    },
    orderBy: { createdAt: "desc" },
  });

  const rows = loans
    .map((loan) => ({ loan, totals: loanTotals(loan, loan.payments) }))
    .filter(({ loan }) => {
      const matchesQuery =
        !q ||
        loan.loanCode.toLowerCase().includes(q) ||
        loan.client.fullName.toLowerCase().includes(q) ||
        loan.client.clientCode.toLowerCase().includes(q) ||
        loan.client.phone.toLowerCase().includes(q);
      const matchesStatus = status === "ALL" || loan.status === status;
      return matchesQuery && matchesStatus;
    });

  const totals = rows.reduce(
    (acc, r) => ({
      principal: acc.principal + r.loan.principal,
      outstanding: acc.outstanding + r.totals.outstandingPrincipal,
      paid: acc.paid + r.totals.totalPaid,
    }),
    { principal: 0, outstanding: 0, paid: 0 },
  );

  return (
    <div className="space-y-5">
      <Flash ok={params.ok} err={params.err} />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-navy-900 sm:text-2xl">Loans</h1>
          <p className="mt-1 text-sm text-navy-500">
            {rows.length} loan(s) · principal {money(totals.principal)} · outstanding{" "}
            {money(totals.outstanding)}
          </p>
        </div>
        <Link href="/admin/loans/new" className="btn-primary text-xs sm:text-sm">
          New loan
        </Link>
      </div>

      <form className="card flex flex-col gap-3 p-3 sm:flex-row sm:items-end" action="/admin/loans">
        <div className="flex-1">
          <label className="label" htmlFor="q">Search</label>
          <input
            id="q"
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Loan ID, client name, client ID or phone"
            className="input"
          />
        </div>
        <div className="sm:w-44">
          <label className="label" htmlFor="status">Loan status</label>
          <select id="status" name="status" defaultValue={status} className="input">
            <option value="ALL">All</option>
            <option value="ACTIVE">Active</option>
            <option value="OVERDUE">Overdue</option>
            <option value="COMPLETED">Completed</option>
          </select>
        </div>
        <button type="submit" className="btn-secondary">Apply</button>
      </form>

      <div className="card">
        <div className="table-wrap">
          <table className="w-full">
            <thead className="bg-navy-50/70">
              <tr>
                <th className="th">Loan</th>
                <th className="th">Client</th>
                <th className="th">Principal</th>
                <th className="th">Frequency</th>
                <th className="th">Disbursed</th>
                <th className="th">Due date</th>
                <th className="th">Outstanding</th>
                <th className="th">Progress</th>
                <th className="th">Status</th>
                <th className="th"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-100">
              {rows.length === 0 ? (
                <tr>
                  <td className="td text-navy-500" colSpan={10}>No loans match this filter.</td>
                </tr>
              ) : (
                rows.map(({ loan, totals: t }) => (
                  <tr key={loan.id}>
                    <td className="td font-mono text-xs">{loan.loanCode}</td>
                    <td className="td">
                      <Link href={`/admin/clients/${loan.clientId}`} className="hover:underline">
                        {loan.client.fullName}
                      </Link>
                    </td>
                    <td className="td">{money(loan.principal)}</td>
                    <td className="td">{FREQUENCY_LABELS[loan.frequency as Frequency]}</td>
                    <td className="td">{fmtDate(loan.disbursementDate)}</td>
                    <td className="td">{fmtDate(loan.dueDate)}</td>
                    <td className="td">{money(t.outstandingPrincipal)}</td>
                    <td className="td">{t.progressPct}%</td>
                    <td className="td"><StatusBadge status={loan.status} /></td>
                    <td className="td text-right">
                      <Link href={`/admin/loans/${loan.id}`} className="text-xs font-semibold text-navy-700 underline">
                        Open
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
