"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { hashPassword, requireAdmin, type SessionUser } from "@/lib/auth";
import { logAudit, notifyUser } from "@/lib/audit";
import { allocatePayments, buildSchedule, loanTotals } from "@/lib/finance";
import { addPeriods } from "@/lib/finance";
import { parseDateInput, toMinor } from "@/lib/format";
import type { Frequency, InterestMethod, PrincipalMethod } from "@/lib/types";

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

function back(path: string, params: { ok?: string; err?: string }): never {
  const search = new URLSearchParams();
  if (params.ok) search.set("ok", params.ok);
  if (params.err) search.set("err", params.err);
  redirect(`${path}${search.toString() ? `?${search.toString()}` : ""}`);
}

function text(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}

async function admin(): Promise<SessionUser> {
  return requireAdmin();
}

async function nextCode(prefix: string, existing: string[], start: number): Promise<string> {
  let max = start;
  for (const code of existing) {
    const n = Number(code.replace(/\D/g, ""));
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${prefix}-${max + 1}`;
}

async function nextReceiptNo(tx: Prisma.TransactionClient): Promise<string> {
  const count = await tx.receipt.count();
  return `RCPT-${String(count + 1).padStart(5, "0")}`;
}

/** Rebuild schedule allocation and loan status from confirmed payments only. */
async function recomputeLoan(tx: Prisma.TransactionClient, loanId: string) {
  const loan = await tx.loan.findUnique({
    where: { id: loanId },
    include: {
      schedules: { orderBy: { periodNumber: "asc" } },
      payments: { where: { status: "CONFIRMED" }, orderBy: [{ paymentDate: "asc" }, { createdAt: "asc" }] },
    },
  });
  if (!loan) return;

  const rows = allocatePayments(loan.schedules, loan.payments);
  for (const row of rows) {
    await tx.paymentSchedule.update({
      where: { id: row.id },
      data: { paidAmount: row.paidAmount, status: row.status },
    });
  }

  const totals = loanTotals(loan, loan.payments);
  const overdue = rows.some((r) => r.status === "OVERDUE");
  const settled = totals.totalRemaining <= 0 || totals.outstandingPrincipal <= 0;

  await tx.loan.update({
    where: { id: loanId },
    data: {
      status: settled ? "COMPLETED" : overdue ? "OVERDUE" : "ACTIVE",
      settledAt: settled ? (loan.settledAt ?? new Date()) : null,
    },
  });
}

/* ------------------------------------------------------------------ */
/* clients                                                             */
/* ------------------------------------------------------------------ */

const clientSchema = z.object({
  fullName: z.string().min(2, "Full name is too short.").max(80),
  phone: z.string().min(6, "Enter a valid phone number.").max(20),
  email: z.string().email("Enter a valid email.").optional(),
  address: z.string().max(200).optional(),
  joiningDate: z.string().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
  notes: z.string().max(2000).optional(),
  password: z.string().min(8, "Password must be at least 8 characters.").optional(),
});

export async function createClientAction(formData: FormData) {
  const actor = await admin();
  const parsed = clientSchema.safeParse({
    fullName: text(formData, "fullName"),
    phone: text(formData, "phone"),
    email: text(formData, "email") || undefined,
    address: text(formData, "address") || undefined,
    joiningDate: text(formData, "joiningDate") || undefined,
    status: text(formData, "status") || "ACTIVE",
    notes: text(formData, "notes") || undefined,
    password: text(formData, "password") || undefined,
  });

  if (!parsed.success) back("/admin/clients/new", { err: parsed.error.issues[0].message });
  const data = parsed.data;

  if (data.email) {
    const clash = await prisma.user.findUnique({ where: { email: data.email.toLowerCase() } });
    if (clash) back("/admin/clients/new", { err: "That email already has a login account." });
  }

  const codes = await prisma.client.findMany({ select: { clientCode: true } });
  const clientCode = await nextCode("CL", codes.map((c) => c.clientCode), 1000);

  const client = await prisma.$transaction(async (tx) => {
    const created = await tx.client.create({
      data: {
        clientCode,
        fullName: data.fullName,
        phone: data.phone,
        email: data.email?.toLowerCase() ?? null,
        address: data.address ?? null,
        joiningDate: parseDateInput(data.joiningDate) ?? new Date(),
        status: data.status,
        notes: data.notes ?? null,
      },
    });

    if (data.email && data.password) {
      await tx.user.create({
        data: {
          email: data.email.toLowerCase(),
          passwordHash: hashPassword(data.password),
          role: "CLIENT",
          active: data.status === "ACTIVE",
          clientId: created.id,
        },
      });
    }
    return created;
  });

  await logAudit({
    actorId: actor.id,
    action: "CREATE",
    entity: "Client",
    entityId: client.id,
    clientId: client.id,
    after: { clientCode, fullName: data.fullName, phone: data.phone, hasLogin: Boolean(data.email && data.password) },
  });

  revalidatePath("/admin/clients");
  revalidatePath("/admin");
  back(`/admin/clients/${client.id}`, { ok: `Client ${clientCode} created.` });
}

export async function updateClientAction(clientId: string, formData: FormData) {
  const actor = await admin();
  const existing = await prisma.client.findUnique({ where: { id: clientId }, include: { user: true } });
  if (!existing) back("/admin/clients", { err: "Client not found." });

  const parsed = clientSchema.safeParse({
    fullName: text(formData, "fullName"),
    phone: text(formData, "phone"),
    email: text(formData, "email") || undefined,
    address: text(formData, "address") || undefined,
    joiningDate: text(formData, "joiningDate") || undefined,
    status: text(formData, "status") || existing.status,
    notes: text(formData, "notes") || undefined,
    password: text(formData, "password") || undefined,
  });
  if (!parsed.success) back(`/admin/clients/${clientId}`, { err: parsed.error.issues[0].message });
  const data = parsed.data;

  if (data.email && data.email.toLowerCase() !== existing.email?.toLowerCase()) {
    const clash = await prisma.user.findUnique({ where: { email: data.email.toLowerCase() } });
    if (clash && clash.clientId !== clientId) {
      back(`/admin/clients/${clientId}`, { err: "That email already has a login account." });
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.client.update({
      where: { id: clientId },
      data: {
        fullName: data.fullName,
        phone: data.phone,
        email: data.email?.toLowerCase() ?? null,
        address: data.address ?? null,
        joiningDate: parseDateInput(data.joiningDate) ?? existing.joiningDate,
        status: data.status,
        notes: data.notes ?? null,
      },
    });

    if (existing.user) {
      await tx.user.update({
        where: { id: existing.user.id },
        data: {
          email: data.email?.toLowerCase() ?? existing.user.email,
          active: data.status === "ACTIVE" ? existing.user.active : false,
          ...(data.password ? { passwordHash: hashPassword(data.password) } : {}),
        },
      });
    }
  });

  await logAudit({
    actorId: actor.id,
    action: "UPDATE",
    entity: "Client",
    entityId: clientId,
    clientId,
    before: { fullName: existing.fullName, phone: existing.phone, email: existing.email, status: existing.status, notes: existing.notes },
    after: { fullName: data.fullName, phone: data.phone, email: data.email ?? null, status: data.status, notes: data.notes ?? null, passwordChanged: Boolean(data.password) },
  });

  revalidatePath(`/admin/clients/${clientId}`);
  revalidatePath("/admin/clients");
  back(`/admin/clients/${clientId}`, { ok: "Client details saved." });
}

export async function toggleClientStatusAction(clientId: string) {
  const actor = await admin();
  const client = await prisma.client.findUnique({ where: { id: clientId }, include: { user: true } });
  if (!client) back("/admin/clients", { err: "Client not found." });

  const nextStatus = client.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";

  await prisma.$transaction(async (tx) => {
    await tx.client.update({ where: { id: clientId }, data: { status: nextStatus } });
    if (client.user) {
      await tx.user.update({ where: { id: client.user.id }, data: { active: nextStatus === "ACTIVE" } });
    }
  });

  await logAudit({
    actorId: actor.id,
    action: "UPDATE",
    entity: "Client",
    entityId: clientId,
    clientId,
    before: { status: client.status },
    after: { status: nextStatus },
  });

  revalidatePath("/admin/clients");
  revalidatePath(`/admin/clients/${clientId}`);
  back(`/admin/clients/${clientId}`, {
    ok: nextStatus === "ACTIVE" ? "Client reactivated." : "Client deactivated. Their login is blocked.",
  });
}

export async function createClientLoginAction(clientId: string, formData: FormData) {
  const actor = await admin();
  const client = await prisma.client.findUnique({ where: { id: clientId }, include: { user: true } });
  if (!client) back("/admin/clients", { err: "Client not found." });
  if (client.user) back(`/admin/clients/${clientId}`, { err: "This client already has a login." });

  const email = (text(formData, "email") || client.email || "").toLowerCase();
  const password = text(formData, "password");

  if (!z.string().email().safeParse(email).success) {
    back(`/admin/clients/${clientId}`, { err: "Enter a valid email for the login." });
  }
  if (password.length < 8) {
    back(`/admin/clients/${clientId}`, { err: "Password must be at least 8 characters." });
  }
  const clash = await prisma.user.findUnique({ where: { email } });
  if (clash) back(`/admin/clients/${clientId}`, { err: "That email already has a login account." });

  await prisma.user.create({
    data: {
      email,
      passwordHash: hashPassword(password),
      role: "CLIENT",
      active: client.status === "ACTIVE",
      clientId,
    },
  });
  if (!client.email) await prisma.client.update({ where: { id: clientId }, data: { email } });

  await logAudit({
    actorId: actor.id,
    action: "CREATE",
    entity: "User",
    entityId: clientId,
    clientId,
    after: { email, role: "CLIENT" },
  });

  revalidatePath(`/admin/clients/${clientId}`);
  back(`/admin/clients/${clientId}`, { ok: "Client login created." });
}

/* ------------------------------------------------------------------ */
/* loans                                                               */
/* ------------------------------------------------------------------ */

const loanSchema = z.object({
  clientId: z.string().min(1, "Choose a client."),
  principal: z.number().int().positive("Principal must be more than zero."),
  interestRatePct: z.number().min(0, "Interest rate cannot be negative.").max(100, "Enter a rate of 100% or less."),
  interestMethod: z.enum(["NONE", "FLAT", "SIMPLE_REDUCING"]),
  frequency: z.enum(["WEEKLY", "MONTHLY"]),
  durationCount: z.number().int().min(1, "Duration must be at least 1 period.").max(520),
  disbursementDate: z.string().min(1, "Choose a disbursement date."),
  principalMethod: z.enum(["EQUAL_INSTALMENTS", "BULLET"]),
  notes: z.string().max(2000).optional(),
});

function readLoanForm(formData: FormData) {
  return loanSchema.safeParse({
    clientId: text(formData, "clientId"),
    principal: toMinor(text(formData, "principal")),
    interestRatePct: Number(text(formData, "interestRatePct") || 0),
    interestMethod: text(formData, "interestMethod") || "NONE",
    frequency: text(formData, "frequency") || "WEEKLY",
    durationCount: Number(text(formData, "durationCount") || 0),
    disbursementDate: text(formData, "disbursementDate"),
    principalMethod: text(formData, "principalMethod") || "EQUAL_INSTALMENTS",
    notes: text(formData, "notes") || undefined,
  });
}

export async function createLoanAction(formData: FormData) {
  const actor = await admin();
  const parsed = readLoanForm(formData);
  if (!parsed.success) back("/admin/loans/new", { err: parsed.error.issues[0].message });
  const data = parsed.data;

  const client = await prisma.client.findUnique({ where: { id: data.clientId } });
  if (!client) back("/admin/loans/new", { err: "Client not found." });
  if (client.status !== "ACTIVE") back("/admin/loans/new", { err: "Reactivate the client before adding a loan." });

  const disbursement = parseDateInput(data.disbursementDate);
  if (!disbursement) back("/admin/loans/new", { err: "Enter a valid disbursement date." });

  const frequency = data.frequency as Frequency;
  const dueDate = addPeriods(disbursement, frequency, data.durationCount);
  const schedule = buildSchedule({
    principal: data.principal,
    ratePct: data.interestRatePct,
    interestMethod: data.interestMethod as InterestMethod,
    frequency,
    durationCount: data.durationCount,
    disbursementDate: disbursement,
    principalMethod: data.principalMethod as PrincipalMethod,
  });

  const codes = await prisma.loan.findMany({ select: { loanCode: true } });
  const loanCode = await nextCode("LN", codes.map((l) => l.loanCode), 2000);

  const loan = await prisma.loan.create({
    data: {
      loanCode,
      clientId: data.clientId,
      principal: data.principal,
      interestRatePct: data.interestRatePct,
      interestMethod: data.interestMethod,
      frequency: data.frequency,
      durationCount: data.durationCount,
      disbursementDate: disbursement,
      dueDate,
      principalMethod: data.principalMethod,
      status: "ACTIVE",
      notes: data.notes ?? null,
      schedules: {
        create: schedule.map((row) => ({
          periodNumber: row.periodNumber,
          dueDate: row.dueDate,
          principalDue: row.principalDue,
          interestDue: row.interestDue,
        })),
      },
    },
  });

  await logAudit({
    actorId: actor.id,
    action: "CREATE",
    entity: "Loan",
    entityId: loan.id,
    clientId: data.clientId,
    after: {
      loanCode,
      principal: data.principal,
      interestRatePct: data.interestRatePct,
      interestMethod: data.interestMethod,
      frequency: data.frequency,
      durationCount: data.durationCount,
    },
  });

  const clientUser = await prisma.user.findUnique({ where: { clientId: data.clientId } });
  if (clientUser) {
    await notifyUser({
      userId: clientUser.id,
      audience: "CLIENT",
      type: "UPCOMING",
      title: "New loan added",
      body: `Loan ${loanCode} for ${(data.principal / 100).toFixed(2)} was added to your account. First payment is due on ${schedule[0]?.dueDate.toDateString() ?? dueDate.toDateString()}.`,
    });
  }

  revalidatePath("/admin/loans");
  revalidatePath("/admin");
  back(`/admin/loans/${loan.id}`, { ok: `Loan ${loanCode} created.` });
}

export async function updateLoanTermsAction(loanId: string, formData: FormData) {
  const actor = await admin();
  const loan = await prisma.loan.findUnique({
    where: { id: loanId },
    include: { schedules: true, payments: { where: { status: "CONFIRMED" } } },
  });
  if (!loan) back("/admin/loans", { err: "Loan not found." });
  if (loan.payments.length > 0) {
    back(`/admin/loans/${loanId}`, { err: "Payments exist. Void them before changing loan terms." });
  }

  const parsed = readLoanForm(formData);
  if (!parsed.success) back(`/admin/loans/${loanId}`, { err: parsed.error.issues[0].message });
  const data = parsed.data;
  if (data.clientId !== loan.clientId) {
    back(`/admin/loans/${loanId}`, { err: "A loan cannot be moved to another client." });
  }

  const disbursement = parseDateInput(data.disbursementDate);
  if (!disbursement) back(`/admin/loans/${loanId}`, { err: "Enter a valid disbursement date." });

  const dueDate = addPeriods(disbursement, data.frequency as Frequency, data.durationCount);
  const schedule = buildSchedule({
    principal: data.principal,
    ratePct: data.interestRatePct,
    interestMethod: data.interestMethod as InterestMethod,
    frequency: data.frequency as Frequency,
    durationCount: data.durationCount,
    disbursementDate: disbursement,
    principalMethod: data.principalMethod as PrincipalMethod,
  });

  await prisma.$transaction(async (tx) => {
    await tx.paymentSchedule.deleteMany({ where: { loanId } });
    await tx.loan.update({
      where: { id: loanId },
      data: {
        principal: data.principal,
        interestRatePct: data.interestRatePct,
        interestMethod: data.interestMethod,
        frequency: data.frequency,
        durationCount: data.durationCount,
        disbursementDate: disbursement,
        dueDate,
        principalMethod: data.principalMethod,
        notes: data.notes ?? null,
        schedules: {
          create: schedule.map((row) => ({
            periodNumber: row.periodNumber,
            dueDate: row.dueDate,
            principalDue: row.principalDue,
            interestDue: row.interestDue,
          })),
        },
      },
    });
  });

  await logAudit({
    actorId: actor.id,
    action: "UPDATE",
    entity: "Loan",
    entityId: loanId,
    clientId: loan.clientId,
    before: {
      principal: loan.principal,
      interestRatePct: loan.interestRatePct,
      interestMethod: loan.interestMethod,
      frequency: loan.frequency,
      durationCount: loan.durationCount,
      disbursementDate: loan.disbursementDate,
    },
    after: {
      principal: data.principal,
      interestRatePct: data.interestRatePct,
      interestMethod: data.interestMethod,
      frequency: data.frequency,
      durationCount: data.durationCount,
      disbursementDate: disbursement,
    },
  });

  revalidatePath(`/admin/loans/${loanId}`);
  back(`/admin/loans/${loanId}`, { ok: "Loan terms updated and schedule rebuilt." });
}

export async function settleLoanAction(loanId: string) {
  const actor = await admin();
  const loan = await prisma.loan.findUnique({
    where: { id: loanId },
    include: { schedules: true, payments: { where: { status: "CONFIRMED" } } },
  });
  if (!loan) back("/admin/loans", { err: "Loan not found." });

  const totals = loanTotals(loan, loan.payments);
  if (totals.totalRemaining > 0) {
    back(`/admin/loans/${loanId}`, {
      err: `Cannot settle: ${(totals.totalRemaining / 100).toFixed(2)} is still outstanding. Record the final payment first.`,
    });
  }

  await prisma.loan.update({
    where: { id: loanId },
    data: { status: "COMPLETED", settledAt: new Date() },
  });

  await logAudit({
    actorId: actor.id,
    action: "UPDATE",
    entity: "Loan",
    entityId: loanId,
    clientId: loan.clientId,
    before: { status: loan.status },
    after: { status: "COMPLETED", settledAt: new Date().toISOString() },
  });

  const clientUser = await prisma.user.findUnique({ where: { clientId: loan.clientId } });
  if (clientUser) {
    await notifyUser({
      userId: clientUser.id,
      audience: "CLIENT",
      type: "PAYMENT_CONFIRMED",
      title: "Loan settled",
      body: `Loan ${loan.loanCode} is fully settled. Thank you.`,
    });
  }

  revalidatePath(`/admin/loans/${loanId}`);
  revalidatePath("/admin/loans");
  back(`/admin/loans/${loanId}`, { ok: "Loan marked as settled and completed." });
}

export async function archiveLoanAction(loanId: string) {
  const actor = await admin();
  const loan = await prisma.loan.findUnique({
    where: { id: loanId },
    include: { payments: { where: { status: "CONFIRMED" } } },
  });
  if (!loan) back("/admin/loans", { err: "Loan not found." });
  if (loan.payments.length > 0) {
    back(`/admin/loans/${loanId}`, { err: "Loans with payments cannot be deleted. Keep them for the audit trail." });
  }

  await prisma.loan.delete({ where: { id: loanId } });
  await logAudit({
    actorId: actor.id,
    action: "DELETE",
    entity: "Loan",
    entityId: loanId,
    clientId: loan.clientId,
    before: { loanCode: loan.loanCode, principal: loan.principal },
  });

  revalidatePath("/admin/loans");
  back("/admin/loans", { ok: `Loan ${loan.loanCode} deleted.` });
}

/* ------------------------------------------------------------------ */
/* payments                                                            */
/* ------------------------------------------------------------------ */

const paymentSchema = z.object({
  loanId: z.string().min(1, "Choose a loan."),
  paymentDate: z.string().min(1, "Choose a payment date."),
  amount: z.number().int().positive("Payment amount must be more than zero."),
  paymentType: z.enum(["PRINCIPAL", "INTEREST", "OTHER"]),
  method: z.enum(["CASH", "UPI", "BANK_TRANSFER"]),
  reference: z.string().max(80).optional(),
  notes: z.string().max(1000).optional(),
  status: z.enum(["CONFIRMED", "PENDING"]).default("CONFIRMED"),
});

function readPaymentForm(formData: FormData) {
  return paymentSchema.safeParse({
    loanId: text(formData, "loanId"),
    paymentDate: text(formData, "paymentDate"),
    amount: toMinor(text(formData, "amount")),
    paymentType: text(formData, "paymentType") || "PRINCIPAL",
    method: text(formData, "method") || "CASH",
    reference: text(formData, "reference") || undefined,
    notes: text(formData, "notes") || undefined,
    status: text(formData, "status") || "CONFIRMED",
  });
}

function splitPayment(amount: number, type: string) {
  return {
    principalAmount: type === "PRINCIPAL" ? amount : 0,
    interestAmount: type === "INTEREST" ? amount : 0,
    otherAmount: type === "OTHER" ? amount : 0,
  };
}

export async function recordPaymentAction(formData: FormData) {
  const actor = await admin();
  const parsed = readPaymentForm(formData);
  const redirectTo = text(formData, "redirectTo") || "/admin/payments";
  if (!parsed.success) back(redirectTo, { err: parsed.error.issues[0].message });
  const data = parsed.data;

  const loan = await prisma.loan.findUnique({ where: { id: data.loanId }, include: { client: true } });
  if (!loan) back(redirectTo, { err: "Loan not found." });

  const paymentDate = parseDateInput(data.paymentDate);
  if (!paymentDate) back(redirectTo, { err: "Enter a valid payment date." });

  const token = text(formData, "submissionToken") || randomUUID();
  const duplicate = await prisma.payment.findUnique({ where: { submissionToken: token } });
  if (duplicate) back(redirectTo, { err: "This payment was already saved." });

  if (data.status === "CONFIRMED") {
    const totals = loanTotals(
      loan,
      await prisma.payment.findMany({ where: { loanId: loan.id, status: "CONFIRMED" } }),
    );
    if (data.amount > totals.totalRemaining) {
      back(redirectTo, {
        err: `Amount is more than the remaining balance (${(totals.totalRemaining / 100).toFixed(2)}).`,
      });
    }
  }

  const payment = await prisma.$transaction(async (tx) => {
    const created = await tx.payment.create({
      data: {
        loanId: loan.id,
        clientId: loan.clientId,
        paymentDate,
        amount: data.amount,
        ...splitPayment(data.amount, data.paymentType),
        paymentType: data.paymentType,
        method: data.method,
        reference: data.reference ?? null,
        notes: data.notes ?? null,
        status: data.status,
        submissionToken: token,
        recordedById: actor.id,
      },
    });

    if (data.status === "CONFIRMED") {
      await tx.receipt.create({
        data: {
          receiptNo: await nextReceiptNo(tx),
          paymentId: created.id,
          clientId: loan.clientId,
          loanId: loan.id,
          amount: data.amount,
        },
      });
    }

    await recomputeLoan(tx, loan.id);
    return created;
  });

  await logAudit({
    actorId: actor.id,
    action: "CREATE",
    entity: "Payment",
    entityId: payment.id,
    clientId: loan.clientId,
    after: {
      loanCode: loan.loanCode,
      amount: data.amount,
      type: data.paymentType,
      method: data.method,
      paymentDate: paymentDate.toISOString(),
      status: data.status,
    },
  });

  const clientUser = await prisma.user.findUnique({ where: { clientId: loan.clientId } });
  if (clientUser && data.status === "CONFIRMED") {
    await notifyUser({
      userId: clientUser.id,
      audience: "CLIENT",
      type: "PAYMENT_CONFIRMED",
      title: "Payment received",
      body: `We received ${(data.amount / 100).toFixed(2)} for loan ${loan.loanCode}. Your receipt is available.`,
    });
    await notifyUser({
      userId: clientUser.id,
      audience: "CLIENT",
      type: "RECEIPT_READY",
      title: "Receipt available",
      body: `A receipt for your payment on ${paymentDate.toDateString()} is ready to download.`,
    });
  }

  await logAudit({
    actorId: actor.id,
    action: "CREATE",
    entity: "Receipt",
    entityId: payment.id,
    clientId: loan.clientId,
    after: { amount: data.amount, loanCode: loan.loanCode },
  });

  revalidatePath("/admin/payments");
  revalidatePath(`/admin/loans/${loan.id}`);
  revalidatePath(`/admin/clients/${loan.clientId}`);
  revalidatePath("/admin");
  back(redirectTo, {
    ok: data.status === "CONFIRMED" ? "Payment recorded and receipt created." : "Pending payment saved. It is not visible to the client as paid.",
  });
}

export async function updatePaymentAction(paymentId: string, formData: FormData) {
  const actor = await admin();
  const existing = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: { receipt: true, loan: true },
  });
  if (!existing) back("/admin/payments", { err: "Payment not found." });
  if (existing.status === "VOID") back("/admin/payments", { err: "Void payments cannot be edited." });

  const parsed = readPaymentForm(formData);
  if (!parsed.success) back("/admin/payments", { err: parsed.error.issues[0].message });
  const data = parsed.data;
  const paymentDate = parseDateInput(data.paymentDate);
  if (!paymentDate) back("/admin/payments", { err: "Enter a valid payment date." });
  if (data.loanId !== existing.loanId) back("/admin/payments", { err: "A payment cannot be moved to another loan." });

  await prisma.$transaction(async (tx) => {
    await tx.payment.update({
      where: { id: paymentId },
      data: {
        paymentDate,
        amount: data.amount,
        ...splitPayment(data.amount, data.paymentType),
        paymentType: data.paymentType,
        method: data.method,
        reference: data.reference ?? null,
        notes: data.notes ?? null,
        status: data.status,
      },
    });

    if (existing.receipt) {
      await tx.receipt.update({
        where: { id: existing.receipt.id },
        data: { amount: data.amount },
      });
    } else if (data.status === "CONFIRMED") {
      await tx.receipt.create({
        data: {
          receiptNo: await nextReceiptNo(tx),
          paymentId,
          clientId: existing.clientId,
          loanId: existing.loanId,
          amount: data.amount,
        },
      });
    }

    await recomputeLoan(tx, existing.loanId);
  });

  await logAudit({
    actorId: actor.id,
    action: "UPDATE",
    entity: "Payment",
    entityId: paymentId,
    clientId: existing.clientId,
    before: {
      amount: existing.amount,
      paymentDate: existing.paymentDate.toISOString(),
      paymentType: existing.paymentType,
      method: existing.method,
      reference: existing.reference,
      notes: existing.notes,
      status: existing.status,
    },
    after: {
      amount: data.amount,
      paymentDate: paymentDate.toISOString(),
      paymentType: data.paymentType,
      method: data.method,
      reference: data.reference ?? null,
      notes: data.notes ?? null,
      status: data.status,
    },
  });

  revalidatePath("/admin/payments");
  revalidatePath(`/admin/loans/${existing.loanId}`);
  back("/admin/payments", { ok: "Payment corrected. The change is in the audit log." });
}

export async function voidPaymentAction(paymentId: string) {
  const actor = await admin();
  const existing = await prisma.payment.findUnique({ where: { id: paymentId }, include: { receipt: true } });
  if (!existing) back("/admin/payments", { err: "Payment not found." });

  await prisma.$transaction(async (tx) => {
    await tx.payment.update({ where: { id: paymentId }, data: { status: "VOID" } });
    if (existing.receipt) await tx.receipt.delete({ where: { id: existing.receipt.id } });
    await recomputeLoan(tx, existing.loanId);
  });

  await logAudit({
    actorId: actor.id,
    action: "VOID",
    entity: "Payment",
    entityId: paymentId,
    clientId: existing.clientId,
    before: { amount: existing.amount, status: existing.status, paymentDate: existing.paymentDate },
    after: { status: "VOID" },
  });

  revalidatePath("/admin/payments");
  revalidatePath(`/admin/loans/${existing.loanId}`);
  back("/admin/payments", { ok: "Payment voided and removed from totals." });
}

/* ------------------------------------------------------------------ */
/* notifications                                                       */
/* ------------------------------------------------------------------ */

export async function markAdminNotificationsReadAction() {
  const actor = await admin();
  await prisma.notification.updateMany({ where: { userId: actor.id }, data: { read: true } });
  revalidatePath("/admin/notifications");
  redirect("/admin/notifications");
}

export async function generateRemindersAction() {
  const actor = await admin();
  const now = new Date();
  const soon = new Date(now.getTime() + 7 * 86_400_000);

  const [adminUser, schedules] = await Promise.all([
    prisma.user.findFirst({ where: { role: "ADMIN" } }),
    prisma.paymentSchedule.findMany({
      where: { status: { not: "PAID" }, dueDate: { lte: soon } },
      include: { loan: { include: { client: { include: { user: true } } } } },
      orderBy: { dueDate: "asc" },
      take: 100,
    }),
  ]);

  let created = 0;
  for (const row of schedules) {
    const overdue = row.dueDate < now;
    const due = row.principalDue + row.interestDue - row.paidAmount;
    if (due <= 0) continue;
    const clientUser = row.loan.client.user;
    const title = overdue ? "Payment overdue" : "Upcoming payment";
    const body = overdue
      ? `Instalment ${row.periodNumber} of loan ${row.loan.loanCode} was due on ${row.dueDate.toDateString()}. Amount due: ${(due / 100).toFixed(2)}.`
      : `Instalment ${row.periodNumber} of loan ${row.loan.loanCode} is due on ${row.dueDate.toDateString()}. Amount due: ${(due / 100).toFixed(2)}.`;

    if (clientUser) {
      const existing = await prisma.notification.findFirst({
        where: { userId: clientUser.id, title, body },
      });
      if (!existing) {
        await notifyUser({ userId: clientUser.id, audience: "CLIENT", type: overdue ? "OVERDUE" : "UPCOMING", title, body });
        created++;
      }
    }
    if (adminUser) {
      await notifyUser({
        userId: adminUser.id,
        audience: "ADMIN",
        type: overdue ? "OVERDUE" : "UPCOMING",
        title: overdue ? `Overdue: ${row.loan.client.fullName}` : `Due soon: ${row.loan.client.fullName}`,
        body: `${row.loan.loanCode} · ${row.loan.client.fullName} · ${(due / 100).toFixed(2)} ${overdue ? "overdue since" : "due on"} ${row.dueDate.toDateString()}.`,
      });
    }
  }

  await logAudit({ actorId: actor.id, action: "CREATE", entity: "System", after: { reminders: created } });
  revalidatePath("/admin/notifications");
  back("/admin/notifications", { ok: `${created} reminder notification(s) created.` });
}
