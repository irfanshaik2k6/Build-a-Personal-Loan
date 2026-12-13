import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClient } from "@/lib/auth";
import { getClientPortalData } from "@/lib/client-data";
import { fmtDate, money } from "@/lib/format";
import { StatusBadge } from "@/components/status-badge";
import { PAYMENT_METHOD_LABELS, PAYMENT_TYPE_LABELS, type PaymentMethod, type PaymentType } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function PortalPaymentsPage() {
  const session = await requireClient();
  const data = await getClientPortalData(session.clientId);
  if (!data) notFound();

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-navy-900">My payments</h1>
        <p className="mt-1 text-sm text-navy-500">
          Paid so far: <span className="font-semibold text-navy-900">{money(data.totals.paid)}</span> ·
          Remaining principal:{" "}
          <span className="font-semibold text-navy-900">{money(data.totals.remainingPrincipal)}</span>
        </p>
      </div>

      {data.loans.map(({ loan, totals }) => (
        <section key={loan.id} className="card">
          <div className="border-b border-navy-100 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-navy-900">
                {loan.loanCode}
                <span className="ml-2 text-xs font-normal text-navy-500">
                  {money(loan.principal)} · {loan.frequency.toLowerCase()} · {loan.durationCount} instalments
                </span>
              </h2>
              <StatusBadge status={loan.status} />
            </div>
            <p className="mt-1 text-xs text-navy-500">
              Principal left {money(totals.outstandingPrincipal)} · Interest left{" "}
              {money(totals.interestOutstanding)}
            </p>
          </div>
          <div className="table-wrap">
            <table className="w-full">
              <thead className="bg-navy-50/70">
                <tr>
                  <th className="th">Week</th>
                  <th className="th">Due date</th>
                  <th className="th text-right">Due</th>
                  <th className="th text-right">Paid</th>
                  <th className="th">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-100">
                {loan.schedules.map((row) => (
                  <tr key={row.id}>
                    <td className="td">Week {row.periodNumber}</td>
                    <td className="td">{fmtDate(row.dueDate)}</td>
                    <td className="td text-right">{money(row.principalDue + row.interestDue)}</td>
                    <td className="td text-right font-medium">{money(row.paidAmount)}</td>
                    <td className="td"><StatusBadge status={row.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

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
                <th className="th">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-100">
              {data.allPayments.length === 0 ? (
                <tr><td className="td text-navy-500" colSpan={6}>No payments yet.</td></tr>
              ) : (
                data.allPayments.map((payment) => (
                  <tr key={payment.id}>
                    <td className="td">{fmtDate(payment.paymentDate)}</td>
                    <td className="td font-mono text-xs">{payment.loanCode}</td>
                    <td className="td">{PAYMENT_TYPE_LABELS[payment.paymentType as PaymentType]}</td>
                    <td className="td">{PAYMENT_METHOD_LABELS[payment.method as PaymentMethod]}</td>
                    <td className="td text-right font-semibold">{money(payment.amount)}</td>
                    <td className="td">
                      {payment.receipt ? (
                        <Link href={`/portal/receipts/${payment.receipt.id}`} className="text-xs underline">
                          View
                        </Link>
                      ) : (
                        <span className="text-xs text-navy-400">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
