/**
 * End-to-end smoke test for My Loan Tracker.
 *
 * It builds the app and starts it on its own port against a throwaway SQLite
 * database (prisma/smoke.db) and its own build folder (.next-smoke), so it never
 * touches dev.db or a running dev server.
 *
 * It covers: admin sign-in, client creation, loan creation with schedule,
 * recording a payment with a receipt and duplicate protection, and client data
 * isolation (portal scoping, blocked admin pages, blocked receipt URLs).
 *
 * Run with: npm run test:smoke
 */

import { spawn, spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.SMOKE_PORT ?? 3100);
const BASE = `http://127.0.0.1:${PORT}`;
const DATABASE_URL = process.env.SMOKE_DATABASE_URL ?? "file:./smoke.db";
const AUTH_SECRET = process.env.SMOKE_AUTH_SECRET ?? "smoke-test-secret-0123456789abcdef0123456789";

const ADMIN = { email: "admin@myloantracker.local", password: "Admin@12345" };
const PRIYA = { email: "priya@example.com", password: "Client@12345" };
const NEW_CLIENT = {
  fullName: "Smoke Test Client",
  phone: "9000000099",
  email: "smoke.client@example.com",
  password: "Smoke@12345",
  address: "1 Test Lane",
};

const results = [];
let server = null;
let pageDumps = 0;

function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "  ok  " : " FAIL "} ${name}${ok || !detail ? "" : ` — ${detail}`}`);
}

function serverEnv(extra = {}) {
  return {
    ...process.env,
    DATABASE_URL,
    AUTH_SECRET,
    NEXT_DIST_DIR: ".next-smoke",
    ...extra,
  };
}

function run(command, args, env) {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    env: serverEnv(env),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed (exit ${result.status})\n${result.stdout}\n${result.stderr}`,
    );
  }
  return result;
}

/* ---------------- HTTP helpers ---------------- */

function cookieJar() {
  const cookies = new Map();
  return {
    header() {
      return [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    },
    absorb(response) {
      const lines = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
      for (const line of lines) {
        const pair = line.split(";")[0];
        const at = pair.indexOf("=");
        if (at < 0) continue;
        const name = pair.slice(0, at);
        const value = pair.slice(at + 1);
        if (!value) cookies.delete(name);
        else cookies.set(name, value);
      }
    },
    clear() {
      cookies.clear();
    },
  };
}

async function get(pathname, jar) {
  const response = await fetch(new URL(pathname, BASE), {
    redirect: "manual",
    headers: jar ? { cookie: jar.header(), accept: "text/html" } : { accept: "text/html" },
  });
  if (jar) jar.absorb(response);
  const text = response.status === 200 ? await response.text() : "";
  return { status: response.status, location: response.headers.get("location") ?? "", text };
}

async function login(credentials, jar) {
  const response = await fetch(new URL("/api/auth/login", BASE), {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email: credentials.email, password: credentials.password }),
  });
  jar.absorb(response);
  return {
    status: response.status,
    location: response.headers.get("location") ?? "",
    hasSession: jar.header().includes("mlt_session="),
  };
}

/** Build the body for the server action form on a page (works without JavaScript). */
async function actionForm(pagePath, jar, fields) {
  const page = await get(pagePath, jar);
  if (page.status !== 200) {
    throw new Error(`cannot open ${pagePath} (status ${page.status})`);
  }
  if (process.env.SMOKE_DEBUG) {
    const { writeFileSync } = await import("node:fs");
    pageDumps += 1;
    writeFileSync(`/tmp/smoke-page-${pageDumps}.html`, page.text);
    console.log(`[debug] page ${pagePath} length ${page.text.length} -> /tmp/smoke-page-${pageDumps}.html`);
  }

  const form = new FormData();

  // The action id is a hidden field name. It can appear in plain HTML or inside
  // the escaped page payload, so take it straight from the text.
  const actionId = page.text.match(/\$ACTION_ID_[A-Za-z0-9_-]+/)?.[0];
  if (!actionId) throw new Error(`no server action form found on ${pagePath}`);
  form.append(actionId, "");

  // Copy the other hidden fields the form renders (submission token, redirect target).
  // They can sit in plain HTML or in the escaped page payload, so check both.
  const seen = new Set();
  for (const source of [page.text, page.text.replace(/\\"/g, '"')]) {
    for (const tag of source.match(/<input[^>]*type="hidden"[^>]*>/g) ?? []) {
      const name = /(?:^|\s)name="([^"]*)"/.exec(tag)?.[1];
      if (!name || name.startsWith("$ACTION_ID_") || seen.has(name)) continue;
      seen.add(name);
      const value = (/(?:^|\s)value="([^"]*)"/.exec(tag)?.[1] ?? "")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#x27;/g, "'");
      form.append(name, value);
    }
  }
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
  return form;
}

async function postAction(pagePath, form, jar) {
  const response = await fetch(new URL(pagePath, BASE), {
    method: "POST",
    body: form,
    redirect: "manual",
    headers: { cookie: jar.header() },
  });
  jar.absorb(response);
  if (process.env.SMOKE_DEBUG && response.status >= 400) {
    console.log(`[debug] POST ${pagePath} -> ${response.status}`);
    console.log(`[debug] fields: ${JSON.stringify([...form.keys()])}`);
    console.log(`[debug] body: ${(await response.text()).slice(0, 400)}`);
  }
  return { status: response.status, location: response.headers.get("location") ?? "" };
}

/* ---------------- server lifecycle ---------------- */

function startServer() {
  const child = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)],
    // detached keeps the Next.js server in its own process group, so the whole
    // tree (next dev + next-server) can be stopped at the end.
    { cwd: ROOT, env: serverEnv(), stdio: ["ignore", "pipe", "pipe"], detached: true },
  );
  const log = [];
  child.stdout.on("data", (chunk) => log.push(chunk.toString()));
  child.stderr.on("data", (chunk) => log.push(chunk.toString()));
  child.on("exit", (code) => log.push(`[server exited with code ${code}]`));
  return { child, log };
}

function stopServer(child) {
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    child.kill("SIGKILL");
  }
}

async function waitForServer() {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    if (server.child.exitCode !== null) {
      throw new Error(`server stopped early:\n${server.log.join("")}`);
    }
    try {
      const response = await fetch(new URL("/login", BASE), { redirect: "manual" });
      if (response.status === 200) return;
    } catch {
      // server not listening yet
    }
    await sleep(500);
  }
  throw new Error(`server did not start within 120s:\n${server.log.join("")}`);
}

/* ---------------- main ---------------- */

async function main() {
  console.log("== My Loan Tracker smoke test ==");
  console.log(`Database: ${DATABASE_URL}`);
  console.log(`Server:   ${BASE}\n`);

  // A stale dev cache from an earlier run makes Next.js reject its own action IDs.
  rmSync(path.join(ROOT, ".next-smoke"), { recursive: true, force: true });

  console.log("Preparing a fresh test database…");
  run("npx", ["prisma", "db", "push", "--force-reset", "--skip-generate"]);
  run("npx", ["tsx", "prisma/seed.ts"]);

  console.log("Building the app…");
  run(process.execPath, ["node_modules/next/dist/bin/next", "build"]);

  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient({ datasources: { db: { url: DATABASE_URL } } });

  // Never test against a server we did not start.
  const portInUse = await fetch(new URL("/login", BASE), { redirect: "manual" })
    .then(() => true)
    .catch(() => false);
  if (portInUse) {
    throw new Error(`port ${PORT} is already in use. Stop that server or set SMOKE_PORT.`);
  }

  server = startServer();
  try {
    await waitForServer();
    console.log("Server is up.\n");

    /* -- 1. unauthenticated access is blocked -- */
    const anon = cookieJar();
    const anonAdmin = await get("/admin", anon);
    check(
      "guest is sent to the login page",
      [303, 307, 308].includes(anonAdmin.status) && anonAdmin.location.includes("/login"),
      `status ${anonAdmin.status}, location ${anonAdmin.location}`,
    );

    /* -- 2. admin sign-in -- */
    const admin = cookieJar();
    const adminLogin = await login(ADMIN, admin);
    check(
      "admin login redirects to /admin",
      adminLogin.status === 303 && adminLogin.location === "/admin" && adminLogin.hasSession,
      `status ${adminLogin.status}, location ${adminLogin.location}`,
    );

    const dashboard = await get("/admin", admin);
    check(
      "admin dashboard loads with the admin session",
      dashboard.status === 200 &&
        dashboard.text.includes("Overview") &&
        dashboard.text.includes("admin@myloantracker.local"),
      `status ${dashboard.status}`,
    );

    /* -- 3. client creation -- */
    const clientForm = await actionForm("/admin/clients/new", admin, {
      fullName: NEW_CLIENT.fullName,
      phone: NEW_CLIENT.phone,
      email: NEW_CLIENT.email,
      password: NEW_CLIENT.password,
      address: NEW_CLIENT.address,
      status: "ACTIVE",
    });
    const clientResult = await postAction("/admin/clients/new", clientForm, admin);
    const clientPath = (clientResult.location.match(/^\/admin\/clients\/([^?]+)/) ?? [])[1] ?? "";
    check(
      "creating a client redirects to the new client page",
      clientResult.status === 303 && clientPath !== "",
      `status ${clientResult.status}, location ${clientResult.location}`,
    );

    const clientPage = await get(`/admin/clients/${clientPath}`, admin);
    check(
      "new client page shows the client name and client ID",
      clientPage.status === 200 &&
        clientPage.text.includes(NEW_CLIENT.fullName) &&
        clientPage.text.includes("CL-1005"),
      `status ${clientPage.status}`,
    );

    const savedClient = await prisma.client.findUnique({
      where: { email: NEW_CLIENT.email },
      include: { user: true },
    });
    check("client and login are stored for the new client", Boolean(savedClient?.user));

    const storedHash = savedClient?.user?.passwordHash ?? "";
    check(
      "client password is stored as a scrypt hash, not plain text",
      storedHash.startsWith("scrypt$") && !storedHash.includes(NEW_CLIENT.password) && storedHash.length > 40,
      storedHash.slice(0, 20),
    );

    /* -- 4. loan creation -- */
    const disbursementDate = new Date().toISOString().slice(0, 10);
    const loanForm = await actionForm("/admin/loans/new", admin, {
      clientId: savedClient.id,
      principal: "10000",
      interestRatePct: "12",
      interestMethod: "FLAT",
      frequency: "WEEKLY",
      durationCount: "10",
      disbursementDate,
      principalMethod: "EQUAL_INSTALMENTS",
      notes: "Smoke test loan",
    });
    const loanResult = await postAction("/admin/loans/new", loanForm, admin);
    const loanId = (loanResult.location.match(/^\/admin\/loans\/([^?]+)/) ?? [])[1] ?? "";
    check(
      "creating a loan redirects to the new loan page",
      loanResult.status === 303 && loanId !== "",
      `status ${loanResult.status}, location ${loanResult.location}`,
    );

    const loanPage = await get(`/admin/loans/${loanId}`, admin);
    check(
      "loan page shows the loan ID and the schedule",
      loanPage.status === 200 && loanPage.text.includes("LN-2005"),
      `status ${loanPage.status}`,
    );

    const loan = await prisma.loan.findUnique({
      where: { id: loanId },
      include: { schedules: { orderBy: { periodNumber: "asc" } } },
    });
    const principalSum = loan.schedules.reduce((sum, row) => sum + row.principalDue, 0);
    const interestSum = loan.schedules.reduce((sum, row) => sum + row.interestDue, 0);
    check(
      "loan has 10 weekly instalments that add up to the principal",
      loan.schedules.length === 10 && principalSum === 1_000_000,
      `rows ${loan.schedules.length}, principal ${principalSum}`,
    );
    check(
      "flat interest is calculated from the agreed rate, not assumed",
      interestSum === 23_077,
      `interest ${interestSum}`,
    );

    /* -- 5. payment recording, receipt and duplicate protection -- */
    const instalment = loan.schedules[0].principalDue + loan.schedules[0].interestDue;
    const paymentForm = await actionForm(`/admin/payments/new?loanId=${loanId}`, admin, {
      loanId,
      amount: (instalment / 100).toFixed(2),
      paymentDate: disbursementDate,
      paymentType: "PRINCIPAL",
      method: "CASH",
      reference: "SMOKE-TEST-1",
      notes: "Smoke test payment",
      status: "CONFIRMED",
      redirectTo: `/admin/loans/${loanId}`,
    });
    if (process.env.SMOKE_DEBUG) {
      console.log(`[debug] payment form fields: ${JSON.stringify([...paymentForm.keys()])}`);
    }
    const paymentResult = await postAction(`/admin/payments/new?loanId=${loanId}`, paymentForm, admin);
    check(
      "recording a payment redirects back with a confirmation",
      paymentResult.status === 303 &&
        paymentResult.location.startsWith(`/admin/loans/${loanId}`) &&
        paymentResult.location.includes("ok="),
      `status ${paymentResult.status}, location ${paymentResult.location}`,
    );

    const payments = await prisma.payment.findMany({
      where: { loanId },
      include: { receipt: true },
    });
    const payment = payments[0];
    check(
      "payment is stored with principal only, no double counting",
      payments.length === 1 &&
        payment.amount === instalment &&
        payment.principalAmount === instalment &&
        payment.interestAmount === 0 &&
        payment.status === "CONFIRMED",
      `count ${payments.length}`,
    );
    check(
      "confirmed payment creates one receipt",
      Boolean(payment.receipt) && payment.receipt.amount === instalment && /^RCPT-\d{5}$/.test(payment.receipt.receiptNo),
      payment.receipt?.receiptNo ?? "no receipt",
    );

    const firstRow = await prisma.paymentSchedule.findFirst({
      where: { loanId, periodNumber: 1 },
    });
    check(
      "schedule marks the paid instalment as paid",
      firstRow.paidAmount === instalment && firstRow.status === "PAID",
      `paid ${firstRow.paidAmount}, status ${firstRow.status}`,
    );

    // Post the same form again: the submission token must stop a double entry.
    const replay = await postAction(`/admin/payments/new?loanId=${loanId}`, paymentForm, admin);
    const paymentsAfterReplay = await prisma.payment.count({ where: { loanId } });
    check(
      "the same payment form twice does not create a second payment",
      paymentsAfterReplay === 1 && /already(\+|%20)saved/.test(replay.location),
      `count ${paymentsAfterReplay}, location ${replay.location}`,
    );

    /* -- 6. client data isolation -- */
    const clientJar = cookieJar();
    const clientLogin = await login({ email: NEW_CLIENT.email, password: NEW_CLIENT.password }, clientJar);
    check(
      "client login redirects to /portal",
      clientLogin.status === 303 && clientLogin.location === "/portal",
      `status ${clientLogin.status}, location ${clientLogin.location}`,
    );

    const portal = await get("/portal", clientJar);
    check(
      "client portal shows only the client's own loan",
      portal.status === 200 && portal.text.includes("LN-2005") && !portal.text.includes("LN-2001"),
      `status ${portal.status}`,
    );
    check(
      "client portal does not show another client's name",
      !portal.text.includes("Priya Sharma") && !portal.text.includes("Rahul Verma"),
      "another client's name was visible",
    );

    const clientAdminPage = await get("/admin", clientJar);
    check(
      "client is redirected away from admin pages",
      [303, 307, 308].includes(clientAdminPage.status) &&
        clientAdminPage.location.includes("/portal"),
      `status ${clientAdminPage.status}, location ${clientAdminPage.location}`,
    );

    const clientExport = await fetch(new URL("/api/admin/export?dataset=payments&format=xlsx", BASE), {
      headers: { cookie: clientJar.header() },
      redirect: "manual",
    });
    check("client gets 403 from the admin export API", clientExport.status === 403, `status ${clientExport.status}`);

    const clientBackup = await fetch(new URL("/api/admin/backup", BASE), {
      headers: { cookie: clientJar.header() },
      redirect: "manual",
    });
    check("client gets 403 from the admin backup API", clientBackup.status === 403, `status ${clientBackup.status}`);

    const foreignReceipt = await prisma.receipt.findFirst({
      where: { client: { email: PRIYA.email }, payment: { status: "CONFIRMED" } },
    });
    const foreignReceiptPage = await get(`/portal/receipts/${foreignReceipt.id}`, clientJar);
    check(
      "client gets 404 for another client's receipt URL",
      foreignReceiptPage.status === 404,
      `status ${foreignReceiptPage.status}`,
    );

    // A client must not be able to run an admin server action, even with a valid session.
    const clientCountBefore = await prisma.client.count();
    const forgedForm = await actionForm("/admin/clients/new", admin, {
      fullName: "Forged Client",
      phone: "9000000000",
      status: "ACTIVE",
    });
    const forged = await postAction("/admin/clients/new", forgedForm, clientJar);
    const clientCountAfter = await prisma.client.count();
    check(
      "client session cannot run the admin create-client action",
      clientCountAfter === clientCountBefore && forged.location.includes("/portal"),
      `status ${forged.status}, location ${forged.location}, clients ${clientCountBefore}->${clientCountAfter}`,
    );

    /* -- 7. the other client sees only their own data -- */
    const priyaJar = cookieJar();
    const priyaLogin = await login(PRIYA, priyaJar);
    const priyaPortal = await get("/portal", priyaJar);
    check(
      "other client sees their own loan and not the new one",
      priyaLogin.status === 303 &&
        priyaPortal.status === 200 &&
        priyaPortal.text.includes("LN-2001") &&
        !priyaPortal.text.includes("LN-2005") &&
        !priyaPortal.text.includes(NEW_CLIENT.fullName),
      `status ${priyaPortal.status}`,
    );

    /* -- 8. the app refuses to start without AUTH_SECRET -- */
    const missingSecret = spawnSync(
      process.execPath,
      [
        "node_modules/tsx/dist/cli.mjs",
        "-e",
        "import { authSecret } from './src/lib/env.ts'; authSecret(); console.log('NO ERROR');",
      ],
      { cwd: ROOT, env: { ...process.env, AUTH_SECRET: "" }, encoding: "utf8" },
    );
    const missingSecretOutput = `${missingSecret.stdout}${missingSecret.stderr}`;
    check(
      "missing AUTH_SECRET stops startup instead of using a default",
      missingSecret.status !== 0 && missingSecretOutput.includes("AUTH_SECRET is not set"),
      missingSecretOutput.trim().slice(0, 160),
    );

    const shortSecret = spawnSync(
      process.execPath,
      [
        "node_modules/tsx/dist/cli.mjs",
        "-e",
        "import { authSecret } from './src/lib/env.ts'; authSecret(); console.log('NO ERROR');",
      ],
      { cwd: ROOT, env: { ...process.env, AUTH_SECRET: "too-short" }, encoding: "utf8" },
    );
    check(
      "short AUTH_SECRET is rejected",
      shortSecret.status !== 0 && `${shortSecret.stdout}${shortSecret.stderr}`.includes("too short"),
      `${shortSecret.stdout}${shortSecret.stderr}`.trim().slice(0, 160),
    );

    await prisma.$disconnect();
  } finally {
    if (server?.child.exitCode === null) {
      stopServer(server.child);
      await sleep(500);
    }
  }

  const failed = results.filter((result) => !result.ok);
  console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
  if (failed.length > 0) {
    console.log("\nServer log (last 40 lines):");
    console.log(server.log.join("").split("\n").slice(-40).join("\n"));
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("\nSmoke test crashed:", error);
  if (server) {
    console.error("\nServer log (last 40 lines):");
    console.error(server.log.join("").split("\n").slice(-40).join("\n"));
    if (server.child.exitCode === null) stopServer(server.child);
  }
  process.exitCode = 1;
});
