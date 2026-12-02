"use client";

import { SlidersHorizontal } from "lucide-react";
import { useMemo } from "react";

import { STATUS_META, STATUSES, type Layout } from "@/lib/domain";
import { BLOCK_FILL, STATUS_FILL } from "@/scene/palette";
import { cn } from "@/lib/utils";

import { activeFilterCount, effective } from "./filtering";
import { useShowroom, type ColorBy } from "./store";
import { glass, Segmented } from "./ui";

export function LegendBar({ layout }: { layout: Layout }) {
  const colorBy = useShowroom((s) => s.colorBy);
  const sales = useShowroom((s) => s.sales);
  const filters = useShowroom((s) => s.filters);
  const panel = useShowroom((s) => s.panel);
  const view = useShowroom((s) => s.view);
  const counts = useMemo(() => {
    const c = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<string, number>;
    for (const p of layout.plots) c[effective(p, sales[p.no]).status]++;
    return c;
  }, [layout, sales]);
  const n = activeFilterCount(filters);
  if (view === "map") return null;

  return (
    <div className="pointer-events-none absolute inset-x-0 top-[72px] z-10 flex justify-center px-3 2xl:top-3">
      <div className={cn(glass, "pointer-events-auto flex max-w-full items-center gap-2 overflow-x-auto rounded-full p-1.5 [scrollbar-width:none]")}>
        <button
          type="button"
          onClick={() => useShowroom.setState({ panel: panel === "filters" ? null : "filters" })}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition",
            panel === "filters" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-900/5",
          )}
          aria-expanded={panel === "filters"}
        >
          <SlidersHorizontal className="size-4" />
          Filters
          {n > 0 && <span className="grid size-5 place-items-center rounded-full bg-[var(--brand)] text-[11px] text-white">{n}</span>}
        </button>
        <Segmented<ColorBy>
          size="sm"
          value={colorBy}
          onChange={(v) => useShowroom.setState({ colorBy: v })}
          options={[
            { value: "status", label: "Availability" },
            { value: "block", label: "Blocks" },
          ]}
        />
        <div className="hidden shrink-0 items-center gap-3 pr-2 pl-1 text-xs text-slate-600 md:flex">
          {colorBy === "status"
            ? STATUSES.filter((s) => counts[s] > 0).map((s) => (
                <span key={s} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className="size-2.5 rounded-sm ring-1 ring-black/10" style={{ backgroundColor: STATUS_FILL[s] }} />
                  {STATUS_META[s].label} <span className="tabular-nums text-slate-400">{counts[s]}</span>
                </span>
              ))
            : layout.blocks.slice(0, 8).map((b, i) => (
                <span key={b.name} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className="size-2.5 rounded-sm ring-1 ring-black/10" style={{ backgroundColor: BLOCK_FILL[i % BLOCK_FILL.length] }} />
                  {b.name}
                </span>
              ))}
        </div>
      </div>
    </div>
  );
}
