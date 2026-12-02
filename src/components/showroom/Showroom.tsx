"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { Layout } from "@/lib/domain";
import type { PlotSale, PublicProject } from "@/lib/dto";
import type { PublicContent } from "@/lib/server/public-data";
import { cn } from "@/lib/utils";

import { Dialogs } from "./Dialogs";
import { Dock } from "./Dock";
import { FallbackPlan } from "./FallbackPlan";
import { FilterPanel } from "./FilterPanel";
import { captureAttribution, useLiveStatus } from "./hooks";
import { HoverCard } from "./HoverCard";
import { LegendBar } from "./LegendBar";
import { LoadingScreen } from "./LoadingScreen";
import { PlotPanel } from "./PlotPanel";
import { SideControls } from "./SideControls";
import { useShowroom } from "./store";
import { TopBar } from "./TopBar";
import { TourPanel } from "./TourPanel";

const Scene = dynamic(() => import("@/scene/Scene"), { ssr: false });
const MapView = dynamic(() => import("./MapView"), { ssr: false });

export interface ShowroomProps {
  project: PublicProject;
  content: PublicContent;
  sales: PlotSale[];
  initialPlot?: string | null;
}

function hasWebGL2(): boolean {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

export function Showroom({ project, content, sales, initialPlot = null }: ShowroomProps) {
  const [layout, setLayout] = useState<Layout | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const view = useShowroom((s) => s.view);
  const sceneReady = useShowroom((s) => s.sceneReady);
  const webglLost = useShowroom((s) => s.webglLost);
  const accent = project.accent ?? "#0f766e";
  const fallback = webgl === false || webglLost;

  useEffect(() => {
    useShowroom.setState({ sales: Object.fromEntries(sales.map((s) => [s.no, s])) });
  }, [sales]);

  useEffect(() => {
    captureAttribution();
    const gl2 = hasWebGL2();
    import("@/data/layout.json")
      .then((m) => {
        setWebgl(gl2);
        setLayout(m.default as unknown as Layout);
      })
      .catch(() => setLoadError(true));
  }, []);

  // Deep links: /plot/76, ?plot=76, ?view=2d|map, ?tour=1
  useEffect(() => {
    if (!layout) return;
    const q = new URLSearchParams(window.location.search);
    const v = q.get("view");
    if (v === "2d" || v === "map") useShowroom.setState({ view: v });
    if (q.get("tour") === "1") useShowroom.setState({ panel: "tour" });
    const plot = initialPlot ?? q.get("plot");
    if (plot && layout.plots.some((p) => p.no === plot)) useShowroom.getState().select(plot);
  }, [layout, initialPlot]);

  // Shareable URL follows the selection without a navigation.
  useEffect(
    () =>
      useShowroom.subscribe((s, prev) => {
        if (s.selected === prev.selected) return;
        const path = s.selected ? `/plot/${encodeURIComponent(s.selected)}` : "/";
        if (window.location.pathname !== path) window.history.replaceState(window.history.state, "", path);
      }),
    [],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const s = useShowroom.getState();
      if (s.selected) s.select(null);
      else if (s.panel) s.set({ panel: null });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useLiveStatus();

  const onReady = useCallback(() => useShowroom.setState({ sceneReady: true }), []);
  const gates = useMemo(() => content.places.filter((p) => p.icon === "gate").map((p) => p.position), [content.places]);

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[radial-gradient(120%_80%_at_50%_0%,#f8f7f2_0%,#eceee8_55%,#e1e5de_100%)] text-slate-900">
      {/* On :root so dialogs rendered in portals get the brand colour too. accent is a validated #rrggbb. */}
      <style>{`:root{--brand:${accent}}`}</style>
      {layout && !fallback && webgl && (
        <div className={cn("absolute inset-0 select-none", view === "map" && "invisible")} data-testid="scene">
          <Scene layout={layout} gates={gates} accent={accent} onReady={onReady} />
        </div>
      )}
      {layout && fallback && <FallbackPlan layout={layout} accent={accent} />}
      {layout && view === "map" && <MapView layout={layout} project={project} pois={content.pois} accent={accent} />}

      {layout && (
        <>
          <TopBar project={project} />
          <LegendBar layout={layout} />
          {view !== "map" && !fallback && <SideControls />}
          <FilterPanel layout={layout} />
          <Dock layout={layout} hasMedia={content.media.length > 0} hasTour={content.places.length > 0} canUse3D={!fallback} />
          <PlotPanel layout={layout} project={project} />
          <TourPanel places={content.places} />
          <HoverCard layout={layout} />
          <Dialogs project={project} content={content} layout={layout} />
          <Compliance project={project} />
        </>
      )}
      <LoadingScreen project={project} done={!!layout && (sceneReady || fallback)} error={loadError} />
    </div>
  );
}

function Compliance({ project }: { project: PublicProject }) {
  if (!project.reraNumber) return null;
  return (
    <div className="pointer-events-auto absolute bottom-1.5 left-3 z-10 hidden max-w-[40vw] truncate text-[10px] leading-tight text-slate-500 md:block">
      RERA {project.reraNumber}
      {project.reraUrl && (
        <>
          {" · "}
          <a href={project.reraUrl} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
            {project.reraUrl.replace(/^https?:\/\//, "")}
          </a>
        </>
      )}
      {project.approvalNumber && ` · ${project.approvalNumber}`}
      {" · "}
      <button type="button" className="underline-offset-2 hover:underline" onClick={() => useShowroom.setState({ panel: "info" })}>
        Disclaimer
      </button>
    </div>
  );
}
