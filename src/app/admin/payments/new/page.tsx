import Link from "next/link";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { loanTotals } from "@/lib/finance";
import { recordPaymentAction } from "@/app/admin/actions";
import { PaymentForm, type LoanOption } from "@/components/payment-form";
import { Flash } from "@/components/flash";

export const dynamic = "force-dynamic";

export default async function NewPaymentPage({
  searchParams,
}: {
  searchParams: Promise<{ loanId?: string; clientId?: string; err?: string }>;
}) {
  const { loanId, clientId, err } = await searchParams;

  const loans = await prisma.loan.findMany({
    where: {
      status: { not: "COMPLETED" },
      ...(clientId ? { clientId } : {}),
    },
    include: {
      client: true,
      schedules: true,
      payments: { where: { status: "CONFIRMED" } },
    },
    orderBy: { loanCode: "asc" },
  });

  const options: LoanOption[] = loans.map((loan) => ({
    id: loan.id,
    label: loan.loanCode,
    clientName: loan.client.fullName,
    remaining: loanTotals(loan, loan.payments).totalRemaining,
  }));

  return (
    <div className="space-y-5">
      <div>
        <Link href="/admin/payments" className="text-xs font-medium text-navy-600 hover:text-navy-900">
          ← Back to payments
        </Link>
        <h1 className="mt-2 text-xl font-bold text-navy-900 sm:text-2xl">Record payment</h1>
        <p className="mt-1 text-sm text-navy-500">
          Enter the amount received. The app splits it into principal, interest or other, then updates
          the schedule.
        </p>
      </div>

      <Flash err={err} />

      {options.length === 0 ? (
        <div className="card card-pad text-sm text-navy-600">
          No open loans. <Link href="/admin/loans/new" className="font-semibold underline">Create a loan first</Link>.
        </div>
      ) : (
        <PaymentForm
          action={recordPaymentAction}
          loans={options}
          redirectTo={loanId ? `/admin/loans/${loanId}` : "/admin/payments"}
          submitLabel="Save payment"
          submissionToken={randomUUID()}
          defaults={{ loanId: loanId ?? undefined }}
        />
      )}
    </div>
  );
}
