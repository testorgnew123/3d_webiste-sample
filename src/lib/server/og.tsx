import "server-only";

import type { ReactNode } from "react";

import { siteSvg } from "@/lib/plan-svg";

import { layout } from "./layout";

export const OG_SIZE = { width: 1200, height: 630 };

export function planDataUri(accent: string, highlight?: string): string {
  const svg = siteSvg(layout, { width: 760, height: 550, accent, highlight });
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

/** Shared OG card: text column on the left, master plan on the right. */
export function OgCard({ accent, kicker, title, lines, plan }: { accent: string; kicker: string; title: string; lines: string[]; plan: string }): ReactNode {
  return (
    <div style={{ display: "flex", width: "100%", height: "100%", background: "#eceee8", padding: 40, gap: 28 }}>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 360 }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 22, letterSpacing: 2, color: accent, fontWeight: 700 }}>{kicker}</div>
          <div style={{ fontSize: 54, fontWeight: 700, color: "#0f172a", lineHeight: 1.05, marginTop: 14 }}>{title}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {lines.map((l) => (
            <div key={l} style={{ fontSize: 26, color: "#334155" }}>
              {l}
            </div>
          ))}
        </div>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- rendered by next/og, not the browser */}
      <img src={plan} width={760} height={550} alt="" style={{ borderRadius: 24 }} />
    </div>
  );
}
