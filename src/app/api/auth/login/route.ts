import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  clearLoginFailures,
  createSession,
  loginAllowed,
  recordLoginFailure,
  verifyPassword,
} from "@/lib/auth";
import { logAudit } from "@/lib/audit";

/** Relative redirect: keeps the browser on the host it used (works behind a proxy). */
function seeOther(path: string) {
  return new NextResponse(null, { status: 303, headers: { Location: path } });
}

export async function POST(request: Request) {
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");

  const fail = (message: string) => seeOther(`/login?err=${encodeURIComponent(message)}`);

  if (!email || !password) return fail("Enter your email and password.");

  const ip = request.headers.get("x-forwarded-for") ?? "local";
  const throttleKey = `${ip}:${email}`;
  if (!loginAllowed(throttleKey)) {
    return fail("Too many attempts. Try again in 15 minutes.");
  }

  const user = await prisma.user.findUnique({
    where: { email },
    include: { client: true },
  });

  // Same message for unknown email and wrong password.
  if (!user || !verifyPassword(password, user.passwordHash) || !user.active) {
    recordLoginFailure(throttleKey);
    return fail("Email or password is not correct.");
  }

  if (user.role === "CLIENT" && (!user.clientId || user.client?.status !== "ACTIVE")) {
    recordLoginFailure(throttleKey);
    return fail("This account is not active. Please contact the administrator.");
  }

  clearLoginFailures(throttleKey);

  await createSession(user.id, user.role);
  const response = seeOther(user.role === "ADMIN" ? "/admin" : "/portal");
  await logAudit({
    actorId: user.id,
    action: "LOGIN",
    entity: "User",
    entityId: user.id,
    clientId: user.clientId,
  });
  return response;
}
