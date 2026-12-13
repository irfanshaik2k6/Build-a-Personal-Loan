import { requireClient } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ClientNav } from "@/components/nav";

export const dynamic = "force-dynamic";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const session = await requireClient();
  const unread = await prisma.notification.count({
    where: { userId: session.id, read: false },
  });

  return (
    <div className="min-h-screen bg-navy-50">
      <header className="bg-navy-950 text-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/10 text-[11px]">ML</span>
            <div>
              <p className="text-sm font-semibold leading-tight">My Loan Tracker</p>
              <p className="text-[11px] text-navy-300">
                {session.clientName} · {session.clientCode}
              </p>
            </div>
          </div>
          <form action="/api/auth/logout" method="post">
            <button type="submit" className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-medium hover:bg-white/10">
              Sign out
            </button>
          </form>
        </div>
      </header>
      <ClientNav unread={unread} />
      <main className="mx-auto w-full max-w-3xl px-4 py-5 pb-16 sm:py-6">{children}</main>
    </div>
  );
}
