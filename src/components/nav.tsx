"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Item = { href: string; label: string; icon: string };

const ADMIN_ITEMS: Item[] = [
  { href: "/admin", label: "Dashboard", icon: "▦" },
  { href: "/admin/clients", label: "Clients", icon: "◍" },
  { href: "/admin/loans", label: "Loans", icon: "▤" },
  { href: "/admin/payments", label: "Payments", icon: "₹" },
  { href: "/admin/reports", label: "Reports", icon: "⌁" },
  { href: "/admin/notifications", label: "Alerts", icon: "◔" },
  { href: "/admin/audit", label: "Audit log", icon: "⧉" },
];

function isActive(pathname: string, href: string) {
  return href === "/admin" ? pathname === href : pathname.startsWith(href);
}

export function AdminSidebar({ unread }: { unread: number }) {
  const pathname = usePathname();

  return (
    <>
      <aside className="hidden w-60 shrink-0 flex-col bg-navy-950 px-3 py-5 text-white lg:flex">
        <Link href="/admin" className="mb-8 flex items-center gap-2 px-2 text-base font-bold">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/10 text-xs">ML</span>
          My Loan Tracker
        </Link>
        <nav className="flex flex-1 flex-col gap-1">
          {ADMIN_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
                isActive(pathname, item.href)
                  ? "bg-white/10 font-semibold text-white"
                  : "text-navy-200 hover:bg-white/5 hover:text-white"
              }`}
            >
              <span className="w-4 text-center text-xs opacity-70">{item.icon}</span>
              {item.label}
              {item.href === "/admin/notifications" && unread > 0 ? (
                <span className="ml-auto rounded-full bg-emerald-500 px-1.5 text-[10px] font-bold">
                  {unread}
                </span>
              ) : null}
            </Link>
          ))}
        </nav>
        <p className="px-3 text-[11px] text-navy-400">Administrator access only</p>
      </aside>

      <div className="flex gap-1 overflow-x-auto border-b border-navy-100 bg-white px-3 py-2 lg:hidden no-print">
        {ADMIN_ITEMS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium ${
              isActive(pathname, item.href)
                ? "bg-navy-900 text-white"
                : "text-navy-600 hover:bg-navy-50"
            }`}
          >
            {item.label}
            {item.href === "/admin/notifications" && unread > 0 ? ` (${unread})` : ""}
          </Link>
        ))}
      </div>
    </>
  );
}

const CLIENT_ITEMS: Item[] = [
  { href: "/portal", label: "Overview", icon: "▦" },
  { href: "/portal/payments", label: "Payments", icon: "₹" },
  { href: "/portal/receipts", label: "Receipts", icon: "⧉" },
];

export function ClientNav({ unread }: { unread: number }) {
  const pathname = usePathname();
  return (
    <nav className="border-b border-navy-100 bg-white no-print">
      <div className="mx-auto flex max-w-3xl items-center gap-1 overflow-x-auto px-3 py-2">
        {CLIENT_ITEMS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium ${
              isActive(pathname, item.href)
                ? "bg-navy-900 text-white"
                : "text-navy-600 hover:bg-navy-50"
            }`}
          >
            {item.label}
            {item.href === "/portal" && unread > 0 ? ` (${unread})` : ""}
          </Link>
        ))}
      </div>
    </nav>
  );
}
