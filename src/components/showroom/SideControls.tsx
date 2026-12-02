"use client";

import { LocateFixed, Minus, Plus } from "lucide-react";
import { useEffect, useRef } from "react";

import { compassListeners, sceneApi } from "@/scene/api";
import { cn } from "@/lib/utils";

import { useShowroom } from "./store";
import { glass, IconButton } from "./ui";

export function SideControls() {
  const needle = useRef<HTMLDivElement>(null);
  const is2D = useShowroom((s) => s.view === "2d");

  useEffect(() => {
    const fn = (deg: number) => {
      if (needle.current) needle.current.style.transform = `rotate(${deg}deg)`;
    };
    compassListeners.add(fn);
    return () => void compassListeners.delete(fn);
  }, []);

  return (
    <div className={cn(glass, "pointer-events-auto absolute top-1/2 left-3 z-10 hidden -translate-y-1/2 flex-col items-center gap-0.5 rounded-full p-1 sm:flex")}>
      <button
        type="button"
        onClick={() => sceneApi.current?.northUp()}
        disabled={is2D}
        className="grid size-10 place-items-center rounded-full transition hover:bg-slate-900/5"
        aria-label="Point north up"
        title="Point north up"
      >
        <div ref={needle} className="relative size-7 transition-transform duration-75">
          <svg viewBox="0 0 28 28" className="size-7" aria-hidden>
            <circle cx="14" cy="14" r="13" fill="white" stroke="#cbd5e1" />
            <path d="M14 4 L18 15 L14 13 L10 15 Z" fill="#dc2626" />
            <path d="M14 24 L10 13 L14 15 L18 13 Z" fill="#94a3b8" />
          </svg>
          <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 text-[9px] font-bold text-red-600">N</span>
        </div>
      </button>
      <div className="my-1 h-px w-6 bg-slate-900/10" />
      <IconButton label="Zoom in" onClick={() => sceneApi.current?.zoom(0.7)}>
        <Plus className="size-[18px]" />
      </IconButton>
      <IconButton label="Zoom out" onClick={() => sceneApi.current?.zoom(1.4)}>
        <Minus className="size-[18px]" />
      </IconButton>
      <IconButton
        label="Show whole township"
        onClick={() => {
          useShowroom.getState().select(null);
          sceneApi.current?.home(true);
        }}
      >
        <LocateFixed className="size-[18px]" />
      </IconButton>
    </div>
  );
}
