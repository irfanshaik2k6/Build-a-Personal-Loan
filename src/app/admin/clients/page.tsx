import Link from "next/link";
import { prisma } from "@/lib/db";
import { money, fmtDate } from "@/lib/format";
import { StatusBadge } from "@/components/status-badge";
import { Flash } from "@/components/flash";

export const dynamic = "force-dynamic";

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; ok?: string; err?: string }>;
}) {
  const params = await searchParams;
  const q = (params.q ?? "").trim().toLowerCase();
  const status = params.status ?? "ALL";

  const clients = await prisma.client.findMany({
    include: {
      user: true,
      loans: { include: { payments: { where: { status: "CONFIRMED" } } } },
    },
    orderBy: { createdAt: "desc" },
  });

  const filtered = clients.filter((client) => {
    const matchesQuery =
      !q ||
      client.fullName.toLowerCase().includes(q) ||
      client.phone.toLowerCase().includes(q) ||
      client.clientCode.toLowerCase().includes(q) ||
      (client.email ?? "").toLowerCase().includes(q);
    const matchesStatus = status === "ALL" || client.status === status;
    return matchesQuery && matchesStatus;
  });

  return (
    <div className="space-y-5">
      <Flash ok={params.ok} err={params.err} />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-navy-900 sm:text-2xl">Clients</h1>
          <p className="mt-1 text-sm text-navy-500">
            {clients.length} client records. Search by name, phone, ID or email.
          </p>
        </div>
        <Link href="/admin/clients/new" className="btn-primary text-xs sm:text-sm">
          Add client
        </Link>
      </div>

      <form className="card flex flex-col gap-3 p-3 sm:flex-row sm:items-end" action="/admin/clients">
        <div className="flex-1">
          <label className="label" htmlFor="q">
            Search
          </label>
          <input
            id="q"
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Name, phone, client ID or email"
            className="input"
          />
        </div>
        <div className="sm:w-44">
          <label className="label" htmlFor="status">
            Account status
          </label>
          <select id="status" name="status" defaultValue={status} className="input">
            <option value="ALL">All</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </div>
        <button type="submit" className="btn-secondary">
          Apply
        </button>
      </form>

      <div className="card">
        <div className="table-wrap">
          <table className="w-full">
            <thead className="bg-navy-50/70">
              <tr>
                <th className="th">Client ID</th>
                <th className="th">Name</th>
                <th className="th">Phone</th>
                <th className="th">Joined</th>
                <th className="th">Loans</th>
                <th className="th">Outstanding</th>
                <th className="th">Login</th>
                <th className="th">Status</th>
                <th className="th"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-100">
              {filtered.length === 0 ? (
                <tr>
                  <td className="td text-navy-500" colSpan={9}>
                    No clients match this search.
                  </td>
                </tr>
              ) : (
                filtered.map((client) => {
                  const outstanding = client.loans.reduce((sum, loan) => {
                    const paid = loan.payments.reduce((s, p) => s + p.principalAmount, 0);
                    return sum + Math.max(0, loan.principal - paid);
                  }, 0);
                  return (
                    <tr key={client.id}>
                      <td className="td font-mono text-xs">{client.clientCode}</td>
                      <td className="td font-medium">{client.fullName}</td>
                      <td className="td">{client.phone}</td>
                      <td className="td">{fmtDate(client.joiningDate)}</td>
                      <td className="td">{client.loans.length}</td>
                      <td className="td">{money(outstanding)}</td>
                      <td className="td">
                        {client.user ? (
                          <span className="text-xs text-navy-600">{client.user.email}</span>
                        ) : (
                          <span className="text-xs text-navy-400">No login</span>
                        )}
                      </td>
                      <td className="td">
                        <StatusBadge status={client.status} />
                      </td>
                      <td className="td text-right">
                        <Link
                          href={`/admin/clients/${client.id}`}
                          className="text-xs font-semibold text-navy-700 underline"
                        >
                          Open
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
