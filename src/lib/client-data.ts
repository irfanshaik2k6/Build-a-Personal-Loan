import { prisma } from "./db";
import { loanTotals, type LoanTotals } from "./finance";

/**
 * All client-side reads go through here and always take the clientId from the
 * verified session. No client-supplied ID is ever used to widen the query.
 */
export async function getClientPortalData(clientId: string) {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    include: {
      user: true,
      loans: {
        include: {
          schedules: { orderBy: { periodNumber: "asc" } },
          payments: {
            where: { status: "CONFIRMED" },
            orderBy: { paymentDate: "desc" },
            include: { receipt: true },
          },
        },
        orderBy: { createdAt: "desc" },
      },
      receipts: { orderBy: { issuedAt: "desc" }, include: { payment: true, loan: true } },
    },
  });
  if (!client) return null;

  const loans = client.loans.map((loan) => ({ loan, totals: loanTotals(loan, loan.payments) }));

  const totals = loans.reduce(
    (acc, { loan, totals: t }) => ({
      original: acc.original + loan.principal,
      paid: acc.paid + t.totalPaid,
      principalPaid: acc.principalPaid + t.principalPaid,
      interestPaid: acc.interestPaid + t.interestPaid,
      remainingPrincipal: acc.remainingPrincipal + t.outstandingPrincipal,
      totalRemaining: acc.totalRemaining + t.totalRemaining,
      totalPayable: acc.totalPayable + t.totalPayable,
    }),
    {
      original: 0,
      paid: 0,
      principalPaid: 0,
      interestPaid: 0,
      remainingPrincipal: 0,
      totalRemaining: 0,
      totalPayable: 0,
    },
  );

  const nextSchedule = client.loans
    .flatMap((loan) =>
      loan.schedules
        .filter((row) => row.status !== "PAID")
        .map((row) => ({ ...row, loanCode: loan.loanCode })),
    )
    .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())[0];

  const allPayments = client.loans
    .flatMap((loan) =>
      loan.payments.map((payment) => ({ ...payment, loanCode: loan.loanCode })),
    )
    .sort((a, b) => b.paymentDate.getTime() - a.paymentDate.getTime());

  const scheduleRows = client.loans.flatMap((loan) =>
    loan.schedules.map((row) => ({
      id: row.id,
      loanId: loan.id,
      loanCode: loan.loanCode,
      periodNumber: row.periodNumber,
      dueDate: row.dueDate,
      amountDue: row.principalDue + row.interestDue,
      paidAmount: row.paidAmount,
      status: row.status,
    })),
  );

  const weeklyPaid = scheduleRows
    .slice(0, 10)
    .map((row) => ({ label: `W${row.periodNumber}`, paid: row.paidAmount / 100 }));

  const notifications = client.user
    ? await prisma.notification.findMany({
        where: { userId: client.user.id },
        orderBy: { createdAt: "desc" },
        take: 10,
      })
    : [];

  return {
    client,
    loans,
    totals,
    nextSchedule,
    allPayments,
    scheduleRows,
    weeklyPaid,
    notifications,
    receipts: client.receipts,
  };
}

export type PortalData = NonNullable<Awaited<ReturnType<typeof getClientPortalData>>>;
export type PortalTotals = LoanTotals;
