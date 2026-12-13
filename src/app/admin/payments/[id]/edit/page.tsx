import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { loanTotals } from "@/lib/finance";
import { isoDate } from "@/lib/format";
import { updatePaymentAction } from "@/app/admin/actions";
import { PaymentForm, type LoanOption } from "@/components/payment-form";
import { Flash } from "@/components/flash";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function EditPaymentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ err?: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const { err } = await searchParams;

  const payment = await prisma.payment.findUnique({
    where: { id },
    include: { loan: { include: { client: true, payments: { where: { status: "CONFIRMED" } }, schedules: true } } },
  });
  if (!payment) notFound();

  const options: LoanOption[] = [
    {
      id: payment.loanId,
      label: `${payment.loan.loanCode} (this payment's loan)`,
      clientName: payment.loan.client.fullName,
      remaining: loanTotals(payment.loan, payment.loan.payments).totalRemaining,
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <Link href="/admin/payments" className="text-xs font-medium text-navy-600 hover:text-navy-900">
          ← Back to payments
        </Link>
        <h1 className="mt-2 text-xl font-bold text-navy-900 sm:text-2xl">Edit payment</h1>
        <p className="mt-1 text-sm text-navy-500">
          Corrections are saved with a full before-and-after entry in the audit log.
        </p>
      </div>

      <Flash err={err} />

      <PaymentForm
        action={updatePaymentAction.bind(null, payment.id)}
        loans={options}
        redirectTo="/admin/payments"
        submitLabel="Save correction"
        defaults={{
          loanId: payment.loanId,
          amount: payment.amount,
          paymentType: payment.paymentType,
          method: payment.method,
          reference: payment.reference ?? "",
          notes: payment.notes ?? "",
          status: payment.status === "PENDING" ? "PENDING" : "CONFIRMED",
          paymentDate: isoDate(payment.paymentDate),
        }}
      />
    </div>
  );
}
