// SVG drawings of plots, shared by the plot panel (client), OG images and the
// no-WebGL fallback. Pure string output; all text is escaped.

import { edgePoints, formatLength, type Layout, type LayoutPlot, type LengthUnit, type XY } from "./domain";

export function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

interface Frame {
  sx: (x: number) => number;
  sy: (y: number) => number;
}

function frame(points: XY[], width: number, height: number, pad: number): Frame {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [minx, maxx, miny, maxy] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = Math.min((width - pad * 2) / (maxx - minx || 1), (height - pad * 2) / (maxy - miny || 1));
  const ox = (width - (maxx - minx) * k) / 2;
  const oy = (height - (maxy - miny) * k) / 2;
  return { sx: (x) => ox + (x - minx) * k, sy: (y) => height - (oy + (y - miny) * k) };
}

export interface PlotSvgOptions {
  width?: number;
  height?: number;
  unit: LengthUnit;
  accent: string;
  northAngleDeg?: number;
  fontFamily?: string;
}

/** One plot with every side measured; road-facing sides are highlighted. */
export function plotSvg(plot: LayoutPlot, o: PlotSvgOptions): string {
  const W = o.width ?? 320;
  const Hh = o.height ?? 220;
  const f = frame(plot.polygon, W, Hh, 44);
  const font = o.fontFamily ?? "ui-sans-serif, system-ui, sans-serif";
  const pts = plot.polygon.map(([x, y]) => `${f.sx(x).toFixed(1)},${f.sy(y).toFixed(1)}`).join(" ");
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${Hh}" width="${W}" height="${Hh}" font-family="${escapeXml(font)}">`,
    `<polygon points="${pts}" fill="${o.accent}" fill-opacity="0.08" stroke="#334155" stroke-width="1.5" stroke-linejoin="round"/>`,
  ];
  for (const e of plot.edges) {
    const ep = edgePoints(plot.polygon, e);
    const path = ep.map(([x, y], i) => `${i ? "L" : "M"}${f.sx(x).toFixed(1)} ${f.sy(y).toFixed(1)}`).join(" ");
    if (e.front) parts.push(`<path d="${path}" fill="none" stroke="${o.accent}" stroke-width="4" stroke-linecap="round"/>`);
    const [ax, ay] = ep[0];
    const [bx, by] = ep[ep.length - 1];
    const sax = f.sx(ax), say = f.sy(ay), sbx = f.sx(bx), sby = f.sy(by);
    const len = Math.hypot(sbx - sax, sby - say) || 1;
    // outward normal in screen space (screen y is flipped, so CCW becomes CW: outward = left normal)
    const nx = (sby - say) / len;
    const ny = -(sbx - sax) / len;
    const mx = (sax + sbx) / 2 - nx * 14;
    const my = (say + sby) / 2 - ny * 14;
    let angle = (Math.atan2(sby - say, sbx - sax) * 180) / Math.PI;
    if (angle > 90 || angle < -90) angle += 180;
    const label = o.unit === "ft" && e.label ? e.label : formatLength(e.len, o.unit);
    parts.push(
      `<text x="${mx.toFixed(1)}" y="${my.toFixed(1)}" transform="rotate(${angle.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)})" text-anchor="middle" dominant-baseline="middle" font-size="12" font-weight="600" fill="${e.front ? o.accent : "#334155"}">${escapeXml(label)}${e.front ? " · FRONT" : ""}</text>`,
    );
  }
  const [lx, ly] = plot.label;
  parts.push(`<text x="${f.sx(lx).toFixed(1)}" y="${f.sy(ly).toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-size="15" font-weight="700" fill="#0f172a">${escapeXml(plot.no)}</text>`);
  parts.push(northArrow(W - 20, 22, o.northAngleDeg ?? 0));
  parts.push("</svg>");
  return parts.join("");
}

function northArrow(cx: number, cy: number, northAngleDeg: number): string {
  return `<g transform="rotate(${northAngleDeg} ${cx} ${cy})"><path d="M${cx} ${cy - 11} L${cx + 5} ${cy + 6} L${cx} ${cy + 3} L${cx - 5} ${cy + 6} Z" fill="#334155"/><text x="${cx}" y="${cy - 14}" text-anchor="middle" font-size="9" font-weight="700" fill="#334155">N</text></g>`;
}

export interface SitePlanOptions {
  width?: number;
  height?: number;
  highlight?: string; // plot no
  accent: string;
  fills?: Record<string, string>; // plot no -> fill colour
  labels?: boolean;
}

/** Whole master plan (OG images, fallback, loading screen). */
export function siteSvg(layout: Layout, o: SitePlanOptions): string {
  const W = o.width ?? 1200;
  const Hh = o.height ?? 630;
  const f = frame(layout.boundary, W, Hh, 24);
  const poly = (ring: XY[]) => ring.map(([x, y]) => `${f.sx(x).toFixed(1)},${f.sy(y).toFixed(1)}`).join(" ");
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${Hh}" width="${W}" height="${Hh}">`,
    `<polygon points="${poly(layout.boundary)}" fill="#ece3d0" stroke="#b8a88a" stroke-width="2"/>`,
    ...layout.roads.map((r) => `<polygon points="${poly(r.outer)}" fill="#5b6068"/>` + r.holes.map((h) => `<polygon points="${poly(h)}" fill="#ece3d0"/>`).join("")),
    ...layout.parks.map((p) => `<polygon points="${poly(p.outer)}" fill="#93c47d"/>`),
    ...layout.amenities.map((a) => `<polygon points="${poly(a.outer)}" fill="#d9cdb4"/>`),
  ];
  for (const p of layout.plots) {
    const hi = p.no === o.highlight;
    const fill = hi ? o.accent : (o.fills?.[p.no] ?? "#efe6d6");
    parts.push(`<polygon data-no="${escapeXml(p.no)}" points="${poly(p.polygon)}" fill="${fill}" stroke="${hi ? "#0f172a" : "#8a7a64"}" stroke-width="${hi ? 2.5 : 0.6}"/>`);
  }
  if (o.labels) {
    for (const p of layout.plots) {
      const size = Math.max(Math.min(p.label[2] * 2, 11), 6);
      parts.push(`<text x="${f.sx(p.label[0]).toFixed(1)}" y="${f.sy(p.label[1]).toFixed(1)}" font-size="${size.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" fill="#3f3527" font-family="ui-sans-serif, system-ui, sans-serif" pointer-events="none">${escapeXml(p.no)}</text>`);
    }
  }
  parts.push("</svg>");
  return parts.join("");
}
