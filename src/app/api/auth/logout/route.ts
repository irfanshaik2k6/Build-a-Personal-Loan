import { NextResponse } from "next/server";
import { destroySession, getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";

async function logout() {
  const session = await getSession();
  if (session) {
    await logAudit({
      actorId: session.id,
      action: "LOGOUT",
      entity: "User",
      entityId: session.id,
      clientId: session.clientId,
    });
  }
  await destroySession();
  return new NextResponse(null, { status: 303, headers: { Location: "/login" } });
}

export async function POST() {
  return logout();
}

export async function GET() {
  return logout();
}
