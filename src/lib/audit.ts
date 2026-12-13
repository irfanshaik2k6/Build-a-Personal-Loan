import { prisma } from "./db";

type AuditInput = {
  actorId?: string | null;
  action: "CREATE" | "UPDATE" | "DELETE" | "VOID" | "LOGIN" | "LOGOUT" | "EXPORT" | "RESTORE";
  entity: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  clientId?: string | null;
};

function serialise(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  try {
    return JSON.stringify(value).slice(0, 4000);
  } catch {
    return null;
  }
}

/** Append an audit entry. Never throws into the caller's flow. */
export async function logAudit(input: AuditInput) {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId ?? null,
        before: serialise(input.before),
        after: serialise(input.after),
        clientId: input.clientId ?? null,
      },
    });
  } catch (error) {
    console.error("audit log failed", error);
  }
}

export async function notifyUser(input: {
  userId: string;
  audience: "ADMIN" | "CLIENT";
  type: string;
  title: string;
  body: string;
}) {
  try {
    await prisma.notification.create({ data: input });
  } catch (error) {
    console.error("notification failed", error);
  }
}
