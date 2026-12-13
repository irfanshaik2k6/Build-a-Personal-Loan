import Link from "next/link";
import { notFound } from "next/navigation";
import { getLoanById } from "@/lib/data";
import { requireAdmin } from "@/lib/auth";
import { fmtDate, isoDate, money } from "@/lib/format";
import { buildSchedule, totalInterest } from "@/lib/finance";
import { archiveLoanAction, settleLoanAction, updateLoanTermsAction } from "@/app/admin/actions";
import { Flash } from "@/components/flash";
import { StatusBadge } from "@/components/status-badge";
import {
  FREQUENCY_LABELS,
  INTEREST_METHOD_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_TYPE_LABELS,
  PRINCIPAL_METHOD_LABELS,
  type Frequency,
  type InterestMethod,
  type PaymentMethod,
  type PaymentType,
  type PrincipalMethod,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function LoanDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const { ok, err } = await searchParams;
  const loan = await getLoanById(id);
  if (!loan) notFound();

  const t = loan.totals;
  const interestTotal = totalInterest(
    loan.principal,
    loan.interestRatePct,
    loan.interestMethod as InterestMethod,
    loan.durationCount,
    loan.frequency as Frequency,
  );
  const preview = buildSchedule({
    principal: loan.principal,
    ratePct: loan.interestRatePct,
    interestMethod: loan.interestMethod as InterestMethod,
    frequency: loan.frequency as Frequency,
    durationCount: loan.durationCount,
    disbursementDate: loan.disbursementDate,
    principalMethod: loan.principalMethod as PrincipalMethod,
  });
  const canEditTerms = loan.confirmedPayments.length === 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/admin/loans" className="text-xs font-medium text-navy-600 hover:text-navy-900">
            ← Back to loans
          </Link>
          <h1 className="mt-2 flex items-center gap-2 text-xl font-bold text-navy-900 sm:text-2xl">
            {loan.loanCode} <StatusBadge status={loan.status} />
          </h1>
          <p className="mt-1 text-sm text-navy-500">
            <Link href={`/admin/clients/${loan.clientId}`} className="underline">
              {loan.client.fullName}
            </Link>{" "}
            · {loan.client.clientCode} · {FREQUENCY_LABELS[loan.frequency as Frequency]} ·{" "}
            {loan.durationCount} instalments
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/payments/new?loanId=${loan.id}`} className="btn-primary text-xs">
            Record payment
          </Link>
          {loan.status !== "COMPLETED" ? (
            <form action={settleLoanAction.bind(null, loan.id)}>
              <button type="submit" className="btn-secondary text-xs">Mark settled</button>
            </form>
          ) : null}
          {loan.confirmedPayments.length === 0 ? (
            <form action={archiveLoanAction.bind(null, loan.id)}>
              <button type="submit" className="btn-danger text-xs">Delete loan</button>
            </form>
          ) : null}
        </div>
      </div>

      <Flash ok={ok} err={err} />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card card-pad">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-500">Principal outstanding</p>
          <p className="mt-2 text-lg font-bold">{money(t.outstandingPrincipal)}</p>
          <p className="mt-1 text-[11px] text-navy-500">of {money(loan.principal)} lent</p>
        </div>
        <div className="card card-pad">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-500">Interest due</p>
          <p className="mt-2 text-lg font-bold">{money(t.interestOutstanding)}</p>
          <p className="mt-1 text-[11px] text-navy-500">{money(t.interestPaid)} paid of {money(interestTotal)}</p>
        </div>
        <div className="card card-pad">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-500">Total payments received</p>
          <p className="mt-2 text-lg font-bold text-paid">{money(t.totalPaid)}</p>
          <p className="mt-1 text-[11px] text-navy-500">
            {money(t.principalPaid)} principal + {money(t.interestPaid)} interest
          </p>
        </div>
        <div className="card card-pad">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-500">Total remaining</p>
          <p className="mt-2 text-lg font-bold text-amber-600">{money(t.totalRemaining)}</p>
          <p className="mt-1 text-[11px] text-navy-500">of {money(t.totalPayable)} payable · {t.progressPct}%</p>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <section className="card">
            <div className="border-b border-navy-100 px-4 py-3">
              <h2 className="text-sm font-semibold text-navy-900">Payment schedule</h2>
              <p className="mt-0.5 text-xs text-navy-500">
                Weekly instalments with principal and interest shown separately.
              </p>
            </div>
            <div className="table-wrap max-h-[420px] overflow-y-auto">
              <table className="w-full">
                <thead className="sticky top-0 bg-navy-50">
                  <tr>
                    <th className="th">#</th>
                    <th className="th">Due date</th>
                    <th className="th text-right">Principal</th>
                    <th className="th text-right">Interest</th>
                    <th className="th text-right">Due</th>
                    <th className="th text-right">Paid</th>
                    <th className="th">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-100">
                  {loan.schedules.map((row) => (
                    <tr key={row.id}>
                      <td className="td">{row.periodNumber}</td>
                      <td className="td">{fmtDate(row.dueDate)}</td>
                      <td className="td text-right">{money(row.principalDue)}</td>
                      <td className="td text-right">{money(row.interestDue)}</td>
                      <td className="td text-right">{money(row.principalDue + row.interestDue)}</td>
                      <td className="td text-right">{money(row.paidAmount)}</td>
                      <td className="td"><StatusBadge status={row.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card">
            <div className="flex items-center justify-between border-b border-navy-100 px-4 py-3">
              <h2 className="text-sm font-semibold text-navy-900">Payments</h2>
              <Link href={`/admin/payments?loanId=${loan.id}`} className="text-xs text-navy-600 underline">
                Manage payments
              </Link>
            </div>
            <div className="table-wrap">
              <table className="w-full">
                <thead className="bg-navy-50/70">
                  <tr>
                    <th className="th">Date</th>
                    <th className="th">Type</th>
                    <th className="th">Method</th>
                    <th className="th">Receipt</th>
                    <th className="th">Status</th>
                    <th className="th text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-100">
                  {loan.payments.length === 0 ? (
                    <tr><td className="td text-navy-500" colSpan={6}>No payments yet.</td></tr>
                  ) : (
                    loan.payments.map((payment) => (
                      <tr key={payment.id}>
                        <td className="td">{fmtDate(payment.paymentDate)}</td>
                        <td className="td">{PAYMENT_TYPE_LABELS[payment.paymentType as PaymentType]}</td>
                        <td className="td">{PAYMENT_METHOD_LABELS[payment.method as PaymentMethod]}</td>
                        <td className="td font-mono text-xs">{payment.receipt?.receiptNo ?? "—"}</td>
                        <td className="td"><StatusBadge status={payment.status} /></td>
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
            <h2 className="text-sm font-semibold text-navy-900">Loan terms</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-navy-500">Interest rate</dt>
                <dd className="font-medium">{loan.interestRatePct}% per year</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-navy-500">Interest method</dt>
                <dd className="font-medium">{INTEREST_METHOD_LABELS[loan.interestMethod as InterestMethod]}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-navy-500">Principal method</dt>
                <dd className="font-medium">{PRINCIPAL_METHOD_LABELS[loan.principalMethod as PrincipalMethod]}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-navy-500">Total interest</dt>
                <dd className="font-medium">{money(interestTotal)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-navy-500">Total payable</dt>
                <dd className="font-medium">{money(t.totalPayable)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-navy-500">Disbursed</dt>
                <dd className="font-medium">{fmtDate(loan.disbursementDate)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-navy-500">Final due date</dt>
                <dd className="font-medium">{fmtDate(loan.dueDate)}</dd>
              </div>
            </dl>
            {loan.notes ? (
              <p className="mt-3 rounded-lg bg-navy-50 p-3 text-xs text-navy-600">{loan.notes}</p>
            ) : null}
          </section>

          <section className="card card-pad">
            <h2 className="text-sm font-semibold text-navy-900">Edit terms</h2>
            {canEditTerms ? (
              <form action={updateLoanTermsAction.bind(null, loan.id)} className="mt-3 space-y-3">
                <input type="hidden" name="clientId" value={loan.clientId} />
                <div>
                  <label className="label" htmlFor="principal">Principal (₹)</label>
                  <input
                    id="principal"
                    name="principal"
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    defaultValue={(loan.principal / 100).toFixed(2)}
                    className="input"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="label" htmlFor="interestRatePct">Rate % / year</label>
                    <input
                      id="interestRatePct"
                      name="interestRatePct"
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      defaultValue={loan.interestRatePct}
                      className="input"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="durationCount">Instalments</label>
                    <input
                      id="durationCount"
                      name="durationCount"
                      type="number"
                      min="1"
                      max="520"
                      defaultValue={loan.durationCount}
                      className="input"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="label" htmlFor="interestMethod">Interest method</label>
                    <select id="interestMethod" name="interestMethod" defaultValue={loan.interestMethod} className="input">
                      <option value="NONE">No interest</option>
                      <option value="FLAT">Flat</option>
                      <option value="SIMPLE_REDUCING">Simple (reducing)</option>
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="frequency">Frequency</label>
                    <select id="frequency" name="frequency" defaultValue={loan.frequency} className="input">
                      <option value="WEEKLY">Weekly</option>
                      <option value="MONTHLY">Monthly</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="label" htmlFor="disbursementDate">Disbursement date</label>
                  <input
                    id="disbursementDate"
                    name="disbursementDate"
                    type="date"
                    defaultValue={isoDate(loan.disbursementDate)}
                    className="input"
                  />
                </div>
                <div>
                  <label className="label" htmlFor="principalMethod">Principal method</label>
                  <select id="principalMethod" name="principalMethod" defaultValue={loan.principalMethod} className="input">
                    <option value="EQUAL_INSTALMENTS">Equal instalments</option>
                    <option value="BULLET">Bullet</option>
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="notes">Notes</label>
                  <textarea id="notes" name="notes" rows={2} defaultValue={loan.notes ?? ""} className="input" />
                </div>
                <button type="submit" className="btn-primary w-full">Save terms and rebuild schedule</button>
                <p className="text-[11px] text-navy-500">
                  Terms can be edited only before the first payment. Every change is audited.
                </p>
              </form>
            ) : (
              <p className="mt-3 text-xs text-navy-500">
                Payments exist, so the terms are locked. Void the payments first to change them.
              </p>
            )}
          </section>

          {loan.schedules.length !== preview.length ? (
            <p className="text-xs text-overdue">Schedule mismatch found. Save the terms again to rebuild it.</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
