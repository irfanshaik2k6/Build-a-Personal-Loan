import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClient } from "@/lib/auth";
import { getClientPortalData } from "@/lib/client-data";
import { fmtDate, fmtDateTime, money } from "@/lib/format";
import { StatusBadge } from "@/components/status-badge";
import { ClientHistoryChart } from "@/components/charts";
import { markClientNotificationsReadAction } from "./actions";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function PortalPage() {
  const session = await requireClient();
  const data = await getClientPortalData(session.clientId);
  if (!data) notFound();

  const { client, totals, nextSchedule, scheduleRows, allPayments, notifications } = data;
  const unread = notifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-navy-900 sm:text-2xl">Welcome, {client.fullName}</h1>
        <p className="mt-1 text-sm text-navy-500">
          Client ID {client.clientCode} · joined {fmtDate(client.joiningDate)}
        </p>
      </div>

      <section className="grid grid-cols-2 gap-3">
        <div className="card card-pad">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-500">Original loan amount</p>
          <p className="mt-2 text-lg font-bold sm:text-xl">{money(totals.original)}</p>
        </div>
        <div className="card card-pad">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-500">Total amount paid</p>
          <p className="mt-2 text-lg font-bold text-paid sm:text-xl">{money(totals.paid)}</p>
        </div>
        <div className="card card-pad">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-500">Remaining principal</p>
          <p className="mt-2 text-lg font-bold sm:text-xl">{money(totals.remainingPrincipal)}</p>
        </div>
        <div className="card card-pad">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-500">Next payment date</p>
          <p className="mt-2 text-lg font-bold sm:text-xl">
            {nextSchedule ? fmtDate(nextSchedule.dueDate) : "—"}
          </p>
          {nextSchedule ? (
            <p className="mt-1 text-[11px] text-navy-500">
              {money(nextSchedule.principalDue + nextSchedule.interestDue - nextSchedule.paidAmount)} due
            </p>
          ) : (
            <p className="mt-1 text-[11px] text-navy-500">No payment due</p>
          )}
        </div>
      </section>

      {client.loans.length > 1 ? (
        <section className="card">
          <div className="border-b border-navy-100 px-4 py-3">
            <h2 className="text-sm font-semibold text-navy-900">Your loans</h2>
          </div>
          <ul className="divide-y divide-navy-100">
            {data.loans.map(({ loan, totals: loanTotalsValue }) => (
              <li key={loan.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-navy-900">{loan.loanCode}</p>
                  <p className="text-xs text-navy-500">
                    {money(loan.principal)} · {loan.frequency.toLowerCase()} · {loan.durationCount} instalments
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold">{money(loanTotalsValue.outstandingPrincipal)}</p>
                  <p className="text-[11px] text-navy-500">principal left</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="card">
        <div className="flex items-center justify-between border-b border-navy-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-navy-900">Payment schedule</h2>
          <Link href="/portal/payments" className="text-xs font-medium text-navy-600 hover:text-navy-900">
            Full history
          </Link>
        </div>
        <div className="table-wrap">
          <table className="w-full">
            <thead className="bg-navy-50/70">
              <tr>
                <th className="th px-1.5">Week</th>
                <th className="th px-1.5">Date</th>
                <th className="th px-1.5 text-right">Amount paid</th>
                <th className="th px-1.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-100">
              {scheduleRows.length === 0 ? (
                <tr><td className="td text-navy-500" colSpan={4}>No schedule yet.</td></tr>
              ) : (
                scheduleRows.slice(0, 12).map((row) => (
                  <tr key={row.id}>
                    <td className="td px-1.5 text-[12px]">Week {row.periodNumber}</td>
                    <td className="td px-1.5 text-[12px]">{fmtDate(row.dueDate)}</td>
                    <td className="td px-1.5 text-right text-[12px] font-medium">{money(row.paidAmount)}</td>
                    <td className="td px-1.5 text-[12px]"><StatusBadge status={row.status} /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {scheduleRows.length > 12 ? (
          <p className="px-4 py-2 text-xs text-navy-500">
            Showing 12 of {scheduleRows.length} instalments.{" "}
            <Link href="/portal/payments" className="underline">See all</Link>
          </p>
        ) : null}
      </section>

      <section className="card card-pad">
        <h2 className="text-sm font-semibold text-navy-900">Payment history</h2>
        <p className="mt-0.5 text-xs text-navy-500">Amount paid against each instalment.</p>
        <div className="mt-3 h-52 w-full">
          <ClientHistoryChart data={data.weeklyPaid} />
        </div>
      </section>

      <section className="card">
        <div className="flex items-center justify-between border-b border-navy-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-navy-900">Recent payments</h2>
          <Link href="/portal/receipts" className="text-xs font-medium text-navy-600 hover:text-navy-900">
            Receipts
          </Link>
        </div>
        <div className="table-wrap">
          <table className="w-full">
            <thead className="bg-navy-50/70">
              <tr>
                <th className="th px-2">Date</th>
                <th className="th px-2">Loan</th>
                <th className="th px-2">Method</th>
                <th className="th px-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-100">
              {allPayments.length === 0 ? (
                <tr><td className="td text-navy-500" colSpan={4}>No payments yet.</td></tr>
              ) : (
                allPayments.slice(0, 5).map((payment) => (
                  <tr key={payment.id}>
                    <td className="td px-2">{fmtDate(payment.paymentDate)}</td>
                    <td className="td px-2 font-mono text-xs">{payment.loanCode}</td>
                    <td className="td px-2">{PAYMENT_METHOD_LABELS[payment.method as PaymentMethod]}</td>
                    <td className="td text-right font-semibold">{money(payment.amount)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section id="notifications" className="card">
        <div className="flex items-center justify-between border-b border-navy-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-navy-900">Notifications</h2>
          {unread > 0 ? (
            <form action={markClientNotificationsReadAction}>
              <button type="submit" className="text-xs font-medium text-navy-600 underline">
                Mark all read ({unread})
              </button>
            </form>
          ) : null}
        </div>
        <ul className="divide-y divide-navy-100">
          {notifications.length === 0 ? (
            <li className="px-4 py-4 text-sm text-navy-500">No notifications.</li>
          ) : (
            notifications.map((item) => (
              <li key={item.id} className={`px-4 py-3 ${item.read ? "" : "bg-navy-50/60"}`}>
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-semibold text-navy-900">{item.title}</p>
                  <span className="shrink-0 text-[11px] text-navy-400">{fmtDateTime(item.createdAt)}</span>
                </div>
                <p className="mt-1 text-sm text-navy-600">{item.body}</p>
              </li>
            ))
          )}
        </ul>
      </section>

      <p className="text-center text-[11px] text-navy-400">
        You can see only your own loan and payment records.
      </p>
    </div>
  );
}
