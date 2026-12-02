"use client";

import { FACING_LABEL, formatArea, type Layout } from "@/lib/domain";

import { effective } from "./filtering";
import { useShowroom } from "./store";
import { StatusBadge } from "./ui";

/** Desktop-only tooltip that follows the cursor over plots. */
export function HoverCard({ layout }: { layout: Layout }) {
  const hovered = useShowroom((s) => s.hovered);
  const pointer = useShowroom((s) => s.pointer);
  const selected = useShowroom((s) => s.selected);
  const sale = useShowroom((s) => (s.hovered ? s.sales[s.hovered] : undefined));
  const areaUnit = useShowroom((s) => s.areaUnit);
  if (!hovered || !pointer || hovered === selected) return null;
  const plot = layout.plots.find((p) => p.no === hovered);
  if (!plot) return null;
  const e = effective(plot, sale);
  const left = Math.min(pointer.x + 16, window.innerWidth - 220);
  const top = Math.min(pointer.y + 16, window.innerHeight - 110);
  return (
    <div className="pointer-events-none fixed z-40 w-52 rounded-xl bg-slate-950/90 p-3 text-white shadow-xl backdrop-blur" style={{ left, top }}>
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold">Plot {plot.no}</span>
        <StatusBadge status={e.status} className="bg-white/90!" />
      </div>
      <p className="mt-1 text-xs text-white/75">
        {formatArea(plot.areaSqm, areaUnit)}
        {e.facing ? ` · ${FACING_LABEL[e.facing]} facing` : ""}
        {plot.corner ? " · corner" : ""}
      </p>
    </div>
  );
}
