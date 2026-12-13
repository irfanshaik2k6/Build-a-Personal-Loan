import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { fmtDateTime, money, startOfMonthUTC, startOfWeekUTC } from "@/lib/format";
import { generateRemindersAction, markAdminNotificationsReadAction } from "@/app/admin/actions";
import { Flash } from "@/components/flash";

export const dynamic = "force-dynamic";

export default async function AdminNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const session = await requireAdmin();
  const { ok, err } = await searchParams;

  const [notifications, payments] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: session.id },
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
    prisma.payment.findMany({
      where: { status: "CONFIRMED" },
      select: { amount: true, paymentDate: true },
    }),
  ]);

  const weekStart = startOfWeekUTC(new Date());
  const monthStart = startOfMonthUTC(new Date());
  const weekTotal = payments.filter((p) => p.paymentDate >= weekStart).reduce((s, p) => s + p.amount, 0);
  const monthTotal = payments.filter((p) => p.paymentDate >= monthStart).reduce((s, p) => s + p.amount, 0);
  const weekCount = payments.filter((p) => p.paymentDate >= weekStart).length;
  const monthCount = payments.filter((p) => p.paymentDate >= monthStart).length;
  const unread = notifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-5">
      <Flash ok={ok} err={err} />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-navy-900 sm:text-2xl">Alerts and reminders</h1>
          <p className="mt-1 text-sm text-navy-500">
            {unread} unread. Reminders are sent to the client and to you.
          </p>
        </div>
        <div className="flex gap-2">
          <form action={generateRemindersAction}>
            <button type="submit" className="btn-primary text-xs">Generate reminders</button>
          </form>
          <form action={markAdminNotificationsReadAction}>
            <button type="submit" className="btn-secondary text-xs">Mark all read</button>
          </form>
        </div>
      </div>

      <section className="grid gap-3 sm:grid-cols-2">
        <div className="card card-pad">
          <p className="text-[11px] uppercase tracking-wide text-navy-500">Weekly collection summary</p>
          <p className="mt-2 text-2xl font-bold text-paid">{money(weekTotal)}</p>
          <p className="mt-1 text-xs text-navy-500">{weekCount} payment(s) since Monday</p>
        </div>
        <div className="card card-pad">
          <p className="text-[11px] uppercase tracking-wide text-navy-500">Monthly collection summary</p>
          <p className="mt-2 text-2xl font-bold text-paid">{money(monthTotal)}</p>
          <p className="mt-1 text-xs text-navy-500">{monthCount} payment(s) this month</p>
        </div>
      </section>

      <section className="card">
        <div className="border-b border-navy-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-navy-900">Notifications</h2>
        </div>
        <ul className="divide-y divide-navy-100">
          {notifications.length === 0 ? (
            <li className="px-4 py-6 text-sm text-navy-500">
              No notifications. Use “Generate reminders” to create upcoming and overdue alerts.
            </li>
          ) : (
            notifications.map((item) => (
              <li key={item.id} className={`px-4 py-3 ${item.read ? "" : "bg-navy-50/60"}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-navy-900">{item.title}</p>
                  <span className="text-[11px] text-navy-400">{fmtDateTime(item.createdAt)}</span>
                </div>
                <p className="mt-1 text-sm text-navy-600">{item.body}</p>
                <p className="mt-1 text-[11px] uppercase tracking-wide text-navy-400">{item.type}</p>
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  );
}
