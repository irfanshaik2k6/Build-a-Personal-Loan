import Link from "next/link";
import { createClientAction } from "@/app/admin/actions";
import { Flash } from "@/components/flash";
import { isoDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function NewClientPage({
  searchParams,
}: {
  searchParams: Promise<{ err?: string }>;
}) {
  const { err } = await searchParams;

  return (
    <div className="space-y-5">
      <div>
        <Link href="/admin/clients" className="text-xs font-medium text-navy-600 hover:text-navy-900">
          ← Back to clients
        </Link>
        <h1 className="mt-2 text-xl font-bold text-navy-900 sm:text-2xl">Add client</h1>
        <p className="mt-1 text-sm text-navy-500">
          A client ID is generated automatically. Add a password to create the client login at the same
          time.
        </p>
      </div>

      <Flash err={err} />

      <form action={createClientAction} className="card card-pad space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="fullName">
              Full name *
            </label>
            <input id="fullName" name="fullName" required minLength={2} className="input" />
          </div>
          <div>
            <label className="label" htmlFor="phone">
              Phone number *
            </label>
            <input id="phone" name="phone" required inputMode="tel" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="email">
              Email (optional)
            </label>
            <input id="email" name="email" type="email" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="joiningDate">
              Joining date
            </label>
            <input
              id="joiningDate"
              name="joiningDate"
              type="date"
              defaultValue={isoDate(new Date())}
              className="input"
            />
          </div>
          <div>
            <label className="label" htmlFor="address">
              Address (optional)
            </label>
            <input id="address" name="address" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="status">
              Account status
            </label>
            <select id="status" name="status" defaultValue="ACTIVE" className="input">
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </div>
        </div>

        <div>
          <label className="label" htmlFor="notes">
            Private admin notes (clients never see this)
          </label>
          <textarea id="notes" name="notes" rows={2} className="input" />
        </div>

        <div className="rounded-lg border border-navy-100 bg-navy-50/60 p-4">
          <p className="text-sm font-semibold text-navy-800">Client login (optional)</p>
          <p className="mt-1 text-xs text-navy-500">
            Fill both the email above and a password to invite the client now. You can also create the
            login later from the client page.
          </p>
          <div className="mt-3 sm:w-72">
            <label className="label" htmlFor="password">
              Temporary password (8+ characters)
            </label>
            <input id="password" name="password" type="text" minLength={8} className="input" />
          </div>
        </div>

        <div className="flex gap-2">
          <button type="submit" className="btn-primary">
            Create client
          </button>
          <Link href="/admin/clients" className="btn-secondary">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
