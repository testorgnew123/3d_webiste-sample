// Pure domain helpers shared by server and client: layout types, units,
// formatting (ft-in, en-IN money), pricing and EMI.

// ---------------------------------------------------------------- layout (static, from tools/import_layout.py)

export type XY = [number, number];

export interface LayoutEdge {
  from: number;
  to: number;
  len: number; // metres
  label: string | null; // dimension text from the drawing, when it matched
  front: boolean;
  road: number | null; // width of the road in front, metres
}

export interface LayoutPlot {
  no: string;
  block: string | null;
  polygon: XY[]; // CCW, metres, local frame (+y = drawing up)
  areaSqm: number;
  areaComputedSqm: number;
  areaSource: "statement" | "computed";
  dims: string | null;
  edges: LayoutEdge[];
  facing: Facing | null;
  facingSource: "statement" | "computed" | null;
  roadWidthM: number | null;
  corner: boolean;
  type: string;
  plc: PlcItem[];
  label: [number, number, number]; // x, y, inscribed radius
  bbox: [number, number, number, number];
  match: string;
}

export interface LayoutArea {
  outer: XY[];
  holes: XY[][];
}

export interface Layout {
  schemaVersion: 1;
  generatedAt: string;
  source: { file: string; sha256: string; kind: string; unitToM: number; unitSource: string; origin: XY; roads: string };
  northAngleDeg: number;
  bounds: [number, number, number, number];
  boundary: XY[];
  roads: LayoutArea[];
  roadLabels: { text: string; x: number; y: number; rot: number }[];
  parks: (LayoutArea & { id: string; name: string })[];
  amenities: (LayoutArea & { id: string; name: string; kind: string })[];
  blocks: { name: string; plots: number }[];
  plots: LayoutPlot[];
}

// ---------------------------------------------------------------- status

export const STATUSES = ["available", "reserved", "booked", "sold", "blocked"] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_META: Record<Status, { label: string; color: string }> = {
  available: { label: "Available", color: "#22c55e" },
  reserved: { label: "On hold", color: "#f59e0b" },
  booked: { label: "Booked", color: "#3b82f6" },
  sold: { label: "Sold", color: "#ef4444" },
  blocked: { label: "Not for sale", color: "#6b7280" },
};

// ---------------------------------------------------------------- facing

export const FACINGS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
export type Facing = (typeof FACINGS)[number];

export const FACING_LABEL: Record<Facing, string> = {
  N: "North",
  NE: "North-East",
  E: "East",
  SE: "South-East",
  S: "South",
  SW: "South-West",
  W: "West",
  NW: "North-West",
};

// ---------------------------------------------------------------- units

export interface AreaUnit {
  id: string;
  label: string;
  sqm: number; // square metres per unit
}

export const AREA_UNITS: AreaUnit[] = [
  { id: "sqyd", label: "sq yd", sqm: 0.83612736 },
  { id: "sqft", label: "sq ft", sqm: 0.09290304 },
  { id: "sqm", label: "sq m", sqm: 1 },
  { id: "acre", label: "acre", sqm: 4046.8564224 },
];

export type LengthUnit = "ft" | "m";

export function areaUnit(id: string): AreaUnit {
  return AREA_UNITS.find((u) => u.id === id) ?? AREA_UNITS[0];
}

export function convertArea(sqm: number, unitId: string): number {
  return sqm / areaUnit(unitId).sqm;
}

export function formatArea(sqm: number, unitId: string): string {
  const u = areaUnit(unitId);
  const v = sqm / u.sqm;
  const digits = u.id === "acre" ? 3 : 2;
  return `${v.toLocaleString("en-IN", { maximumFractionDigits: digits, minimumFractionDigits: u.id === "acre" ? 3 : 0 })} ${u.label}`;
}

/** 7.62 -> 25'  ·  7.7724 -> 25'-6"  (nearest inch). */
export function formatFeetInches(metres: number): string {
  const totalIn = Math.round(metres / 0.0254);
  const ft = Math.floor(totalIn / 12);
  const inch = totalIn - ft * 12;
  return inch === 0 ? `${ft}'` : `${ft}'-${inch}"`;
}

export function formatLength(metres: number, unit: LengthUnit): string {
  return unit === "ft" ? formatFeetInches(metres) : `${metres.toFixed(2)} m`;
}

/** Road width for chips like "30 ft road": whole feet, or metres to 0.5. */
export function formatRoadWidth(metres: number, unit: LengthUnit): string {
  return unit === "ft" ? `${Math.round(metres / 0.3048)} ft` : `${(Math.round(metres * 2) / 2).toString()} m`;
}

// ---------------------------------------------------------------- money

const INR = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export function formatINR(amount: number): string {
  return INR.format(Math.round(amount));
}

/** ₹45.6 L / ₹1.25 Cr — how Indian buyers read prices. */
export function formatINRShort(amount: number): string {
  const abs = Math.abs(amount);
  if (abs >= 1e7) return `₹${trimZeros((amount / 1e7).toFixed(2))} Cr`;
  if (abs >= 1e5) return `₹${trimZeros((amount / 1e5).toFixed(2))} L`;
  return formatINR(amount);
}

function trimZeros(s: string): string {
  return s.replace(/\.?0+$/, "");
}

// ---------------------------------------------------------------- pricing

export interface PlcItem {
  label: string;
  pct: number;
}

export function plcTotalPct(plc: PlcItem[]): number {
  return plc.reduce((sum, p) => sum + p.pct, 0);
}

/** Base price = area (in the rate's unit) × rate; PLC percentages add on the base. */
export function plotPrice(areaSqm: number, ratePerUnit: number, rateUnitId: string, plc: PlcItem[] = []) {
  const base = convertArea(areaSqm, rateUnitId) * ratePerUnit;
  const plcAmount = (base * plcTotalPct(plc)) / 100;
  return { base, plcAmount, total: base + plcAmount };
}

/** Monthly instalment for a reducing-balance loan. */
export function emi(principal: number, annualRatePct: number, years: number): number {
  const n = Math.round(years * 12);
  if (principal <= 0 || n <= 0) return 0;
  const r = annualRatePct / 12 / 100;
  if (r === 0) return principal / n;
  const f = Math.pow(1 + r, n);
  return (principal * r * f) / (f - 1);
}

// ---------------------------------------------------------------- contact

/** "+91 98765-43210", "098765 43210", "9876543210" -> "+919876543210"; null if not an Indian mobile. */
export function normalizeIndianMobile(input: string): string | null {
  let d = input.replace(/[^\d+]/g, "");
  if (d.startsWith("+91")) d = d.slice(3);
  else if (d.startsWith("+")) return null;
  else if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? `+91${d}` : null;
}

export function whatsappLink(phoneE164: string, message: string): string {
  return `https://wa.me/${phoneE164.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;
}

// ---------------------------------------------------------------- geometry helpers used by UI

/** Points of an edge, walking the ring from `from` to `to`. */
export function edgePoints(polygon: XY[], edge: Pick<LayoutEdge, "from" | "to">): XY[] {
  const n = polygon.length;
  const out: XY[] = [polygon[edge.from]];
  let i = edge.from;
  do {
    i = (i + 1) % n;
    out.push(polygon[i]);
  } while (i !== edge.to);
  return out;
}

export function pointInPolygon(x: number, y: number, poly: XY[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
