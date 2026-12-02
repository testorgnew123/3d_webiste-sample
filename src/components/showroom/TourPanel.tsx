"use client";

import { ChevronLeft, ChevronRight, Pause, Play, X } from "lucide-react";
import { useEffect } from "react";

import type { Place } from "@/lib/server/public-data";
import { sceneApi } from "@/scene/api";
import { cn } from "@/lib/utils";

import { useShowroom } from "./store";
import { glass, Icon } from "./ui";

const DWELL_MS = 7000;

function goTo(places: Place[], index: number) {
  const p = places[index];
  if (!p) return;
  useShowroom.getState().select(null);
  void sceneApi.current?.flyTo({ target: p.position, ...(p.camera ?? {}) });
}

export function TourPanel({ places }: { places: Place[] }) {
  const open = useShowroom((s) => s.panel === "tour");
  const tour = useShowroom((s) => s.tour);

  // Autoplay: advance after the dwell time; stop at the end.
  useEffect(() => {
    if (!open || !tour?.playing) return;
    const t = setTimeout(() => {
      const next = tour.index + 1;
      if (next >= places.length) useShowroom.setState({ tour: { index: tour.index, playing: false } });
      else {
        useShowroom.setState({ tour: { index: next, playing: true } });
        goTo(places, next);
      }
    }, DWELL_MS);
    return () => clearTimeout(t);
  }, [open, tour, places]);

  useEffect(() => {
    if (!open) useShowroom.setState({ tour: null });
  }, [open]);

  if (!open || !places.length) return null;
  const start = (index: number, playing: boolean) => {
    useShowroom.setState({ tour: { index, playing } });
    goTo(places, index);
  };
  const close = () => {
    useShowroom.setState({ panel: null, tour: null });
    sceneApi.current?.home(true);
  };

  return (
    <aside className={cn(glass, "pointer-events-auto absolute right-3 bottom-24 z-30 w-[min(360px,calc(100vw-24px))] rounded-3xl p-4")} aria-label="Township tour">
      <header className="mb-3 flex items-start justify-between">
        <div>
          <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">{tour ? `Stop ${tour.index + 1} of ${places.length}` : "Township tour"}</p>
          <h2 className="text-lg font-semibold">{tour ? places[tour.index].name : "Explore the township"}</h2>
        </div>
        <button type="button" onClick={close} className="rounded-full p-2 text-slate-500 hover:bg-slate-900/5" aria-label="Close tour">
          <X className="size-4" />
        </button>
      </header>
      {tour ? (
        <div className="space-y-3">
          {places[tour.index].description && <p className="text-sm text-slate-600">{places[tour.index].description}</p>}
          <div className="h-1 overflow-hidden rounded-full bg-slate-900/10">
            <div className="h-full bg-[var(--brand)] transition-all" style={{ width: `${((tour.index + 1) / places.length) * 100}%` }} />
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => start(Math.max(0, tour.index - 1), false)} disabled={tour.index === 0} className="rounded-full border border-slate-900/10 p-2.5 disabled:opacity-30" aria-label="Previous stop">
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => useShowroom.setState({ tour: { ...tour, playing: !tour.playing } })}
              className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-slate-900 text-sm font-semibold text-white"
            >
              {tour.playing ? <Pause className="size-4" /> : <Play className="size-4" />} {tour.playing ? "Pause" : "Autoplay"}
            </button>
            <button
              type="button"
              onClick={() => start(Math.min(places.length - 1, tour.index + 1), false)}
              disabled={tour.index === places.length - 1}
              className="rounded-full border border-slate-900/10 p-2.5 disabled:opacity-30"
              aria-label="Next stop"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
          <button type="button" onClick={() => useShowroom.setState({ tour: null })} className="w-full text-center text-xs font-medium text-slate-500 hover:text-slate-800">
            All places
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <ul className="max-h-[38dvh] space-y-1 overflow-y-auto">
            {places.map((p, i) => (
              <li key={p.id}>
                <button type="button" onClick={() => start(i, false)} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-slate-900/5">
                  <span className="grid size-8 place-items-center rounded-xl bg-slate-900/5 text-[var(--brand)]">
                    <Icon name={p.icon} className="size-4" />
                  </span>
                  <span className="text-sm font-medium">{p.name}</span>
                  <ChevronRight className="ml-auto size-4 text-slate-400" />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => start(0, true)} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--brand)] text-sm font-semibold text-white">
            <Play className="size-4" /> Start guided tour · {places.length} stops
          </button>
        </div>
      )}
    </aside>
  );
}
