import { prisma } from "./db";
import { loanTotals } from "./finance";
import { fmtDate, moneyPlain } from "./format";

export type ExportDataset = "payments" | "clients" | "loans" | "schedules";

export type ExportTable = { title: string; columns: string[]; rows: (string | number)[][] };

export async function buildExport(dataset: ExportDataset): Promise<ExportTable> {
  if (dataset === "clients") {
    const clients = await prisma.client.findMany({
      include: { loans: { include: { payments: { where: { status: "CONFIRMED" } } } }, user: true },
      orderBy: { clientCode: "asc" },
    });
    return {
      title: "Clients",
      columns: ["Client ID", "Full name", "Phone", "Email", "Address", "Joined", "Status", "Login", "Loans", "Principal lent", "Outstanding principal"],
      rows: clients.map((client) => {
        const totals = client.loans.map((loan) => loanTotals(loan, loan.payments));
        return [
          client.clientCode,
          client.fullName,
          client.phone,
          client.email ?? "",
          client.address ?? "",
          fmtDate(client.joiningDate),
          client.status,
          client.user?.email ?? "No login",
          client.loans.length,
          moneyPlain(totals.reduce((s, t) => s + t.principal, 0)),
          moneyPlain(totals.reduce((s, t) => s + t.outstandingPrincipal, 0)),
        ];
      }),
    };
  }

  if (dataset === "loans") {
    const loans = await prisma.loan.findMany({
      include: { client: true, payments: { where: { status: "CONFIRMED" } } },
      orderBy: { loanCode: "asc" },
    });
    return {
      title: "Loans",
      columns: ["Loan ID", "Client ID", "Client", "Principal", "Rate % p.a.", "Interest method", "Frequency", "Instalments", "Disbursed", "Due date", "Principal paid", "Interest paid", "Outstanding principal", "Interest due", "Total remaining", "Status"],
      rows: loans.map((loan) => {
        const t = loanTotals(loan, loan.payments);
        return [
          loan.loanCode,
          loan.client.clientCode,
          loan.client.fullName,
          moneyPlain(loan.principal),
          loan.interestRatePct,
          loan.interestMethod,
          loan.frequency,
          loan.durationCount,
          fmtDate(loan.disbursementDate),
          fmtDate(loan.dueDate),
          moneyPlain(t.principalPaid),
          moneyPlain(t.interestPaid),
          moneyPlain(t.outstandingPrincipal),
          moneyPlain(t.interestOutstanding),
          moneyPlain(t.totalRemaining),
          loan.status,
        ];
      }),
    };
  }

  if (dataset === "schedules") {
    const rows = await prisma.paymentSchedule.findMany({
      include: { loan: { include: { client: true } } },
      orderBy: [{ loanId: "asc" }, { periodNumber: "asc" }],
    });
    return {
      title: "Payment schedule",
      columns: ["Loan ID", "Client", "Instalment", "Due date", "Principal due", "Interest due", "Total due", "Paid", "Status"],
      rows: rows.map((row) => [
        row.loan.loanCode,
        row.loan.client.fullName,
        row.periodNumber,
        fmtDate(row.dueDate),
        moneyPlain(row.principalDue),
        moneyPlain(row.interestDue),
        moneyPlain(row.principalDue + row.interestDue),
        moneyPlain(row.paidAmount),
        row.status,
      ]),
    };
  }

  const payments = await prisma.payment.findMany({
    include: { client: true, loan: true, receipt: true },
    orderBy: { paymentDate: "asc" },
  });
  return {
    title: "Payments",
    columns: ["Date", "Receipt", "Client ID", "Client", "Loan ID", "Amount", "Principal", "Interest", "Other", "Type", "Method", "Reference", "Status", "Notes"],
    rows: payments.map((payment) => [
      fmtDate(payment.paymentDate),
      payment.receipt?.receiptNo ?? "",
      payment.client.clientCode,
      payment.client.fullName,
      payment.loan.loanCode,
      moneyPlain(payment.amount),
      moneyPlain(payment.principalAmount),
      moneyPlain(payment.interestAmount),
      moneyPlain(payment.otherAmount),
      payment.paymentType,
      payment.method,
      payment.reference ?? "",
      payment.status,
      payment.notes ?? "",
    ]),
  };
}
