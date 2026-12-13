import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ err?: string; demo?: string }>;
}) {
  const session = await getSession();
  if (session) redirect(session.role === "ADMIN" ? "/admin" : "/portal");
  const { err } = await searchParams;

  return (
    <main className="flex min-h-screen flex-col lg:flex-row">
      <section className="flex flex-1 flex-col justify-between bg-navy-950 px-6 py-10 text-white sm:px-12 lg:px-16">
        <div>
          <Link href="/" className="inline-flex items-center gap-2 text-lg font-bold tracking-tight">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/10 text-sm">ML</span>
            My Loan Tracker
          </Link>
          <h1 className="mt-14 max-w-md text-3xl font-bold leading-tight sm:text-4xl">
            Private loan and weekly payment management.
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-navy-200">
            Track clients, loans, weekly collections and receipts in one place. Clients see only their
            own records.
          </p>
        </div>
        <ul className="mt-10 grid max-w-md gap-3 text-sm text-navy-200">
          <li className="flex gap-3">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
            Separate admin and client dashboards.
          </li>
          <li className="flex gap-3">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
            Role checks enforced on the server and in the database.
          </li>
          <li className="flex gap-3">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
            Audit trail for every financial change.
          </li>
        </ul>
      </section>

      <section className="flex flex-1 items-center justify-center px-5 py-12 sm:px-10">
        <div className="w-full max-w-sm">
          <h2 className="text-2xl font-bold text-navy-900">Sign in</h2>
          <p className="mt-1 text-sm text-navy-500">Use the account given to you by the administrator.</p>

          {err ? (
            <p className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {err}
            </p>
          ) : null}

          <form action="/api/auth/login" method="post" className="mt-6 space-y-4">
            <div>
              <label className="label" htmlFor="email">
                Email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="username"
                className="input"
                placeholder="you@example.com"
              />
            </div>
            <div>
              <label className="label" htmlFor="password">
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
                className="input"
                placeholder="••••••••"
              />
            </div>
            <button type="submit" className="btn-primary w-full">
              Sign in
            </button>
          </form>

          <div className="mt-6 rounded-lg border border-navy-100 bg-white p-4 text-xs text-navy-600">
            <p className="font-semibold text-navy-800">Demo accounts</p>
            <p className="mt-2">
              Admin: <span className="font-mono">admin@myloantracker.local</span> /{" "}
              <span className="font-mono">Admin@12345</span>
            </p>
            <p className="mt-1">
              Client: <span className="font-mono">priya@example.com</span> /{" "}
              <span className="font-mono">Client@12345</span>
            </p>
            <p className="mt-2 text-navy-500">
              There is no public sign-up. Accounts are created by the administrator only.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
