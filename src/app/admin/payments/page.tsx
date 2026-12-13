import Link from "next/link";
import { prisma } from "@/lib/db";
import { fmtDate, money } from "@/lib/format";
import { startOfMonthUTC, startOfWeekUTC } from "@/lib/format";
import { StatusBadge } from "@/components/status-badge";
import { Flash } from "@/components/flash";
import { ConfirmButton } from "@/components/confirm-button";
import { voidPaymentAction } from "@/app/admin/actions";
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_TYPE_LABELS,
  type PaymentMethod,
  type PaymentType,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    status?: string;
    type?: string;
    from?: string;
    to?: string;
    loanId?: string;
    ok?: string;
    err?: string;
  }>;
}) {
  const params = await searchParams;
  const q = (params.q ?? "").trim().toLowerCase();
  const status = params.status ?? "ALL";
  const type = params.type ?? "ALL";
  const from = params.from ? new Date(`${params.from}T00:00:00.000Z`) : null;
  const to = params.to ? new Date(`${params.to}T23:59:59.999Z`) : null;

  const payments = await prisma.payment.findMany({
    where: params.loanId ? { loanId: params.loanId } : {},
    include: { client: true, loan: true, receipt: true },
    orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
    take: 500,
  });

  const filtered = payments.filter((payment) => {
    const matchesQuery =
      !q ||
      payment.client.fullName.toLowerCase().includes(q) ||
      payment.loan.loanCode.toLowerCase().includes(q) ||
      (payment.receipt?.receiptNo ?? "").toLowerCase().includes(q) ||
      (payment.reference ?? "").toLowerCase().includes(q);
    const matchesStatus = status === "ALL" || payment.status === status;
    const matchesType = type === "ALL" || payment.paymentType === type;
    const matchesFrom = !from || payment.paymentDate >= from;
    const matchesTo = !to || payment.paymentDate <= to;
    return matchesQuery && matchesStatus && matchesType && matchesFrom && matchesTo;
  });

  const weekStart = startOfWeekUTC(new Date());
  const monthStart = startOfMonthUTC(new Date());
  const confirmed = payments.filter((p) => p.status === "CONFIRMED");
  const weekTotal = confirmed
    .filter((p) => p.paymentDate >= weekStart)
    .reduce((s, p) => s + p.amount, 0);
  const monthTotal = confirmed
    .filter((p) => p.paymentDate >= monthStart)
    .reduce((s, p) => s + p.amount, 0);
  const principalTotal = filtered
    .filter((p) => p.status === "CONFIRMED")
    .reduce((s, p) => s + p.principalAmount, 0);
  const interestTotal = filtered
    .filter((p) => p.status === "CONFIRMED")
    .reduce((s, p) => s + p.interestAmount, 0);

  return (
    <div className="space-y-5">
      <Flash ok={params.ok} err={params.err} />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-navy-900 sm:text-2xl">Payments</h1>
          <p className="mt-1 text-sm text-navy-500">
            {money(weekTotal)} this week · {money(monthTotal)} this month
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/payments/new" className="btn-primary text-xs sm:text-sm">
            Record payment
          </Link>
          <Link href="/admin/reports" className="btn-secondary text-xs sm:text-sm">
            Export
          </Link>
        </div>
      </div>

      <form className="card grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end" action="/admin/payments">
        <div className="lg:col-span-2">
          <label className="label" htmlFor="q">Search</label>
          <input
            id="q"
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Client, loan, receipt or reference"
            className="input"
          />
        </div>
        <div>
          <label className="label" htmlFor="status">Status</label>
          <select id="status" name="status" defaultValue={status} className="input">
            <option value="ALL">All</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="PENDING">Pending</option>
            <option value="VOID">Void</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="type">Type</label>
          <select id="type" name="type" defaultValue={type} className="input">
            <option value="ALL">All</option>
            <option value="PRINCIPAL">Principal</option>
            <option value="INTEREST">Interest</option>
            <option value="OTHER">Other</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="from">From</label>
          <input id="from" name="from" type="date" defaultValue={params.from ?? ""} className="input" />
        </div>
        <div className="flex gap-2">
          <div className="flex-1">
            <label className="label" htmlFor="to">To</label>
            <input id="to" name="to" type="date" defaultValue={params.to ?? ""} className="input" />
          </div>
          <button type="submit" className="btn-secondary mt-5">Apply</button>
        </div>
      </form>

      <div className="flex flex-wrap gap-2 text-xs">
        <Link href="/admin/payments" className="rounded-full border border-navy-200 bg-white px-3 py-1">
          All dates
        </Link>
        <Link
          href={`/admin/payments?from=${weekStart.toISOString().slice(0, 10)}`}
          className="rounded-full border border-navy-200 bg-white px-3 py-1"
        >
          This week
        </Link>
        <Link
          href={`/admin/payments?from=${monthStart.toISOString().slice(0, 10)}`}
          className="rounded-full border border-navy-200 bg-white px-3 py-1"
        >
          This month
        </Link>
        {params.loanId ? (
          <Link href="/admin/payments" className="rounded-full bg-navy-900 px-3 py-1 text-white">
            Clear loan filter
          </Link>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card card-pad">
          <p className="text-[11px] uppercase tracking-wide text-navy-500">Shown</p>
          <p className="mt-1 text-lg font-bold">{filtered.length}</p>
        </div>
        <div className="card card-pad">
          <p className="text-[11px] uppercase tracking-wide text-navy-500">Principal</p>
          <p className="mt-1 text-lg font-bold">{money(principalTotal)}</p>
        </div>
        <div className="card card-pad">
          <p className="text-[11px] uppercase tracking-wide text-navy-500">Interest</p>
          <p className="mt-1 text-lg font-bold">{money(interestTotal)}</p>
        </div>
        <div className="card card-pad">
          <p className="text-[11px] uppercase tracking-wide text-navy-500">Total shown</p>
          <p className="mt-1 text-lg font-bold text-paid">
            {money(principalTotal + interestTotal + filtered.filter((p) => p.status === "CONFIRMED").reduce((s, p) => s + p.otherAmount, 0))}
          </p>
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="w-full">
            <thead className="bg-navy-50/70">
              <tr>
                <th className="th">Date</th>
                <th className="th">Client</th>
                <th className="th">Loan</th>
                <th className="th">Type</th>
                <th className="th">Method</th>
                <th className="th">Receipt</th>
                <th className="th">Status</th>
                <th className="th text-right">Amount</th>
                <th className="th"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-100">
              {filtered.length === 0 ? (
                <tr>
                  <td className="td text-navy-500" colSpan={9}>No payments match this filter.</td>
                </tr>
              ) : (
                filtered.map((payment) => (
                  <tr key={payment.id} className={payment.status === "VOID" ? "opacity-60" : ""}>
                    <td className="td">{fmtDate(payment.paymentDate)}</td>
                    <td className="td">
                      <Link href={`/admin/clients/${payment.clientId}`} className="hover:underline">
                        {payment.client.fullName}
                      </Link>
                    </td>
                    <td className="td font-mono text-xs">
                      <Link href={`/admin/loans/${payment.loanId}`} className="hover:underline">
                        {payment.loan.loanCode}
                      </Link>
                    </td>
                    <td className="td">{PAYMENT_TYPE_LABELS[payment.paymentType as PaymentType]}</td>
                    <td className="td">{PAYMENT_METHOD_LABELS[payment.method as PaymentMethod]}</td>
                    <td className="td font-mono text-xs">{payment.receipt?.receiptNo ?? "—"}</td>
                    <td className="td"><StatusBadge status={payment.status} /></td>
                    <td className="td text-right font-semibold">{money(payment.amount)}</td>
                    <td className="td">
                      <div className="flex items-center justify-end gap-2">
                        {payment.status !== "VOID" ? (
                          <>
                            <Link href={`/admin/payments/${payment.id}/edit`} className="text-xs font-medium text-navy-700 underline">
                              Edit
                            </Link>
                            <form action={voidPaymentAction.bind(null, payment.id)}>
                              <ConfirmButton
                                label="Void"
                                message="Void this payment? It will be removed from all totals and the receipt will be deleted."
                                className="text-xs font-medium text-overdue underline"
                              />
                            </form>
                          </>
                        ) : (
                          <span className="text-xs text-navy-400">No action</span>
                        )}
                      </div>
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
