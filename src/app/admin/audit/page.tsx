import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { fmtDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  await requireAdmin();
  const logs = await prisma.auditLog.findMany({
    include: { actor: true },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-navy-900 sm:text-2xl">Audit log</h1>
        <p className="mt-1 text-sm text-navy-500">
          Every financial change is stored here with the previous and new values. The last 200 entries
          are shown.
        </p>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="w-full">
            <thead className="bg-navy-50/70">
              <tr>
                <th className="th">Time</th>
                <th className="th">Actor</th>
                <th className="th">Action</th>
                <th className="th">Entity</th>
                <th className="th">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-100">
              {logs.length === 0 ? (
                <tr><td className="td text-navy-500" colSpan={5}>No audit entries yet.</td></tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="align-top">
                    <td className="td">{fmtDateTime(log.createdAt)}</td>
                    <td className="td text-xs">{log.actor?.email ?? "System"}</td>
                    <td className="td">
                      <span className="badge bg-navy-100 text-navy-700">{log.action}</span>
                    </td>
                    <td className="td text-xs">
                      {log.entity}
                      {log.entityId ? <span className="block font-mono text-[10px] text-navy-400">{log.entityId.slice(0, 12)}…</span> : null}
                    </td>
                    <td className="td max-w-xs whitespace-normal text-xs">
                      {log.before || log.after ? (
                        <details>
                          <summary className="cursor-pointer text-navy-600">View change</summary>
                          {log.before ? (
                            <div className="mt-1">
                              <p className="font-semibold text-navy-500">Before</p>
                              <pre className="mt-0.5 whitespace-pre-wrap break-all rounded bg-navy-50 p-2 text-[10px]">{log.before}</pre>
                            </div>
                          ) : null}
                          {log.after ? (
                            <div className="mt-1">
                              <p className="font-semibold text-navy-500">After</p>
                              <pre className="mt-0.5 whitespace-pre-wrap break-all rounded bg-green-50 p-2 text-[10px]">{log.after}</pre>
                            </div>
                          ) : null}
                        </details>
                      ) : (
                        <span className="text-navy-400">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
