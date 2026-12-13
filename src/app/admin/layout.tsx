import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AdminSidebar } from "@/components/nav";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireAdmin();
  const unread = await prisma.notification.count({
    where: { userId: session.id, read: false },
  });

  return (
    <div className="min-h-screen bg-navy-50 lg:flex">
      <AdminSidebar unread={unread} />
      <div className="min-w-0 flex-1">
        <header className="flex items-center justify-between gap-4 border-b border-navy-100 bg-white px-4 py-3 sm:px-6 no-print">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-navy-900">Admin dashboard</p>
            <p className="truncate text-xs text-navy-500">{session.email}</p>
          </div>
          <form action="/api/auth/logout" method="post">
            <button type="submit" className="btn-secondary text-xs">
              Sign out
            </button>
          </form>
        </header>
        <main className="mx-auto w-full max-w-7xl p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
