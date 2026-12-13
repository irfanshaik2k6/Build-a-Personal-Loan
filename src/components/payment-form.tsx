import Link from "next/link";
import { isoDate } from "@/lib/format";

export type LoanOption = {
  id: string;
  label: string;
  clientName: string;
  remaining: number;
};

export function PaymentForm({
  action,
  loans,
  defaults,
  redirectTo,
  submitLabel,
  submissionToken,
}: {
  action: (formData: FormData) => void | Promise<void>;
  loans: LoanOption[];
  defaults?: {
    loanId?: string;
    amount?: number;
    paymentType?: string;
    method?: string;
    reference?: string;
    notes?: string;
    status?: string;
    paymentDate?: string;
  };
  redirectTo: string;
  submitLabel: string;
  submissionToken?: string;
}) {
  return (
    <form action={action} className="card card-pad space-y-4">
      <input type="hidden" name="redirectTo" value={redirectTo} />
      {submissionToken ? <input type="hidden" name="submissionToken" value={submissionToken} /> : null}

      <div>
        <label className="label" htmlFor="loanId">Loan *</label>
        <select id="loanId" name="loanId" required defaultValue={defaults?.loanId ?? ""} className="input">
          <option value="">Select a loan</option>
          {loans.map((loan) => (
            <option key={loan.id} value={loan.id}>
              {loan.label} — {loan.clientName} (remaining ₹{(loan.remaining / 100).toFixed(2)})
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="amount">Amount received (₹) *</label>
          <input
            id="amount"
            name="amount"
            type="number"
            step="0.01"
            min="0.01"
            required
            defaultValue={defaults?.amount ? (defaults.amount / 100).toFixed(2) : ""}
            className="input"
          />
        </div>
        <div>
          <label className="label" htmlFor="paymentDate">Payment date *</label>
          <input
            id="paymentDate"
            name="paymentDate"
            type="date"
            required
            defaultValue={defaults?.paymentDate ?? isoDate(new Date())}
            className="input"
          />
        </div>
        <div>
          <label className="label" htmlFor="paymentType">Payment type</label>
          <select id="paymentType" name="paymentType" defaultValue={defaults?.paymentType ?? "PRINCIPAL"} className="input">
            <option value="PRINCIPAL">Principal</option>
            <option value="INTEREST">Interest</option>
            <option value="OTHER">Other (fee, penalty)</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="method">Payment method</label>
          <select id="method" name="method" defaultValue={defaults?.method ?? "CASH"} className="input">
            <option value="CASH">Cash</option>
            <option value="UPI">UPI</option>
            <option value="BANK_TRANSFER">Bank transfer</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="reference">Transaction reference</label>
          <input id="reference" name="reference" defaultValue={defaults?.reference ?? ""} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="status">Payment status</label>
          <select id="status" name="status" defaultValue={defaults?.status ?? "CONFIRMED"} className="input">
            <option value="CONFIRMED">Confirmed (visible to client)</option>
            <option value="PENDING">Pending (not counted)</option>
          </select>
        </div>
      </div>

      <div>
        <label className="label" htmlFor="notes">Notes</label>
        <textarea id="notes" name="notes" rows={2} defaultValue={defaults?.notes ?? ""} className="input" />
      </div>

      <div className="flex gap-2">
        <button type="submit" className="btn-primary">{submitLabel}</button>
        <Link href={redirectTo} className="btn-secondary">Cancel</Link>
      </div>
      <p className="text-[11px] text-navy-500">
        A confirmed payment creates a receipt and updates the client dashboard. Pending payments are not
        counted until you confirm them.
      </p>
    </form>
  );
}
