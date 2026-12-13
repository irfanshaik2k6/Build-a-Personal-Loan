import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClient } from "@/lib/auth";
import { getClientPortalData } from "@/lib/client-data";
import { fmtDate, money } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function ReceiptsPage() {
  const session = await requireClient();
  const data = await getClientPortalData(session.clientId);
  if (!data) notFound();

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-navy-900">My receipts</h1>
        <p className="mt-1 text-sm text-navy-500">
          Each confirmed payment has a receipt you can view, print or download.
        </p>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="w-full">
            <thead className="bg-navy-50/70">
              <tr>
                <th className="th">Receipt</th>
                <th className="th">Date</th>
                <th className="th">Loan</th>
                <th className="th text-right">Amount</th>
                <th className="th"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-100">
              {data.receipts.length === 0 ? (
                <tr><td className="td text-navy-500" colSpan={5}>No receipts yet.</td></tr>
              ) : (
                data.receipts.map((receipt) => (
                  <tr key={receipt.id}>
                    <td className="td font-mono text-xs">{receipt.receiptNo}</td>
                    <td className="td">{fmtDate(receipt.payment.paymentDate)}</td>
                    <td className="td font-mono text-xs">{receipt.loan.loanCode}</td>
                    <td className="td text-right font-semibold">{money(receipt.amount)}</td>
                    <td className="td text-right">
                      <Link href={`/portal/receipts/${receipt.id}`} className="text-xs font-semibold underline">
                        Open
                      </Link>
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
