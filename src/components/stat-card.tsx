import Link from "next/link";

export function StatCard({
  label,
  value,
  hint,
  tone = "neutral",
  href,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "neutral" | "positive" | "negative" | "warning";
  href?: string;
}) {
  const toneClass =
    tone === "positive"
      ? "text-paid"
      : tone === "negative"
        ? "text-overdue"
        : tone === "warning"
          ? "text-amber-600"
          : "text-navy-900";

  const inner = (
    <div className="card card-pad h-full">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-500">{label}</p>
      <p className={`mt-2 text-xl font-bold sm:text-2xl ${toneClass}`}>{value}</p>
      {hint ? <p className="mt-1 text-xs text-navy-500">{hint}</p> : null}
    </div>
  );

  return href ? (
    <Link href={href} className="block transition hover:-translate-y-0.5">
      {inner}
    </Link>
  ) : (
    inner
  );
}
