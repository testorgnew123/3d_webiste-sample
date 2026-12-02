"use client";

import { X } from "lucide-react";
import { useMemo, type ReactNode } from "react";

import { AREA_UNITS, convertArea, FACING_LABEL, FACINGS, STATUS_META, STATUSES, type Layout, type LengthUnit } from "@/lib/domain";
import { cn } from "@/lib/utils";

import { activeFilterCount, areaBuckets, bucketOf, effective, matches } from "./filtering";
import { useShowroom } from "./store";
import { glass, Segmented } from "./ui";

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition",
        active ? "border-transparent bg-[var(--brand)] text-white" : "border-slate-900/10 bg-white text-slate-700 hover:border-slate-900/25",
      )}
    >
      {children}
    </button>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">{title}</h3>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </section>
  );
}

export function FilterPanel({ layout }: { layout: Layout }) {
  const open = useShowroom((s) => s.panel === "filters");
  const filters = useShowroom((s) => s.filters);
  const sales = useShowroom((s) => s.sales);
  const areaUnit = useShowroom((s) => s.areaUnit);
  const lengthUnit = useShowroom((s) => s.lengthUnit);
  const { toggleFilter, setFilters, resetFilters } = useShowroom.getState();

  const buckets = useMemo(() => areaBuckets(layout.plots), [layout]);
  const stats = useMemo(() => {
    const count = (fn: (p: Layout["plots"][number]) => string | null) => {
      const m = new Map<string, number>();
      for (const p of layout.plots) {
        const k = fn(p);
        if (k !== null) m.set(k, (m.get(k) ?? 0) + 1);
      }
      return m;
    };
    return {
      status: count((p) => effective(p, sales[p.no]).status),
      facing: count((p) => effective(p, sales[p.no]).facing),
      block: count((p) => p.block ?? "—"),
      type: count((p) => effective(p, sales[p.no]).type),
      bucket: count((p) => String(bucketOf(p.areaSqm, buckets))),
      corner: layout.plots.filter((p) => p.corner).length,
    };
  }, [layout, sales, buckets]);
  const shown = useMemo(() => layout.plots.filter((p) => matches(p, sales[p.no], filters, buckets)).length, [layout, sales, filters, buckets]);
  const n = activeFilterCount(filters);
  if (!open) return null;

  const fmt = (sqm: number) => {
    const v = convertArea(sqm, areaUnit);
    return v >= 100 ? Math.round(v).toLocaleString("en-IN") : v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  };
  const unitLabel = AREA_UNITS.find((u) => u.id === areaUnit)?.label ?? areaUnit;

  return (
    <aside
      className={cn(
        glass,
        "pointer-events-auto absolute z-30 flex flex-col overflow-hidden",
        "inset-x-0 bottom-0 max-h-[75dvh] rounded-t-3xl",
        "lg:inset-x-auto lg:top-[128px] lg:bottom-24 lg:left-3 lg:max-h-none lg:w-[340px] lg:rounded-3xl 2xl:top-[72px]",
      )}
      aria-label="Filters"
    >
      <header className="flex items-center justify-between gap-2 border-b border-slate-900/5 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold">Filter plots</h2>
          <p className="text-xs text-slate-500" aria-live="polite">
            Showing {shown} of {layout.plots.length}
          </p>
        </div>
        <div className="flex items-center gap-1">
          {n > 0 && (
            <button type="button" onClick={resetFilters} className="rounded-full px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-900/5">
              Reset
            </button>
          )}
          <button type="button" onClick={() => useShowroom.setState({ panel: null })} className="rounded-full p-2 text-slate-500 hover:bg-slate-900/5" aria-label="Close filters">
            <X className="size-4" />
          </button>
        </div>
      </header>
      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
        <section className="flex flex-wrap items-center justify-between gap-2">
          <Segmented size="sm" value={areaUnit} onChange={(v) => useShowroom.setState({ areaUnit: v })} options={AREA_UNITS.map((u) => ({ value: u.id, label: u.label }))} />
          <Segmented<LengthUnit>
            size="sm"
            value={lengthUnit}
            onChange={(v) => useShowroom.setState({ lengthUnit: v })}
            options={[
              { value: "ft", label: "ft" },
              { value: "m", label: "m" },
            ]}
          />
        </section>
        <Group title="Availability">
          {STATUSES.filter((s) => stats.status.get(s)).map((s) => (
            <Chip key={s} active={filters.statuses.includes(s)} onClick={() => toggleFilter("statuses", s)}>
              <span className="size-2 rounded-full" style={{ backgroundColor: STATUS_META[s].color }} />
              {STATUS_META[s].label} <span className="opacity-60">{stats.status.get(s)}</span>
            </Chip>
          ))}
        </Group>
        <Group title={`Size (${unitLabel})`}>
          {buckets.map((b, i) => (
            <Chip key={i} active={filters.buckets.includes(i)} onClick={() => toggleFilter("buckets", i)}>
              {b.min === b.max ? fmt(b.min) : `${fmt(b.min)} – ${fmt(b.max)}`} <span className="opacity-60">{b.count}</span>
            </Chip>
          ))}
        </Group>
        <Group title="Facing">
          {FACINGS.filter((f) => stats.facing.get(f)).map((f) => (
            <Chip key={f} active={filters.facings.includes(f)} onClick={() => toggleFilter("facings", f)}>
              {FACING_LABEL[f]} <span className="opacity-60">{stats.facing.get(f)}</span>
            </Chip>
          ))}
        </Group>
        <Group title="Block">
          {layout.blocks.map((b) => (
            <Chip key={b.name} active={filters.blocks.includes(b.name)} onClick={() => toggleFilter("blocks", b.name)}>
              {b.name} <span className="opacity-60">{b.plots}</span>
            </Chip>
          ))}
        </Group>
        {stats.type.size > 1 && (
          <Group title="Type">
            {[...stats.type].map(([t, c]) => (
              <Chip key={t} active={filters.types.includes(t)} onClick={() => toggleFilter("types", t)}>
                <span className="capitalize">{t}</span> <span className="opacity-60">{c}</span>
              </Chip>
            ))}
          </Group>
        )}
        {stats.corner > 0 && (
          <Group title="Location">
            <Chip active={filters.corner} onClick={() => setFilters({ corner: !filters.corner })}>
              Corner plots <span className="opacity-60">{stats.corner}</span>
            </Chip>
          </Group>
        )}
      </div>
      <footer className="border-t border-slate-900/5 p-3 lg:hidden">
        <button type="button" onClick={() => useShowroom.setState({ panel: null })} className="h-11 w-full rounded-full bg-[var(--brand)] text-sm font-semibold text-white">
          Show {shown} plots
        </button>
      </footer>
    </aside>
  );
}
