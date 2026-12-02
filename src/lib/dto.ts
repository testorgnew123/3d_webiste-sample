// Row -> public DTO mapping. Public objects carry ONLY what visitors may see:
// no internal notes, no notification email, and no rates or prices unless the
// project has show_price switched on.

import { FACINGS, plotPrice, STATUSES, type Facing, type Layout, type PlcItem, type Status } from "./domain";
import type { ControlPoint } from "./geo-transform";

export interface ProjectRow {
  name: string;
  tagline: string;
  builder_name: string;
  location_label: string;
  address: string;
  description: string;
  rera_number: string;
  rera_url: string;
  approval_number: string;
  disclaimer: string;
  whatsapp: string;
  phone: string;
  email: string;
  lead_notify_email: string;
  show_price: boolean;
  rate_unit: string;
  default_rate: number | string | null;
  theme: unknown;
  control_points: unknown;
}

export interface PlotRow {
  plot_no: string;
  active: boolean;
  status: Status;
  rate: number | string | null;
  price: number | string | null;
  plc: unknown;
  facing_override: string | null;
  type_override: string | null;
}

export interface PublicProject {
  name: string;
  tagline: string;
  builderName: string;
  locationLabel: string;
  address: string;
  description: string;
  reraNumber: string;
  reraUrl: string;
  approvalNumber: string;
  disclaimer: string;
  whatsapp: string;
  phone: string;
  email: string;
  showPrice: boolean;
  rateUnit: string;
  accent: string | null;
  controlPoints: ControlPoint[];
}

/** Sales attributes for one plot; geometry comes from the static layout. */
export interface PlotSale {
  no: string;
  status: Status;
  price?: number; // ₹ total incl. PLC, only when show_price
  rate?: number; // ₹ per project rate unit, only when show_price
  plc: PlcItem[];
  facing?: Facing; // admin override
  type?: string; // admin override
}

export function toPublicProject(r: ProjectRow): PublicProject {
  const theme = (r.theme ?? {}) as { accent?: unknown };
  return {
    name: r.name,
    tagline: r.tagline,
    builderName: r.builder_name,
    locationLabel: r.location_label,
    address: r.address,
    description: r.description,
    reraNumber: r.rera_number,
    reraUrl: r.rera_url,
    approvalNumber: r.approval_number,
    disclaimer: r.disclaimer,
    whatsapp: r.whatsapp,
    phone: r.phone,
    email: r.email,
    showPrice: r.show_price,
    rateUnit: r.rate_unit,
    accent: typeof theme.accent === "string" && /^#[0-9a-f]{6}$/i.test(theme.accent) ? theme.accent : null,
    controlPoints: parseControlPoints(r.control_points),
  };
}

export function parseControlPoints(v: unknown): ControlPoint[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((p) => {
    const q = p as { local?: unknown; lat?: unknown; lng?: unknown };
    if (!Array.isArray(q.local) || q.local.length !== 2 || typeof q.lat !== "number" || typeof q.lng !== "number") return [];
    return [{ local: [Number(q.local[0]), Number(q.local[1])] as [number, number], lat: q.lat, lng: q.lng }];
  });
}

export function parsePlc(v: unknown): PlcItem[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((p) => {
    const q = p as { label?: unknown; pct?: unknown };
    const pct = Number(q.pct);
    return typeof q.label === "string" && Number.isFinite(pct) && pct > 0 ? [{ label: q.label, pct }] : [];
  });
}

const num = (v: number | string | null): number | null => (v === null || v === "" ? null : Number(v));

export function toPlotSales(rows: PlotRow[], project: Pick<ProjectRow, "show_price" | "rate_unit" | "default_rate">, layout: Pick<Layout, "plots">): PlotSale[] {
  const area = new Map(layout.plots.map((p) => [p.no, p.areaSqm]));
  const defaultRate = num(project.default_rate);
  return rows
    .filter((r) => r.active && area.has(r.plot_no))
    .map((r) => {
      const plc = parsePlc(r.plc);
      const sale: PlotSale = { no: r.plot_no, status: STATUSES.includes(r.status) ? r.status : "blocked", plc };
      if (r.facing_override && (FACINGS as readonly string[]).includes(r.facing_override)) sale.facing = r.facing_override as Facing;
      if (r.type_override) sale.type = r.type_override;
      if (project.show_price) {
        const rate = num(r.rate) ?? defaultRate;
        const fixed = num(r.price);
        if (rate !== null) sale.rate = rate;
        if (fixed !== null) sale.price = Math.round(fixed);
        else if (rate !== null) sale.price = Math.round(plotPrice(area.get(r.plot_no)!, rate, project.rate_unit, plc).total);
      }
      return sale;
    });
}

/** Compact live-status payload: one char per status keeps 1,500 plots under 20 KB. */
export const STATUS_CODE: Record<Status, string> = { available: "a", reserved: "r", booked: "k", sold: "s", blocked: "b" };
export const CODE_STATUS: Record<string, Status> = Object.fromEntries(Object.entries(STATUS_CODE).map(([k, v]) => [v, k as Status]));

export interface StatusSnapshot {
  at: string; // latest update time
  plots: [string, string][]; // [plot_no, status code]
}
