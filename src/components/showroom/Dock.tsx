"use client";

import { Images, Info, Route, Search, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";

import { formatArea, type Layout } from "@/lib/domain";
import { cn } from "@/lib/utils";

import { effective, searchPlots } from "./filtering";
import { useShowroom, type PanelId, type ViewMode } from "./store";
import { glass, Segmented, StatusBadge } from "./ui";

function DockButton({ icon: I, label, panel }: { icon: ComponentType<{ className?: string }>; label: string; panel: Exclude<PanelId, null> }) {
  const active = useShowroom((s) => s.panel === panel);
  return (
    <button
      type="button"
      onClick={() => useShowroom.setState({ panel: active ? null : panel })}
      aria-pressed={active}
      aria-label={label}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-2 text-sm font-medium transition sm:px-3",
        active ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-900/5",
      )}
    >
      <I className="size-[18px]" />
      <span className="hidden md:inline">{label}</span>
    </button>
  );
}

export function Dock({ layout, hasMedia, hasTour, canUse3D }: { layout: Layout; hasMedia: boolean; hasTour: boolean; canUse3D: boolean }) {
  const view = useShowroom((s) => s.view);
  const selected = useShowroom((s) => s.selected);
  const panel = useShowroom((s) => s.panel);
  const ready = useShowroom((s) => s.sceneReady);

  return (
    <div className={cn("pointer-events-none absolute inset-x-0 bottom-4 z-20 flex flex-col items-center gap-2 px-3", selected && "max-lg:hidden")}>
      {panel === "search" && <SearchPopover layout={layout} />}
      {ready && !selected && !panel && view !== "map" && (
        <p className="pointer-events-none rounded-full bg-white/70 px-3 py-1 text-center text-xs text-slate-600 backdrop-blur">
          <span className="hidden sm:inline">Click a plot for details · drag to move · right-drag to rotate · scroll to zoom</span>
          <span className="sm:hidden">Tap a plot for details · drag to move · pinch to zoom</span>
        </p>
      )}
      <nav className={cn(glass, "pointer-events-auto flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full p-1.5 [scrollbar-width:none]")} aria-label="Showroom">
        <DockButton icon={Search} label="Find plot" panel="search" />
        {hasMedia && <DockButton icon={Images} label="Gallery" panel="gallery" />}
        <DockButton icon={Info} label="Info" panel="info" />
        <DockButton icon={Sparkles} label="Amenities" panel="amenities" />
        {hasTour && canUse3D && <DockButton icon={Route} label="Tour" panel="tour" />}
        <div className="mx-1 h-6 w-px shrink-0 bg-slate-900/10" />
        <Segmented<ViewMode>
          value={view}
          onChange={(v) => useShowroom.setState({ view: v, panel: v === "map" && panel === "tour" ? null : panel })}
          options={[
            ...(canUse3D
              ? [
                  { value: "2d" as const, label: "2D", title: "Top-down plan" },
                  { value: "3d" as const, label: "3D", title: "3D view" },
                ]
              : []),
            { value: "map" as const, label: "Map", title: "Location map" },
          ]}
        />
      </nav>
    </div>
  );
}

function SearchPopover({ layout }: { layout: Layout }) {
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const sales = useShowroom((s) => s.sales);
  const areaUnit = useShowroom((s) => s.areaUnit);
  const results = useMemo(() => searchPlots(layout.plots, q), [layout, q]);
  useEffect(() => input.current?.focus(), []);

  const choose = (no: string) => {
    useShowroom.setState({ panel: null, view: useShowroom.getState().view === "map" ? "3d" : useShowroom.getState().view });
    useShowroom.getState().select(no);
  };

  return (
    <div className={cn(glass, "pointer-events-auto w-full max-w-sm rounded-2xl p-2")}>
      <form
        className="flex items-center gap-2 px-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (results[0]) choose(results[0].no);
        }}
      >
        <Search className="size-4 text-slate-400" />
        <input
          ref={input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Plot number, e.g. 76"
          inputMode="search"
          className="h-10 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400"
          aria-label="Find a plot by number"
        />
        <button type="button" onClick={() => useShowroom.setState({ panel: null })} className="rounded-full p-1.5 text-slate-500 hover:bg-slate-900/5" aria-label="Close search">
          <X className="size-4" />
        </button>
      </form>
      {q && (
        <ul className="mt-1 max-h-64 overflow-auto border-t border-slate-900/5 pt-1">
          {results.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">No plot numbered “{q}”</li>}
          {results.map((p) => (
            <li key={p.no}>
              <button type="button" onClick={() => choose(p.no)} className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm hover:bg-slate-900/5">
                <span>
                  <span className="font-semibold">Plot {p.no}</span>
                  <span className="ml-2 text-slate-500">{formatArea(p.areaSqm, areaUnit)}</span>
                </span>
                <StatusBadge status={effective(p, sales[p.no]).status} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
