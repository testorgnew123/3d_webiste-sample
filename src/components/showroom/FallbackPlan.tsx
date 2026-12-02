"use client";

import { useMemo } from "react";

import type { Layout } from "@/lib/domain";
import { siteSvg } from "@/lib/plan-svg";
import { STATUS_FILL } from "@/scene/palette";

import { effective } from "./filtering";
import { useShowroom } from "./store";

/** 2D plan for devices without WebGL2 (or after the GPU context is lost). */
export function FallbackPlan({ layout, accent }: { layout: Layout; accent: string }) {
  const sales = useShowroom((s) => s.sales);
  const selected = useShowroom((s) => s.selected);
  const svg = useMemo(() => {
    const fills = Object.fromEntries(layout.plots.map((p) => [p.no, STATUS_FILL[effective(p, sales[p.no]).status]]));
    return siteSvg(layout, { width: 1600, height: 1100, accent, fills, highlight: selected ?? undefined, labels: true });
  }, [layout, sales, selected, accent]);

  return (
    <div className="absolute inset-0 scroll-pt-40 scroll-pb-32 overflow-auto px-3 pt-36 pb-28 lg:pt-32">
      <p className="mx-auto mb-2 w-fit rounded-full bg-white/80 px-3 py-1 text-xs text-slate-600">3D view isn&apos;t available on this device — showing the 2D master plan.</p>
      <div
        className="mx-auto w-full min-w-[720px] max-w-[1400px] [&_[data-no]]:cursor-pointer [&>svg]:h-auto [&>svg]:w-full"
        onClick={(e) => {
          const no = (e.target as Element).closest("[data-no]")?.getAttribute("data-no");
          if (no) useShowroom.getState().select(no);
        }}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    </div>
  );
}
