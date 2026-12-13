import { prisma } from "./db";
import { loanTotals, type LoanTotals } from "./finance";
import { startOfMonthUTC, startOfWeekUTC } from "./format";

const confirmed = { status: "CONFIRMED" } as const;

export type LoanRecord = Awaited<ReturnType<typeof getLoans>>[number];
export type LoanWithTotals = LoanRecord & { totals: LoanTotals; nextDue: Date | null };

export async function getLoans(where: Record<string, unknown> = {}) {
  return prisma.loan.findMany({
    where,
    include: {
      client: true,
      schedules: { orderBy: { periodNumber: "asc" } },
      payments: { where: confirmed, orderBy: { paymentDate: "asc" } },
    },
    orderBy: { createdAt: "desc" },
  });
}

export function withTotals(loan: LoanRecord): LoanWithTotals {
  const nextDue =
    loan.schedules.find((s) => s.status !== "PAID" && s.dueDate.getTime() >= Date.now())?.dueDate ??
    null;
  return {
    ...loan,
    totals: loanTotals(loan, loan.payments),
    nextDue,
  };
}

export async function getLoanById(id: string) {
  const loan = await prisma.loan.findUnique({
    where: { id },
    include: {
      client: { include: { user: true } },
      schedules: { orderBy: { periodNumber: "asc" } },
      payments: {
        orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
        include: { receipt: true, recordedBy: true },
      },
    },
  });
  if (!loan) return null;
  const confirmedPayments = loan.payments.filter((p) => p.status === "CONFIRMED");
  return {
    ...loan,
    totals: loanTotals(loan, confirmedPayments),
    confirmedPayments,
  };
}

export type DashboardData = Awaited<ReturnType<typeof getDashboard>>;

export async function getDashboard() {
  const now = new Date();
  const weekStart = startOfWeekUTC(now);
  const monthStart = startOfMonthUTC(now);

  const [clients, loans, payments, schedules] = await Promise.all([
    prisma.client.findMany({ orderBy: { createdAt: "desc" } }),
    getLoans(),
    prisma.payment.findMany({
      where: confirmed,
      include: { client: true, loan: true },
      orderBy: { paymentDate: "desc" },
    }),
    prisma.paymentSchedule.findMany({ include: { loan: { include: { client: true } } } }),
  ]);

  const activeClients = clients.filter((c) => c.status === "ACTIVE").length;
  const totalPrincipal = loans.reduce((s, l) => s + l.principal, 0);
  const principalRecovered = payments.reduce((s, p) => s + p.principalAmount, 0);
  const interestCollected = payments.reduce((s, p) => s + p.interestAmount, 0);
  const outstandingPrincipal = Math.max(0, totalPrincipal - principalRecovered);

  const weekCollected = payments
    .filter((p) => p.paymentDate >= weekStart)
    .reduce((s, p) => s + p.amount, 0);
  const monthCollected = payments
    .filter((p) => p.paymentDate >= monthStart)
    .reduce((s, p) => s + p.amount, 0);

  const overdueRows = schedules.filter(
    (s) => s.status !== "PAID" && s.dueDate < now,
  );
  const overdueAmount = overdueRows.reduce(
    (s, x) => s + Math.max(0, x.principalDue + x.interestDue - x.paidAmount),
    0,
  );
  const in7Days = new Date(now.getTime() + 7 * 86_400_000);
  const upcomingRows = schedules.filter(
    (s) => s.status !== "PAID" && s.dueDate >= now && s.dueDate <= in7Days,
  );
  const upcomingAmount = upcomingRows.reduce(
    (s, x) => s + Math.max(0, x.principalDue + x.interestDue - x.paidAmount),
    0,
  );

  // Weekly series: last 8 weeks (Monday-based).
  const weekly: { label: string; collected: number; principal: number; interest: number }[] = [];
  for (let i = 7; i >= 0; i--) {
    const start = new Date(weekStart.getTime() - i * 7 * 86_400_000);
    const end = new Date(start.getTime() + 7 * 86_400_000);
    const rows = payments.filter((p) => p.paymentDate >= start && p.paymentDate < end);
    weekly.push({
      label: start.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" }),
      collected: rows.reduce((s, p) => s + p.amount, 0) / 100,
      principal: rows.reduce((s, p) => s + p.principalAmount, 0) / 100,
      interest: rows.reduce((s, p) => s + p.interestAmount, 0) / 100,
    });
  }

  // Monthly series: last 6 months.
  const monthly: { label: string; collected: number; principal: number }[] = [];
  for (let i = 5; i >= 0; i--) {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i + 1, 1));
    const rows = payments.filter((p) => p.paymentDate >= start && p.paymentDate < end);
    monthly.push({
      label: start.toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }),
      collected: rows.reduce((s, p) => s + p.amount, 0) / 100,
      principal: rows.reduce((s, p) => s + p.principalAmount, 0) / 100,
    });
  }

  const clientPerformance = clients
    .map((client) => {
      const clientLoans = loans.filter((l) => l.clientId === client.id);
      const totalDue = clientLoans.reduce(
        (s, l) => s + withTotals(l).totals.totalPayable,
        0,
      );
      const paid = clientLoans.reduce((s, l) => s + withTotals(l).totals.totalPaid, 0);
      return {
        id: client.id,
        name: client.fullName,
        status: client.status,
        paid: paid / 100,
        due: totalDue / 100,
        rate: totalDue === 0 ? 0 : Math.round((paid / totalDue) * 100),
      };
    })
    .sort((a, b) => b.rate - a.rate)
    .slice(0, 6);

  return {
    activeClients,
    totalClients: clients.length,
    totalPrincipal,
    principalRecovered,
    interestCollected,
    outstandingPrincipal,
    weekCollected,
    monthCollected,
    overdueCount: overdueRows.length,
    overdueAmount,
    upcomingCount: upcomingRows.length,
    upcomingAmount,
    weekly,
    monthly,
    clientPerformance,
    loans: loans.map(withTotals),
    recentPayments: payments.slice(0, 8),
    overdueRows: overdueRows.slice(0, 6),
    upcomingRows: upcomingRows.slice(0, 6),
  };
}
