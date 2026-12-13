import { addMonths, addDays } from "./dates";
import type { Frequency, InterestMethod, PrincipalMethod } from "./types";

export const PERIODS_PER_YEAR: Record<Frequency, number> = { WEEKLY: 52, MONTHLY: 12 };

export function addPeriods(start: Date, frequency: Frequency, count: number): Date {
  return frequency === "WEEKLY" ? addDays(start, 7 * count) : addMonths(start, count);
}

export type ScheduleRow = {
  periodNumber: number;
  dueDate: Date;
  principalDue: number;
  interestDue: number;
};

/** Total interest in minor units for the whole loan. */
export function totalInterest(
  principal: number,
  ratePct: number,
  method: InterestMethod,
  durationCount: number,
  frequency: Frequency,
): number {
  if (ratePct <= 0 || method === "NONE" || durationCount <= 0) return 0;
  if (method === "FLAT") {
    return Math.round((principal * ratePct * durationCount) / (100 * PERIODS_PER_YEAR[frequency]));
  }
  // SIMPLE_REDUCING: interest charged each period on the remaining principal.
  const perPeriodPrincipal = Math.floor(principal / durationCount);
  let remaining = principal;
  let total = 0;
  for (let i = 0; i < durationCount; i++) {
    total += Math.round((remaining * ratePct) / (100 * PERIODS_PER_YEAR[frequency]));
    remaining -= perPeriodPrincipal;
  }
  return total;
}

/** Split an amount into n parts, putting rounding remainder on the last part. */
function splitEven(total: number, n: number): number[] {
  if (n <= 0) return [];
  const base = Math.floor(total / n);
  const parts = new Array(n).fill(base);
  parts[n - 1] = total - base * (n - 1);
  return parts;
}

export function buildSchedule(input: {
  principal: number;
  ratePct: number;
  interestMethod: InterestMethod;
  frequency: Frequency;
  durationCount: number;
  disbursementDate: Date;
  principalMethod: PrincipalMethod;
}): ScheduleRow[] {
  const { principal, ratePct, interestMethod, frequency, durationCount, principalMethod } = input;
  if (durationCount <= 0) return [];

  const totalInt = totalInterest(principal, ratePct, interestMethod, durationCount, frequency);
  const interestParts = splitEven(totalInt, durationCount);

  let principalParts: number[];
  if (principalMethod === "BULLET") {
    principalParts = new Array(durationCount).fill(0);
    principalParts[durationCount - 1] = principal;
  } else {
    principalParts = splitEven(principal, durationCount);
  }

  return Array.from({ length: durationCount }, (_, i) => ({
    periodNumber: i + 1,
    dueDate: addPeriods(input.disbursementDate, frequency, i + 1),
    principalDue: principalParts[i],
    interestDue: interestParts[i],
  }));
}

export type LoanTotals = {
  principal: number;
  totalInterest: number;
  totalPayable: number;
  principalPaid: number;
  interestPaid: number;
  otherPaid: number;
  totalPaid: number;
  outstandingPrincipal: number;
  interestOutstanding: number;
  totalRemaining: number;
  progressPct: number;
};

export function loanTotals(
  loan: { principal: number; interestRatePct: number; interestMethod: string; durationCount: number; frequency: string },
  confirmedPayments: { principalAmount: number; interestAmount: number; otherAmount: number }[],
): LoanTotals {
  const totalInt = totalInterest(
    loan.principal,
    loan.interestRatePct,
    loan.interestMethod as InterestMethod,
    loan.durationCount,
    loan.frequency as Frequency,
  );
  const principalPaid = confirmedPayments.reduce((s, p) => s + p.principalAmount, 0);
  const interestPaid = confirmedPayments.reduce((s, p) => s + p.interestAmount, 0);
  const otherPaid = confirmedPayments.reduce((s, p) => s + p.otherAmount, 0);
  const totalPaid = confirmedPayments.reduce(
    (s, p) => s + p.principalAmount + p.interestAmount + p.otherAmount,
    0,
  );
  const totalPayable = loan.principal + totalInt;
  const outstandingPrincipal = Math.max(0, loan.principal - principalPaid);
  const interestOutstanding = Math.max(0, totalInt - interestPaid);

  return {
    principal: loan.principal,
    totalInterest: totalInt,
    totalPayable,
    principalPaid,
    interestPaid,
    otherPaid,
    totalPaid,
    outstandingPrincipal,
    interestOutstanding,
    totalRemaining: Math.max(0, outstandingPrincipal + interestOutstanding),
    progressPct: totalPayable === 0 ? 100 : Math.min(100, Math.round((totalPaid / totalPayable) * 100)),
  };
}

/**
 * Rebuild schedule paid amounts and statuses from confirmed payments.
 * Keeps principal/interest allocation in one place so nothing is counted twice.
 */
export function allocatePayments(
  schedules: { id: string; periodNumber: number; dueDate: Date; principalDue: number; interestDue: number }[],
  payments: { amount: number }[],
  now = new Date(),
) {
  const rows = [...schedules]
    .sort((a, b) => a.periodNumber - b.periodNumber)
    .map((s) => ({
      ...s,
      paidAmount: 0,
      status: "PENDING" as string,
    }));

  for (const payment of payments) {
    let left = payment.amount;
    for (const row of rows) {
      if (left <= 0) break;
      const due = row.principalDue + row.interestDue;
      const capacity = due - row.paidAmount;
      if (capacity <= 0) continue;
      const applied = Math.min(capacity, left);
      row.paidAmount += applied;
      left -= applied;
    }
  }

  for (const row of rows) {
    const due = row.principalDue + row.interestDue;
    if (row.paidAmount >= due) row.status = "PAID";
    else if (row.paidAmount > 0) row.status = row.dueDate < now ? "OVERDUE" : "PARTIAL";
    else row.status = row.dueDate < now ? "OVERDUE" : "PENDING";
  }

  return rows;
}
