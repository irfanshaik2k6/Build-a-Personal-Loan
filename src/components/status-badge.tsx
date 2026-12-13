const MAP: Record<string, string> = {
  PAID: "badge-paid",
  CONFIRMED: "badge-paid",
  ACTIVE: "badge-paid",
  COMPLETED: "badge-paid",
  SETTLED: "badge-paid",
  PENDING: "badge-pending",
  PARTIAL: "badge-partial",
  INACTIVE: "badge-pending",
  OVERDUE: "badge-overdue",
  VOID: "badge-overdue",
  INACTIVE_LOAN: "badge-pending",
};

const LABELS: Record<string, string> = {
  PAID: "Paid",
  PARTIAL: "Partially paid",
  PENDING: "Pending",
  OVERDUE: "Overdue",
  CONFIRMED: "Confirmed",
  VOID: "Void",
  ACTIVE: "Active",
  COMPLETED: "Completed",
  INACTIVE: "Inactive",
};

export function StatusBadge({ status }: { status: string }) {
  const cls = MAP[status] ?? "badge-pending";
  return <span className={cls}>{LABELS[status] ?? status}</span>;
}
