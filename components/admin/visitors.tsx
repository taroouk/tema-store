import { Card } from "@/components/admin/ui";
import type { VisitStats } from "@/lib/analytics/visits";

const n = (v: number) => v.toLocaleString("en-US");

export function Visitors({ stats, range }: { stats: VisitStats | null; range: number }) {
  if (!stats) {
    return (
      <Card title="Website visitors" className="mt-6">
        <p className="text-sm text-neutral-500">Visitor figures aren&apos;t available. If counting was just added, its database table still has to be created.</p>
      </Card>
    );
  }
  const max = Math.max(1, ...stats.days.map((d) => d.visitors));
  return (
    <Card title="Website visitors" className="mt-6">
      <dl className="grid grid-cols-3 gap-4">
        {[
          ["Visitors today", stats.today],
          [`Visitors, last ${range} days`, stats.visitors],
          [`Page views, last ${range} days`, stats.views],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-neutral-500">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{n(value as number)}</dd>
          </div>
        ))}
      </dl>
      <div role="img" aria-label={`Daily visitors, last ${range} days`} className="mt-5 flex h-28 items-end gap-px">
        {stats.days.map((d) => (
          <div
            key={d.day}
            title={`${d.day}: ${n(d.visitors)} visitors · ${n(d.views)} page views`}
            className={`flex-1 rounded-t-sm ${d.visitors ? "bg-neutral-900" : "bg-neutral-200"}`}
            style={{ height: d.visitors ? `${Math.max(4, (d.visitors / max) * 100)}%` : "2px" }}
          />
        ))}
      </div>
      <p className="mt-3 text-xs text-neutral-500">
        Approximate. A visitor is one browser per day, so someone who returns on another day or device is counted again. Counting starts from when it was switched on.
      </p>
    </Card>
  );
}
