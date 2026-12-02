import "server-only";

import data from "@/data/layout.json";
import type { Layout } from "@/lib/domain";

/** Static layout geometry produced by tools/import_layout.py (server copy; the client lazy-loads its own). */
export const layout = data as unknown as Layout;

export function findPlot(no: string) {
  return layout.plots.find((p) => p.no === no) ?? null;
}
