import Link from "next/link";
import { prisma } from "@/lib/db";
import { createLoanAction } from "@/app/admin/actions";
import { Flash } from "@/components/flash";
import { isoDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function NewLoanPage({
  searchParams,
}: {
  searchParams: Promise<{ clientId?: string; err?: string }>;
}) {
  const { clientId, err } = await searchParams;
  const clients = await prisma.client.findMany({
    where: { status: "ACTIVE" },
    orderBy: { fullName: "asc" },
  });

  return (
    <div className="space-y-5">
      <div>
        <Link href="/admin/loans" className="text-xs font-medium text-navy-600 hover:text-navy-900">
          ← Back to loans
        </Link>
        <h1 className="mt-2 text-xl font-bold text-navy-900 sm:text-2xl">New loan</h1>
        <p className="mt-1 text-sm text-navy-500">
          Set the interest terms yourself. The app does not assume any rate is lawful — confirm the
          terms and local lending rules before you save.
        </p>
      </div>

      <Flash err={err} />

      {clients.length === 0 ? (
        <div className="card card-pad text-sm text-navy-600">
          No active clients. <Link href="/admin/clients/new" className="font-semibold underline">Add a client first</Link>.
        </div>
      ) : (
        <form action={createLoanAction} className="card card-pad space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label" htmlFor="clientId">Client *</label>
              <select id="clientId" name="clientId" required defaultValue={clientId ?? ""} className="input">
                <option value="">Select a client</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.fullName} · {client.clientCode} · {client.phone}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="principal">Principal amount (₹) *</label>
              <input id="principal" name="principal" type="number" step="0.01" min="1" required className="input" />
            </div>
            <div>
              <label className="label" htmlFor="disbursementDate">Disbursement date *</label>
              <input
                id="disbursementDate"
                name="disbursementDate"
                type="date"
                required
                defaultValue={isoDate(new Date())}
                className="input"
              />
            </div>
            <div>
              <label className="label" htmlFor="interestRatePct">Agreed interest rate (% per year)</label>
              <input
                id="interestRatePct"
                name="interestRatePct"
                type="number"
                step="0.01"
                min="0"
                max="100"
                defaultValue={0}
                className="input"
              />
              <p className="mt-1 text-[11px] text-navy-500">Enter 0 for an interest-free loan.</p>
            </div>
            <div>
              <label className="label" htmlFor="interestMethod">Interest calculation method</label>
              <select id="interestMethod" name="interestMethod" defaultValue="FLAT" className="input">
                <option value="NONE">No interest</option>
                <option value="FLAT">Flat (on original principal)</option>
                <option value="SIMPLE_REDUCING">Simple (reducing balance)</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="frequency">Payment frequency</label>
              <select id="frequency" name="frequency" defaultValue="WEEKLY" className="input">
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="durationCount">Number of instalments *</label>
              <input id="durationCount" name="durationCount" type="number" min="1" max="520" required defaultValue={12} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="principalMethod">Principal repayment method</label>
              <select id="principalMethod" name="principalMethod" defaultValue="EQUAL_INSTALMENTS" className="input">
                <option value="EQUAL_INSTALMENTS">Equal instalments</option>
                <option value="BULLET">Bullet (all principal at the end)</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="notes">Notes (internal)</label>
              <input id="notes" name="notes" className="input" />
            </div>
          </div>

          <div className="rounded-lg border border-navy-100 bg-navy-50/60 p-4 text-xs leading-relaxed text-navy-600">
            <p className="font-semibold text-navy-800">How the amounts are kept separate</p>
            <p className="mt-1">
              Principal outstanding = principal − principal payments received. Interest due = interest
              for the whole loan − interest payments received. Interest is never added to the principal,
              so nothing is counted twice. The schedule is generated automatically from these terms.
            </p>
          </div>

          <div className="flex gap-2">
            <button type="submit" className="btn-primary">Create loan</button>
            <Link href="/admin/loans" className="btn-secondary">Cancel</Link>
          </div>
        </form>
      )}
    </div>
  );
}
