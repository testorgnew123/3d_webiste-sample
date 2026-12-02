"use client";

import { create } from "zustand";

import type { LengthUnit, Status } from "@/lib/domain";
import type { PlotSale } from "@/lib/dto";

import { EMPTY_FILTERS, type Filters } from "./filtering";

export type ViewMode = "3d" | "2d" | "map";
export type PanelId = "filters" | "gallery" | "info" | "amenities" | "tour" | "visit" | "search" | null;
export type ColorBy = "status" | "block";

export interface ShowroomState {
  view: ViewMode;
  selected: string | null;
  hovered: string | null;
  pointer: { x: number; y: number } | null;
  areaUnit: string;
  lengthUnit: LengthUnit;
  colorBy: ColorBy;
  filters: Filters;
  panel: PanelId;
  sales: Record<string, PlotSale>;
  tour: { index: number; playing: boolean } | null;
  sceneReady: boolean;
  webglLost: boolean;
  enquiryPlot: string | null; // plot pre-filled into the visit/enquiry dialog
}

interface Actions {
  set: (partial: Partial<ShowroomState>) => void;
  select: (no: string | null) => void;
  toggleFilter: <K extends Exclude<keyof Filters, "corner">>(key: K, value: Filters[K][number]) => void;
  setFilters: (f: Partial<Filters>) => void;
  resetFilters: () => void;
  applyStatuses: (pairs: [string, Status][]) => void;
}

export const useShowroom = create<ShowroomState & Actions>((set) => ({
  view: "3d",
  selected: null,
  hovered: null,
  pointer: null,
  areaUnit: "sqyd",
  lengthUnit: "ft",
  colorBy: "status",
  filters: EMPTY_FILTERS,
  panel: null,
  sales: {},
  tour: null,
  sceneReady: false,
  webglLost: false,
  enquiryPlot: null,

  set: (partial) => set(partial),
  select: (no) => set((s) => ({ selected: no, panel: no && s.panel !== "filters" ? null : s.panel })),
  toggleFilter: (key, value) =>
    set((s) => {
      const list = s.filters[key] as unknown[];
      const next = list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
      return { filters: { ...s.filters, [key]: next } };
    }),
  setFilters: (f) => set((s) => ({ filters: { ...s.filters, ...f } })),
  resetFilters: () => set({ filters: EMPTY_FILTERS }),
  applyStatuses: (pairs) =>
    set((s) => {
      let changed = false;
      const sales = { ...s.sales };
      for (const [no, status] of pairs) {
        const cur = sales[no];
        if (cur && cur.status !== status) {
          sales[no] = { ...cur, status };
          changed = true;
        }
      }
      return changed ? { sales } : {};
    }),
}));
