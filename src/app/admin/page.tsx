import Link from "next/link";
import { getDashboard } from "@/lib/data";
import { getSession } from "@/lib/auth";
import { fmtDate, fmtDateTime, money } from "@/lib/format";
import { StatCard } from "@/components/stat-card";
import { StatusBadge } from "@/components/status-badge";
import { Flash } from "@/components/flash";
import { AdminCharts } from "@/components/charts";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const [{ ok, err }, data, session] = await Promise.all([
    searchParams,
    getDashboard(),
    getSession(),
  ]);

  return (
    <div className="space-y-6">
      <Flash ok={ok} err={err} />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-navy-900 sm:text-2xl">Overview</h1>
          <p className="mt-1 text-sm text-navy-500">
            Signed in as {session?.email}. All amounts are in Indian rupees.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/payments/new" className="btn-primary text-xs sm:text-sm">
            Record payment
          </Link>
          <Link href="/admin/clients/new" className="btn-secondary text-xs sm:text-sm">
            Add client
          </Link>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        <StatCard
          label="Active clients"
          value={String(data.activeClients)}
          hint={`${data.totalClients} total clients`}
          href="/admin/clients"
        />
        <StatCard label="Total principal lent" value={money(data.totalPrincipal)} />
        <StatCard
          label="Principal recovered"
          value={money(data.principalRecovered)}
          tone="positive"
          hint={`${money(data.interestCollected)} interest collected`}
        />
        <StatCard
          label="Outstanding principal"
          value={money(data.outstandingPrincipal)}
          tone="warning"
        />
        <StatCard label="Collected this week" value={money(data.weekCollected)} tone="positive" />
        <StatCard label="Collected this month" value={money(data.monthCollected)} tone="positive" />
        <StatCard
          label="Overdue instalments"
          value={String(data.overdueCount)}
          hint={`${money(data.overdueAmount)} due`}
          tone="negative"
          href="/admin/loans?status=OVERDUE"
        />
        <StatCard
          label="Upcoming (7 days)"
          value={String(data.upcomingCount)}
          hint={`${money(data.upcomingAmount)} due`}
          href="/admin/payments"
        />
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-navy-500">
          Collections
        </h2>
        <AdminCharts
          weekly={data.weekly}
          monthly={data.monthly}
          performance={data.clientPerformance.map((c) => ({ name: c.name, rate: c.rate }))}
        />
      </section>

      <section className="grid gap-4 xl:grid-cols-3">
        <div className="card xl:col-span-2">
          <div className="flex items-center justify-between border-b border-navy-100 px-4 py-3">
            <h2 className="text-sm font-semibold text-navy-900">Recent transactions</h2>
            <Link href="/admin/payments" className="text-xs font-medium text-navy-600 hover:text-navy-900">
              View all
            </Link>
          </div>
          <div className="table-wrap">
            <table className="w-full">
              <thead className="bg-navy-50/70">
                <tr>
                  <th className="th">Date</th>
                  <th className="th">Client</th>
                  <th className="th">Loan</th>
                  <th className="th">Type</th>
                  <th className="th">Method</th>
                  <th className="th text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-100">
                {data.recentPayments.length === 0 ? (
                  <tr>
                    <td className="td text-navy-500" colSpan={6}>
                      No payments recorded yet.
                    </td>
                  </tr>
                ) : (
                  data.recentPayments.map((payment) => (
                    <tr key={payment.id}>
                      <td className="td">{fmtDate(payment.paymentDate)}</td>
                      <td className="td">{payment.client.fullName}</td>
                      <td className="td font-mono text-xs">{payment.loan.loanCode}</td>
                      <td className="td capitalize">{payment.paymentType.toLowerCase()}</td>
                      <td className="td">{payment.method.replace("_", " ")}</td>
                      <td className="td text-right font-semibold">{money(payment.amount)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-4">
          <div className="card card-pad">
            <h2 className="text-sm font-semibold text-navy-900">Overdue</h2>
            <ul className="mt-3 space-y-3">
              {data.overdueRows.length === 0 ? (
                <li className="text-sm text-navy-500">No overdue instalments.</li>
              ) : (
                data.overdueRows.map((row) => (
                  <li key={row.id} className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-navy-900">
                        {row.loan.client.fullName}
                      </p>
                      <p className="text-xs text-navy-500">
                        {row.loan.loanCode} · due {fmtDate(row.dueDate)}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-overdue">
                      {money(row.principalDue + row.interestDue - row.paidAmount)}
                    </span>
                  </li>
                ))
              )}
            </ul>
          </div>

          <div className="card card-pad">
            <h2 className="text-sm font-semibold text-navy-900">Next 7 days</h2>
            <ul className="mt-3 space-y-3">
              {data.upcomingRows.length === 0 ? (
                <li className="text-sm text-navy-500">Nothing due in the next week.</li>
              ) : (
                data.upcomingRows.map((row) => (
                  <li key={row.id} className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-navy-900">
                        {row.loan.client.fullName}
                      </p>
                      <p className="text-xs text-navy-500">
                        {row.loan.loanCode} · {fmtDate(row.dueDate)}
                      </p>
                    </div>
                    <StatusBadge status={row.status} />
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="flex items-center justify-between border-b border-navy-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-navy-900">Loans</h2>
          <Link href="/admin/loans" className="text-xs font-medium text-navy-600 hover:text-navy-900">
            Manage loans
          </Link>
        </div>
        <div className="table-wrap">
          <table className="w-full">
            <thead className="bg-navy-50/70">
              <tr>
                <th className="th">Loan</th>
                <th className="th">Client</th>
                <th className="th">Principal</th>
                <th className="th">Outstanding</th>
                <th className="th">Recovered</th>
                <th className="th">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-100">
              {data.loans.length === 0 ? (
                <tr>
                  <td className="td text-navy-500" colSpan={6}>
                    No loans yet. Add a client, then create a loan.
                  </td>
                </tr>
              ) : (
                data.loans.map((loan) => (
                  <tr key={loan.id}>
                    <td className="td">
                      <Link href={`/admin/loans/${loan.id}`} className="font-mono text-xs text-navy-700 underline">
                        {loan.loanCode}
                      </Link>
                    </td>
                    <td className="td">{loan.client.fullName}</td>
                    <td className="td">{money(loan.principal)}</td>
                    <td className="td">{money(loan.totals.outstandingPrincipal)}</td>
                    <td className="td">{loan.totals.progressPct}%</td>
                    <td className="td">
                      <StatusBadge status={loan.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <p className="text-xs text-navy-400">
        Last refreshed {fmtDateTime(new Date())}. Amounts update automatically when you record or
        correct a payment.
      </p>
    </div>
  );
}
