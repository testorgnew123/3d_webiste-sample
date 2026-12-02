// Pure plot filtering: merges static layout attributes with live sales data.

import type { Facing, LayoutPlot, Status } from "@/lib/domain";
import type { PlotSale } from "@/lib/dto";

export interface Filters {
  blocks: string[];
  facings: Facing[];
  buckets: number[]; // indexes into areaBuckets()
  types: string[];
  statuses: Status[];
  corner: boolean;
}

export const EMPTY_FILTERS: Filters = { blocks: [], facings: [], buckets: [], types: [], statuses: [], corner: false };

export function activeFilterCount(f: Filters): number {
  return f.blocks.length + f.facings.length + f.buckets.length + f.types.length + f.statuses.length + (f.corner ? 1 : 0);
}

/** Effective attributes: admin overrides win over the drawing / area statement. */
export function effective(plot: LayoutPlot, sale: PlotSale | undefined) {
  return {
    status: (sale?.status ?? "blocked") as Status,
    facing: (sale?.facing ?? plot.facing) as Facing | null,
    type: sale?.type ?? plot.type,
    block: plot.block ?? "—",
  };
}

export interface AreaBucket {
  min: number; // sqm, inclusive
  max: number; // sqm, inclusive
  count: number;
}

/** Up to four size bands split at quantiles of the actual plot areas. */
export function areaBuckets(plots: LayoutPlot[]): AreaBucket[] {
  const areas = plots.map((p) => p.areaSqm).sort((a, b) => a - b);
  if (!areas.length) return [];
  const cuts = [0.25, 0.5, 0.75].map((q) => areas[Math.min(areas.length - 1, Math.floor(q * areas.length))]);
  const edges = [...new Set(cuts)].filter((c) => c < areas[areas.length - 1]);
  const buckets: AreaBucket[] = [];
  let start = 0;
  for (const cut of [...edges, Infinity]) {
    const members = areas.filter((a, i) => i >= start && a <= cut);
    if (members.length) {
      buckets.push({ min: members[0], max: members[members.length - 1], count: members.length });
      start += members.length;
    }
  }
  return buckets;
}

export function bucketOf(areaSqm: number, buckets: AreaBucket[]): number {
  const i = buckets.findIndex((b) => areaSqm <= b.max + 1e-9);
  return i === -1 ? buckets.length - 1 : i;
}

export function matches(plot: LayoutPlot, sale: PlotSale | undefined, f: Filters, buckets: AreaBucket[]): boolean {
  const e = effective(plot, sale);
  if (f.blocks.length && !f.blocks.includes(e.block)) return false;
  if (f.facings.length && (!e.facing || !f.facings.includes(e.facing))) return false;
  if (f.types.length && !f.types.includes(e.type)) return false;
  if (f.statuses.length && !f.statuses.includes(e.status)) return false;
  if (f.corner && !plot.corner) return false;
  if (f.buckets.length && !f.buckets.includes(bucketOf(plot.areaSqm, buckets))) return false;
  return true;
}

/** Search by plot number: exact (case/space/dash-insensitive) first, then prefix matches. */
export function searchPlots(plots: LayoutPlot[], query: string, limit = 8): LayoutPlot[] {
  const norm = (s: string) => s.toUpperCase().replace(/[\s\-/_.]/g, "").replace(/^PLOT(NO)?/, "");
  const q = norm(query);
  if (!q) return [];
  const exact = plots.filter((p) => norm(p.no) === q);
  const prefix = plots.filter((p) => norm(p.no) !== q && norm(p.no).startsWith(q));
  return [...exact, ...prefix].slice(0, limit);
}
