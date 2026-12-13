const inr = (value: number) =>
  new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value);

function ChartCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="card card-pad">
      <h3 className="text-sm font-semibold text-navy-900">{title}</h3>
      {subtitle ? <p className="mt-0.5 text-xs text-navy-500">{subtitle}</p> : null}
      <div className="mt-4 h-56 w-full overflow-hidden">{children}</div>
    </div>
  );
}

type Series = { key: string; label: string; color: string };
type Point = Record<string, string | number>;

function StackedBars({ data, series }: { data: Point[]; series: Series[] }) {
  const max = Math.max(
    1,
    ...data.map((point) => series.reduce((sum, item) => sum + Number(point[item.key] ?? 0), 0)),
  );
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="relative flex min-h-0 flex-1 items-end gap-1.5 border-b border-navy-100 pb-1">
        <span className="pointer-events-none absolute left-0 top-0 text-[9px] text-navy-400">
          ₹{inr(max)}
        </span>
        {data.map((point) => {
          const total = series.reduce((sum, item) => sum + Number(point[item.key] ?? 0), 0);
          return (
            <div key={String(point.label)} className="flex h-full min-w-0 flex-1 flex-col justify-end">
              <div
                className="flex w-full flex-col justify-end overflow-hidden rounded-t-sm"
                style={{ height: total === 0 ? "1px" : `${Math.max(2, (total / max) * 100)}%` }}
                title={series
                  .map((item) => `${item.label}: ₹${inr(Number(point[item.key] ?? 0))}`)
                  .join(" · ")}
              >
                {series.map((item) => {
                  const value = Number(point[item.key] ?? 0);
                  return (
                    <div
                      key={item.key}
                      style={{
                        height: total === 0 ? "0%" : `${(value / total) * 100}%`,
                        backgroundColor: item.color,
                      }}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-1.5">
        {data.map((point) => (
          <span
            key={String(point.label)}
            className="min-w-0 flex-1 truncate text-center text-[9px] text-navy-400"
          >
            {String(point.label)}
          </span>
        ))}
      </div>
    </div>
  );
}

function LineTrend({ data, color = "#15803d" }: { data: { label: string; value: number }[]; color?: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const points = data.map((d, index) => {
    const x = data.length === 1 ? 50 : (index / (data.length - 1)) * 100;
    const y = 92 - (d.value / max) * 82;
    return `${x},${y}`;
  });

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="relative min-h-0 flex-1 overflow-hidden border-b border-navy-100">
        <span className="pointer-events-none absolute left-0 top-0 z-10 text-[9px] text-navy-400">
          ₹{inr(max)}
        </span>
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full"
          role="img"
          aria-label="Collection trend"
        >
          <polygon
            points={`0,100 ${points.join(" ")} 100,100`}
            fill={color}
            fillOpacity="0.12"
          />
          <polyline
            points={points.join(" ")}
            fill="none"
            stroke={color}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <div className="mt-1 flex">
        {data.map((d) => (
          <span key={d.label} className="min-w-0 flex-1 truncate text-center text-[9px] text-navy-400">
            {d.label}
          </span>
        ))}
      </div>
    </div>
  );
}

type WeeklyPoint = { label: string; collected: number; principal: number; interest: number };
type MonthlyPoint = { label: string; collected: number; principal: number };
type PerfPoint = { name: string; rate: number };

export function AdminCharts({
  weekly,
  monthly,
  performance,
}: {
  weekly: WeeklyPoint[];
  monthly: MonthlyPoint[];
  performance: PerfPoint[];
}) {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <ChartCard title="Weekly payment collection" subtitle="Received each week, last 8 weeks">
        <StackedBars
          data={weekly}
          series={[{ key: "collected", label: "Collected", color: "#2b3a63" }]}
        />
      </ChartCard>

      <ChartCard title="Monthly payment collection" subtitle="Last 6 months">
        <LineTrend data={monthly.map((m) => ({ label: m.label, value: m.collected }))} />
      </ChartCard>

      <ChartCard title="Principal recovery" subtitle="Principal and interest collected each week">
        <StackedBars
          data={weekly}
          series={[
            { key: "principal", label: "Principal", color: "#2b3a63" },
            { key: "interest", label: "Interest", color: "#15803d" },
          ]}
        />
        <div className="mt-2 flex gap-4 text-[10px] text-navy-500">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-navy-700" /> Principal
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-paid" /> Interest
          </span>
        </div>
      </ChartCard>

      <ChartCard title="Client payment performance" subtitle="Percent of total payable received">
        <ul className="flex h-full flex-col justify-center gap-2.5 overflow-hidden">
          {performance.length === 0 ? (
            <li className="text-sm text-navy-500">No client data yet.</li>
          ) : (
            performance.map((client) => (
              <li key={client.name} className="flex items-center gap-2">
                <span className="w-24 shrink-0 truncate text-[11px] text-navy-600">{client.name}</span>
                <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-navy-100">
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: `${Math.min(100, Math.max(1, client.rate))}%`,
                      backgroundColor: client.rate >= 75 ? "#15803d" : client.rate >= 40 ? "#b45309" : "#b91c1c",
                    }}
                  />
                </span>
                <span className="w-9 shrink-0 text-right text-[11px] font-semibold text-navy-700">
                  {client.rate}%
                </span>
              </li>
            ))
          )}
        </ul>
      </ChartCard>
    </div>
  );
}

export function ClientHistoryChart({ data }: { data: { label: string; paid: number }[] }) {
  return (
    <StackedBars
      data={data.map((d) => ({ label: d.label, paid: d.paid }))}
      series={[{ key: "paid", label: "Paid", color: "#15803d" }]}
    />
  );
}
