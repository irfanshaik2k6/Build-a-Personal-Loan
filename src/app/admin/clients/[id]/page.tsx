import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { fmtDate, isoDate, money } from "@/lib/format";
import { loanTotals } from "@/lib/finance";
import { requireAdmin } from "@/lib/auth";
import {
  createClientLoginAction,
  toggleClientStatusAction,
  updateClientAction,
} from "@/app/admin/actions";
import { Flash } from "@/components/flash";
import { StatusBadge } from "@/components/status-badge";

export const dynamic = "force-dynamic";

export default async function ClientDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const { ok, err } = await searchParams;

  const client = await prisma.client.findUnique({
    where: { id },
    include: {
      user: true,
      loans: {
        include: {
          schedules: { orderBy: { periodNumber: "asc" } },
          payments: { where: { status: "CONFIRMED" }, orderBy: { paymentDate: "desc" } },
        },
        orderBy: { createdAt: "desc" },
      },
    },
  });
  if (!client) notFound();

  const loanRows = client.loans.map((loan) => ({ loan, totals: loanTotals(loan, loan.payments) }));
  const principalLent = loanRows.reduce((s, r) => s + r.loan.principal, 0);
  const principalPaid = loanRows.reduce((s, r) => s + r.totals.principalPaid, 0);
  const interestPaid = loanRows.reduce((s, r) => s + r.totals.interestPaid, 0);
  const outstanding = loanRows.reduce((s, r) => s + r.totals.outstandingPrincipal, 0);
  const allPayments = client.loans
    .flatMap((loan) => loan.payments.map((p) => ({ ...p, loanCode: loan.loanCode })))
    .sort((a, b) => b.paymentDate.getTime() - a.paymentDate.getTime());

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/admin/clients" className="text-xs font-medium text-navy-600 hover:text-navy-900">
            ← Back to clients
          </Link>
          <h1 className="mt-2 flex items-center gap-2 text-xl font-bold text-navy-900 sm:text-2xl">
            {client.fullName} <StatusBadge status={client.status} />
          </h1>
          <p className="mt-1 text-sm text-navy-500">
            <span className="font-mono">{client.clientCode}</span> · {client.phone} · joined{" "}
            {fmtDate(client.joiningDate)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/loans/new?clientId=${client.id}`} className="btn-primary text-xs">
            New loan
          </Link>
          <Link href={`/admin/payments/new?clientId=${client.id}`} className="btn-secondary text-xs">
            Record payment
          </Link>
          <form action={toggleClientStatusAction.bind(null, client.id)}>
            <button type="submit" className={client.status === "ACTIVE" ? "btn-danger text-xs" : "btn-secondary text-xs"}>
              {client.status === "ACTIVE" ? "Deactivate account" : "Reactivate account"}
            </button>
          </form>
        </div>
      </div>

      <Flash ok={ok} err={err} />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card card-pad">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-500">Principal lent</p>
          <p className="mt-2 text-lg font-bold">{money(principalLent)}</p>
        </div>
        <div className="card card-pad">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-500">Principal recovered</p>
          <p className="mt-2 text-lg font-bold text-paid">{money(principalPaid)}</p>
        </div>
        <div className="card card-pad">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-500">Interest collected</p>
          <p className="mt-2 text-lg font-bold">{money(interestPaid)}</p>
        </div>
        <div className="card card-pad">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-500">Outstanding principal</p>
          <p className="mt-2 text-lg font-bold text-amber-600">{money(outstanding)}</p>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section className="card">
            <div className="border-b border-navy-100 px-4 py-3">
              <h2 className="text-sm font-semibold text-navy-900">Loans</h2>
            </div>
            <div className="table-wrap">
              <table className="w-full">
                <thead className="bg-navy-50/70">
                  <tr>
                    <th className="th">Loan</th>
                    <th className="th">Principal</th>
                    <th className="th">Paid</th>
                    <th className="th">Outstanding</th>
                    <th className="th">Progress</th>
                    <th className="th">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-100">
                  {loanRows.length === 0 ? (
                    <tr>
                      <td className="td text-navy-500" colSpan={6}>
                        No loans for this client yet.
                      </td>
                    </tr>
                  ) : (
                    loanRows.map(({ loan, totals }) => (
                      <tr key={loan.id}>
                        <td className="td">
                          <Link href={`/admin/loans/${loan.id}`} className="font-mono text-xs underline">
                            {loan.loanCode}
                          </Link>
                        </td>
                        <td className="td">{money(loan.principal)}</td>
                        <td className="td">{money(totals.totalPaid)}</td>
                        <td className="td">{money(totals.outstandingPrincipal)}</td>
                        <td className="td">{totals.progressPct}%</td>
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

          <section className="card">
            <div className="border-b border-navy-100 px-4 py-3">
              <h2 className="text-sm font-semibold text-navy-900">Payment history</h2>
            </div>
            <div className="table-wrap">
              <table className="w-full">
                <thead className="bg-navy-50/70">
                  <tr>
                    <th className="th">Date</th>
                    <th className="th">Loan</th>
                    <th className="th">Type</th>
                    <th className="th">Method</th>
                    <th className="th text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-100">
                  {allPayments.length === 0 ? (
                    <tr>
                      <td className="td text-navy-500" colSpan={5}>
                        No payments recorded.
                      </td>
                    </tr>
                  ) : (
                    allPayments.map((payment) => (
                      <tr key={payment.id}>
                        <td className="td">{fmtDate(payment.paymentDate)}</td>
                        <td className="td font-mono text-xs">{payment.loanCode}</td>
                        <td className="td capitalize">{payment.paymentType.toLowerCase()}</td>
                        <td className="td">{payment.method.replace("_", " ")}</td>
                        <td className="td text-right font-semibold">{money(payment.amount)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <div className="space-y-5">
          <section className="card card-pad">
            <h2 className="text-sm font-semibold text-navy-900">Client details</h2>
            <form action={updateClientAction.bind(null, client.id)} className="mt-3 space-y-3">
              <div>
                <label className="label" htmlFor="fullName">Full name</label>
                <input id="fullName" name="fullName" defaultValue={client.fullName} className="input" required />
              </div>
              <div>
                <label className="label" htmlFor="phone">Phone</label>
                <input id="phone" name="phone" defaultValue={client.phone} className="input" required />
              </div>
              <div>
                <label className="label" htmlFor="email">Email</label>
                <input id="email" name="email" type="email" defaultValue={client.email ?? ""} className="input" />
              </div>
              <div>
                <label className="label" htmlFor="address">Address</label>
                <input id="address" name="address" defaultValue={client.address ?? ""} className="input" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label" htmlFor="joiningDate">Joining date</label>
                  <input
                    id="joiningDate"
                    name="joiningDate"
                    type="date"
                    defaultValue={isoDate(client.joiningDate)}
                    className="input"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="status">Status</label>
                  <select id="status" name="status" defaultValue={client.status} className="input">
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Inactive</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="label" htmlFor="notes">Private notes</label>
                <textarea id="notes" name="notes" rows={3} defaultValue={client.notes ?? ""} className="input" />
              </div>
              <div>
                <label className="label" htmlFor="password">New password (optional)</label>
                <input id="password" name="password" type="text" minLength={8} className="input" placeholder="Leave blank to keep" />
              </div>
              <button type="submit" className="btn-primary w-full">Save changes</button>
            </form>
          </section>

          <section className="card card-pad">
            <h2 className="text-sm font-semibold text-navy-900">Login access</h2>
            {client.user ? (
              <div className="mt-3 space-y-1 text-sm text-navy-700">
                <p className="font-mono text-xs">{client.user.email}</p>
                <p className="text-xs text-navy-500">
                  {client.user.active ? "Login is enabled." : "Login is blocked."} Set a new password above
                  to reset it.
                </p>
              </div>
            ) : (
              <form action={createClientLoginAction.bind(null, client.id)} className="mt-3 space-y-3">
                <div>
                  <label className="label" htmlFor="loginEmail">Login email</label>
                  <input
                    id="loginEmail"
                    name="email"
                    type="email"
                    defaultValue={client.email ?? ""}
                    required
                    className="input"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="loginPassword">Password</label>
                  <input id="loginPassword" name="password" type="text" minLength={8} required className="input" />
                </div>
                <button type="submit" className="btn-secondary w-full">Create login</button>
              </form>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
