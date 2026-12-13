"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireClient } from "@/lib/auth";

export async function markClientNotificationsReadAction() {
  const session = await requireClient();
  await prisma.notification.updateMany({
    where: { userId: session.id },
    data: { read: true },
  });
  revalidatePath("/portal");
  redirect("/portal#notifications");
}
