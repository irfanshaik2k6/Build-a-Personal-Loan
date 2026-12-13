import { PrismaClient } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";
import { allocatePayments, buildSchedule, loanTotals } from "../src/lib/finance";
import type { Frequency, InterestMethod, PrincipalMethod } from "../src/lib/types";

const prisma = new PrismaClient();

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

const DAY = 86_400_000;
const now = new Date();
const daysAgo = (n: number) => new Date(now.getTime() - n * DAY);
const daysAhead = (n: number) => new Date(now.getTime() + n * DAY);

async function reset() {
  await prisma.auditLog.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.receipt.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.paymentSchedule.deleteMany();
  await prisma.loan.deleteMany();
  await prisma.user.deleteMany();
  await prisma.client.deleteMany();
}

type SeedClient = {
  code: string;
  name: string;
  phone: string;
  email: string | null;
  address: string;
  status: "ACTIVE" | "INACTIVE";
  joinedDaysAgo: number;
  login: boolean;
  notes: string;
};

async function main() {
  await reset();

  const admin = await prisma.user.create({
    data: {
      email: "admin@myloantracker.local",
      passwordHash: hashPassword("Admin@12345"),
      role: "ADMIN",
      active: true,
    },
  });

  const clients: SeedClient[] = [
    {
      code: "CL-1001",
      name: "Priya Sharma",
      phone: "9876500001",
      email: "priya@example.com",
      address: "12 Rose Lane, Pune",
      status: "ACTIVE",
      joinedDaysAgo: 90,
      login: true,
      notes: "Pays by UPI on Fridays. Sample record only.",
    },
    {
      code: "CL-1002",
      name: "Rahul Verma",
      phone: "9876500002",
      email: "rahul@example.com",
      address: "44 Lake Road, Nagpur",
      status: "ACTIVE",
      joinedDaysAgo: 150,
      login: true,
      notes: "Monthly salary cycle. Sample record only.",
    },
    {
      code: "CL-1003",
      name: "Aisha Khan",
      phone: "9876500003",
      email: "aisha@example.com",
      address: "7 Market Street, Nashik",
      status: "ACTIVE",
      joinedDaysAgo: 180,
      login: true,
      notes: "Loan fully repaid. Sample record only.",
    },
    {
      code: "CL-1004",
      name: "Vikram Rao",
      phone: "9876500004",
      email: null,
      address: "9 Hill View, Satara",
      status: "INACTIVE",
      joinedDaysAgo: 120,
      login: false,
      notes: "Account paused at client request. Sample record only.",
    },
  ];

  const createdClients: Record<string, string> = {};
  for (const client of clients) {
    const record = await prisma.client.create({
      data: {
        clientCode: client.code,
        fullName: client.name,
        phone: client.phone,
        email: client.email,
        address: client.address,
        status: client.status,
        joiningDate: daysAgo(client.joinedDaysAgo),
        notes: client.notes,
      },
    });
    createdClients[client.code] = record.id;

    if (client.login && client.email) {
      await prisma.user.create({
        data: {
          email: client.email,
          passwordHash: hashPassword("Client@12345"),
          role: "CLIENT",
          active: client.status === "ACTIVE",
          clientId: record.id,
        },
      });
    }

    await prisma.auditLog.create({
      data: {
        actorId: admin.id,
        action: "CREATE",
        entity: "Client",
        entityId: record.id,
        clientId: record.id,
        after: JSON.stringify({ clientCode: client.code, fullName: client.name }),
      },
    });
  }

  type SeedLoan = {
    code: string;
    clientCode: string;
    principal: number;
    rate: number;
    method: InterestMethod;
    frequency: Frequency;
    durations: number;
    disbursedDaysAgo: number;
    paidPeriods: number;
    partialLast?: boolean;
    methodPay: "CASH" | "UPI" | "BANK_TRANSFER";
    notes: string;
  };

  const loans: SeedLoan[] = [
    {
      code: "LN-2001",
      clientCode: "CL-1001",
      principal: 5_000_000, // ₹50,000
      rate: 12,
      method: "FLAT",
      frequency: "WEEKLY",
      durations: 12,
      disbursedDaysAgo: 49,
      paidPeriods: 6,
      methodPay: "UPI",
      notes: "Weekly instalments agreed with client.",
    },
    {
      code: "LN-2002",
      clientCode: "CL-1002",
      principal: 12_000_000, // ₹1,20,000
      rate: 15,
      method: "SIMPLE_REDUCING",
      frequency: "MONTHLY",
      durations: 12,
      disbursedDaysAgo: 130,
      paidPeriods: 4,
      methodPay: "BANK_TRANSFER",
      notes: "Monthly instalments, salary date 5th.",
    },
    {
      code: "LN-2003",
      clientCode: "CL-1003",
      principal: 3_000_000, // ₹30,000
      rate: 10,
      method: "FLAT",
      frequency: "WEEKLY",
      durations: 10,
      disbursedDaysAgo: 80,
      paidPeriods: 10,
      methodPay: "CASH",
      notes: "Short loan, repaid early.",
    },
    {
      code: "LN-2004",
      clientCode: "CL-1004",
      principal: 4_000_000, // ₹40,000
      rate: 14,
      method: "FLAT",
      frequency: "WEEKLY",
      durations: 8,
      disbursedDaysAgo: 63,
      paidPeriods: 2,
      partialLast: true,
      methodPay: "CASH",
      notes: "Client asked for a short pause. Two instalments overdue.",
    },
  ];

  let receiptCounter = 1;

  for (const seed of loans) {
    const clientId = createdClients[seed.clientCode];
    const disbursementDate = daysAgo(seed.disbursedDaysAgo);
    const schedule = buildSchedule({
      principal: seed.principal,
      ratePct: seed.rate,
      interestMethod: seed.method,
      frequency: seed.frequency,
      durationCount: seed.durations,
      disbursementDate,
      principalMethod: "EQUAL_INSTALMENTS" as PrincipalMethod,
    });

    const loan = await prisma.loan.create({
      data: {
        loanCode: seed.code,
        clientId,
        principal: seed.principal,
        interestRatePct: seed.rate,
        interestMethod: seed.method,
        frequency: seed.frequency,
        durationCount: seed.durations,
        disbursementDate,
        dueDate: schedule[schedule.length - 1].dueDate,
        principalMethod: "EQUAL_INSTALMENTS",
        status: "ACTIVE",
        notes: seed.notes,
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

    await prisma.auditLog.create({
      data: {
        actorId: admin.id,
        action: "CREATE",
        entity: "Loan",
        entityId: loan.id,
        clientId,
        after: JSON.stringify({
          loanCode: seed.code,
          principal: seed.principal,
          rate: seed.rate,
          method: seed.method,
          frequency: seed.frequency,
          durationCount: seed.durations,
        }),
      },
    });

    // Record payments for the agreed paid periods.
    for (let i = 0; i < Math.min(seed.paidPeriods, schedule.length); i++) {
      const row = schedule[i];
      const isPartial = seed.partialLast && i === seed.paidPeriods - 1;
      const amount = isPartial
        ? Math.round((row.principalDue + row.interestDue) / 2)
        : row.principalDue + row.interestDue;
      const principalAmount = isPartial ? Math.round(row.principalDue / 2) : row.principalDue;
      const interestAmount = isPartial ? Math.round(row.interestDue / 2) : row.interestDue;
      const paymentDate = new Date(row.dueDate.getTime() + (i % 2 === 0 ? 0 : DAY));

      const payment = await prisma.payment.create({
        data: {
          loanId: loan.id,
          clientId,
          paymentDate,
          amount,
          principalAmount,
          interestAmount,
          otherAmount: 0,
          paymentType: "PRINCIPAL",
          method: seed.methodPay,
          reference: `${seed.methodPay === "UPI" ? "UPI" : seed.methodPay === "CASH" ? "CASH" : "NEFT"}-${seed.code}-${i + 1}`,
          notes: "Instalment received",
          status: "CONFIRMED",
          recordedById: admin.id,
          createdAt: paymentDate,
        },
      });

      await prisma.receipt.create({
        data: {
          receiptNo: `RCPT-${String(receiptCounter++).padStart(5, "0")}`,
          paymentId: payment.id,
          clientId,
          loanId: loan.id,
          amount,
          issuedAt: paymentDate,
        },
      });

      await prisma.auditLog.create({
        data: {
          actorId: admin.id,
          action: "CREATE",
          entity: "Payment",
          entityId: payment.id,
          clientId,
          after: JSON.stringify({ loanCode: seed.code, amount, paymentDate }),
          createdAt: paymentDate,
        },
      });
    }

    // Recalculate schedule from the payments we just created.
    const saved = await prisma.loan.findUniqueOrThrow({
      where: { id: loan.id },
      include: {
        schedules: { orderBy: { periodNumber: "asc" } },
        payments: { where: { status: "CONFIRMED" } },
      },
    });
    const rows = allocatePayments(saved.schedules, saved.payments);
    for (const row of rows) {
      await prisma.paymentSchedule.update({
        where: { id: row.id },
        data: { paidAmount: row.paidAmount, status: row.status },
      });
    }
    const totals = loanTotals(saved, saved.payments);
    const overdue = rows.some((row) => row.status === "OVERDUE");
    const settled = totals.totalRemaining <= 0;
    await prisma.loan.update({
      where: { id: loan.id },
      data: {
        status: settled ? "COMPLETED" : overdue ? "OVERDUE" : "ACTIVE",
        settledAt: settled ? daysAgo(2) : null,
      },
    });
  }

  // Client-visible notifications.
  const priya = await prisma.user.findUnique({ where: { email: "priya@example.com" } });
  const rahul = await prisma.user.findUnique({ where: { email: "rahul@example.com" } });

  if (priya) {
    await prisma.notification.createMany({
      data: [
        {
          userId: priya.id,
          audience: "CLIENT",
          type: "PAYMENT_CONFIRMED",
          title: "Payment received",
          body: "We received your weekly instalment for loan LN-2001. Your receipt is available.",
          createdAt: daysAgo(2),
        },
        {
          userId: priya.id,
          audience: "CLIENT",
          type: "UPCOMING",
          title: "Upcoming payment",
          body: "Your next weekly instalment for loan LN-2001 is due soon.",
          createdAt: daysAgo(1),
        },
      ],
    });
  }

  if (rahul) {
    await prisma.notification.create({
      data: {
        userId: rahul.id,
        audience: "CLIENT",
        type: "RECEIPT_READY",
        title: "Receipt available",
        body: "A receipt for your last monthly payment is ready to download.",
        createdAt: daysAgo(3),
      },
    });
  }

  await prisma.notification.createMany({
    data: [
      {
        userId: admin.id,
        audience: "ADMIN",
        type: "OVERDUE",
        title: "Overdue: Vikram Rao",
        body: "LN-2004 has overdue instalments. Follow up with the client.",
        createdAt: daysAgo(1),
      },
      {
        userId: admin.id,
        audience: "ADMIN",
        type: "SUMMARY",
        title: "Weekly collection summary",
        body: "Open the dashboard to see this week's collections and upcoming payments.",
        createdAt: now,
      },
    ],
  });

  const counts = {
    clients: await prisma.client.count(),
    loans: await prisma.loan.count(),
    payments: await prisma.payment.count(),
    receipts: await prisma.receipt.count(),
  };
  console.log("Seed complete:", counts);
  console.log("Admin login: admin@myloantracker.local / Admin@12345");
  console.log("Client login: priya@example.com / Client@12345");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
