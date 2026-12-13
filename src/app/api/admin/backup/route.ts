import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function requireAdminSession() {
  const session = await getSession();
  if (!session || session.role !== "ADMIN") return null;
  return session;
}

export async function GET() {
  const session = await requireAdminSession();
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const [users, clients, loans, schedules, payments, receipts, notifications, auditLogs] =
    await Promise.all([
      prisma.user.findMany(),
      prisma.client.findMany(),
      prisma.loan.findMany(),
      prisma.paymentSchedule.findMany(),
      prisma.payment.findMany(),
      prisma.receipt.findMany(),
      prisma.notification.findMany(),
      prisma.auditLog.findMany(),
    ]);

  await logAudit({
    actorId: session.id,
    action: "EXPORT",
    entity: "Backup",
    after: { payments: payments.length, loans: loans.length },
  });

  const payload = {
    app: "My Loan Tracker",
    version: 1,
    exportedAt: new Date().toISOString(),
    data: { users, clients, loans, schedules, payments, receipts, notifications, auditLogs },
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="my-loan-tracker-backup-${new Date()
        .toISOString()
        .slice(0, 10)}.json"`,
    },
  });
}
