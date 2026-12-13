import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;

function toDate(value: unknown): Date | null {
  if (!value) return null;
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Restore a JSON backup. This replaces all app data, so it is admin-only
 * and logged as an audit event.
 */
export async function POST(request: Request) {
  const session = await getSession();
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const url = new URL(request.url);
  if (url.searchParams.get("confirm") !== "RESTORE") {
    return NextResponse.json({ error: "Confirmation required" }, { status: 400 });
  }

  let payload: { app?: string; data?: Record<string, Row[]> };
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON file" }, { status: 400 });
  }

  const data = payload?.data;
  if (!data || !Array.isArray(data.users) || !Array.isArray(data.clients)) {
    return NextResponse.json({ error: "This file is not a My Loan Tracker backup." }, { status: 400 });
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.auditLog.deleteMany();
      await tx.notification.deleteMany();
      await tx.receipt.deleteMany();
      await tx.payment.deleteMany();
      await tx.paymentSchedule.deleteMany();
      await tx.loan.deleteMany();
      await tx.user.deleteMany();
      await tx.client.deleteMany();

      for (const row of data.clients) {
        await tx.client.create({
          data: {
            id: String(row.id),
            clientCode: String(row.clientCode),
            fullName: String(row.fullName),
            phone: String(row.phone),
            email: (row.email as string) ?? null,
            address: (row.address as string) ?? null,
            joiningDate: toDate(row.joiningDate) ?? new Date(),
            status: String(row.status ?? "ACTIVE"),
            notes: (row.notes as string) ?? null,
            createdAt: toDate(row.createdAt) ?? new Date(),
            updatedAt: toDate(row.updatedAt) ?? new Date(),
          },
        });
      }

      for (const row of data.users) {
        await tx.user.create({
          data: {
            id: String(row.id),
            email: String(row.email),
            passwordHash: String(row.passwordHash),
            role: String(row.role),
            active: Boolean(row.active),
            clientId: (row.clientId as string) ?? null,
            createdAt: toDate(row.createdAt) ?? new Date(),
            updatedAt: toDate(row.updatedAt) ?? new Date(),
          },
        });
      }

      for (const row of data.loans ?? []) {
        await tx.loan.create({
          data: {
            id: String(row.id),
            loanCode: String(row.loanCode),
            clientId: String(row.clientId),
            principal: Number(row.principal),
            interestRatePct: Number(row.interestRatePct ?? 0),
            interestMethod: String(row.interestMethod ?? "FLAT"),
            frequency: String(row.frequency ?? "WEEKLY"),
            durationCount: Number(row.durationCount),
            disbursementDate: toDate(row.disbursementDate) ?? new Date(),
            dueDate: toDate(row.dueDate) ?? new Date(),
            principalMethod: String(row.principalMethod ?? "EQUAL_INSTALMENTS"),
            status: String(row.status ?? "ACTIVE"),
            notes: (row.notes as string) ?? null,
            settledAt: toDate(row.settledAt),
            createdAt: toDate(row.createdAt) ?? new Date(),
            updatedAt: toDate(row.updatedAt) ?? new Date(),
          },
        });
      }

      for (const row of data.schedules ?? []) {
        await tx.paymentSchedule.create({
          data: {
            id: String(row.id),
            loanId: String(row.loanId),
            periodNumber: Number(row.periodNumber),
            dueDate: toDate(row.dueDate) ?? new Date(),
            principalDue: Number(row.principalDue),
            interestDue: Number(row.interestDue),
            paidAmount: Number(row.paidAmount ?? 0),
            status: String(row.status ?? "PENDING"),
          },
        });
      }

      for (const row of data.payments ?? []) {
        await tx.payment.create({
          data: {
            id: String(row.id),
            loanId: String(row.loanId),
            clientId: String(row.clientId),
            paymentDate: toDate(row.paymentDate) ?? new Date(),
            amount: Number(row.amount),
            principalAmount: Number(row.principalAmount ?? 0),
            interestAmount: Number(row.interestAmount ?? 0),
            otherAmount: Number(row.otherAmount ?? 0),
            paymentType: String(row.paymentType ?? "PRINCIPAL"),
            method: String(row.method ?? "CASH"),
            reference: (row.reference as string) ?? null,
            notes: (row.notes as string) ?? null,
            status: String(row.status ?? "CONFIRMED"),
            submissionToken: (row.submissionToken as string) ?? null,
            recordedById: (row.recordedById as string) ?? null,
            createdAt: toDate(row.createdAt) ?? new Date(),
            updatedAt: toDate(row.updatedAt) ?? new Date(),
          },
        });
      }

      for (const row of data.receipts ?? []) {
        await tx.receipt.create({
          data: {
            id: String(row.id),
            receiptNo: String(row.receiptNo),
            paymentId: String(row.paymentId),
            clientId: String(row.clientId),
            loanId: String(row.loanId),
            amount: Number(row.amount),
            issuedAt: toDate(row.issuedAt) ?? new Date(),
          },
        });
      }

      for (const row of data.notifications ?? []) {
        await tx.notification.create({
          data: {
            id: String(row.id),
            userId: String(row.userId),
            audience: String(row.audience),
            type: String(row.type),
            title: String(row.title),
            body: String(row.body),
            read: Boolean(row.read),
            createdAt: toDate(row.createdAt) ?? new Date(),
          },
        });
      }
    });
  } catch (error) {
    console.error("restore failed", error);
    return NextResponse.json(
      { error: "Restore failed. The existing data was not changed." },
      { status: 500 },
    );
  }

  await logAudit({
    actorId: session.id,
    action: "RESTORE",
    entity: "Backup",
    after: { restoredAt: new Date().toISOString(), payments: data.payments?.length ?? 0 },
  });

  return new NextResponse(null, {
    status: 303,
    headers: { Location: "/admin/reports?ok=Backup%20restored." },
  });
}
