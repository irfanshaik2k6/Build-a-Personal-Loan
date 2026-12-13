import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireClient } from "@/lib/auth";
import { fmtDate, money } from "@/lib/format";
import { ReceiptActions } from "@/components/receipt-actions";
import { StatusBadge } from "@/components/status-badge";
import { PAYMENT_METHOD_LABELS, PAYMENT_TYPE_LABELS, type PaymentMethod, type PaymentType } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireClient();
  const { id } = await params;

  // Always scope by the session client. A changed URL cannot read another client's receipt.
  const receipt = await prisma.receipt.findFirst({
    where: { id, clientId: session.clientId },
    include: { client: true, loan: true, payment: true },
  });
  if (!receipt) notFound();

  const settled = receipt.loan.status === "COMPLETED";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <Link href="/portal/receipts" className="text-xs font-medium text-navy-600 hover:text-navy-900">
          ← Back to receipts
        </Link>
        <ReceiptActions
          data={{
            receiptNo: receipt.receiptNo,
            clientName: receipt.client.fullName,
            clientCode: receipt.client.clientCode,
            loanCode: receipt.loan.loanCode,
            paymentDate: fmtDate(receipt.payment.paymentDate),
            amount: money(receipt.amount),
            category: PAYMENT_TYPE_LABELS[receipt.payment.paymentType as PaymentType],
            method: PAYMENT_METHOD_LABELS[receipt.payment.method as PaymentMethod],
            status: receipt.payment.status,
            settled,
          }}
        />
      </div>

      <article className="card print-sheet card-pad sm:p-8">
        <header className="flex items-start justify-between gap-4 border-b border-navy-100 pb-4">
          <div>
            <p className="text-lg font-bold text-navy-900">My Loan Tracker</p>
            <p className="text-xs text-navy-500">Payment receipt</p>
          </div>
          <div className="text-right">
            <p className="font-mono text-sm font-semibold text-navy-900">{receipt.receiptNo}</p>
            <p className="text-xs text-navy-500">{fmtDate(receipt.issuedAt)}</p>
          </div>
        </header>

        <dl className="mt-5 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-navy-500">Client name</dt>
            <dd className="font-medium text-navy-900">{receipt.client.fullName}</dd>
          </div>
          <div>
            <dt className="text-xs text-navy-500">Client ID</dt>
            <dd className="font-medium text-navy-900">{receipt.client.clientCode}</dd>
          </div>
          <div>
            <dt className="text-xs text-navy-500">Loan ID</dt>
            <dd className="font-medium text-navy-900">{receipt.loan.loanCode}</dd>
          </div>
          <div>
            <dt className="text-xs text-navy-500">Payment date</dt>
            <dd className="font-medium text-navy-900">{fmtDate(receipt.payment.paymentDate)}</dd>
          </div>
          <div>
            <dt className="text-xs text-navy-500">Payment category</dt>
            <dd className="font-medium text-navy-900">
              {PAYMENT_TYPE_LABELS[receipt.payment.paymentType as PaymentType]}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-navy-500">Payment method</dt>
            <dd className="font-medium text-navy-900">
              {PAYMENT_METHOD_LABELS[receipt.payment.method as PaymentMethod]}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-navy-500">Payment status</dt>
            <dd className="mt-1"><StatusBadge status={receipt.payment.status} /></dd>
          </div>
          <div>
            <dt className="text-xs text-navy-500">Amount received</dt>
            <dd className="text-lg font-bold text-navy-900">{money(receipt.amount)}</dd>
          </div>
        </dl>

        <div className="mt-6 rounded-lg bg-navy-50 p-4 text-xs leading-relaxed text-navy-600">
          <p className="font-semibold text-navy-800">Important</p>
          <p className="mt-1">
            {settled
              ? "This receipt confirms the payment received. The loan is now fully settled."
              : "This receipt confirms the payment received. It is not proof that the whole loan is settled."}
          </p>
          <p className="mt-1">This is a computer generated receipt from My Loan Tracker.</p>
        </div>
      </article>
    </div>
  );
}
