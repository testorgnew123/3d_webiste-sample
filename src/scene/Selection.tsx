"use client";

import { Html, Line, Text } from "@react-three/drei";
import { useMemo } from "react";

import { useShowroom } from "@/components/showroom/store";
import { edgePoints, formatArea, formatLength, type Layout } from "@/lib/domain";

import { H } from "./build";
import { LABEL_FONT } from "./Labels";

/** Highlight ring, edge dimensions and a floating tag for the selected plot. */
export function Selection({ layout, accent }: { layout: Layout; accent: string }) {
  const selected = useShowroom((s) => s.selected);
  const lengthUnit = useShowroom((s) => s.lengthUnit);
  const areaUnit = useShowroom((s) => s.areaUnit);
  const flatView = useShowroom((s) => s.view === "2d");
  const plot = useMemo(() => layout.plots.find((p) => p.no === selected) ?? null, [layout, selected]);

  const edges = useMemo(() => {
    if (!plot) return [];
    return plot.edges.map((e, i) => {
      const pts = edgePoints(plot.polygon, e);
      const [ax, ay] = pts[0];
      const [bx, by] = pts[pts.length - 1];
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const nx = (by - ay) / len;
      const ny = -(bx - ax) / len; // outward for CCW rings
      const mid = pts[Math.floor((pts.length - 1) / 2)];
      const m = pts.length === 2 ? [(ax + bx) / 2, (ay + by) / 2] : mid;
      let angle = Math.atan2(by - ay, bx - ax);
      if (angle > Math.PI / 2 || angle < -Math.PI / 2) angle += Math.PI; // keep text upright
      const size = Math.min(Math.max(e.len * 0.13, 0.8), 1.6);
      // Road-facing sides are labelled out on the road; other sides just inside the plot,
      // so labels never land on a neighbour.
      const off = e.front ? size * 1.1 : -size * 0.85;
      const text = lengthUnit === "ft" && e.label ? e.label : formatLength(e.len, lengthUnit);
      return { key: i, front: e.front, text, size, angle, x: m[0] + nx * off, y: m[1] + ny * off, nx, ny };
    });
  }, [plot, lengthUnit]);

  if (!plot) return null;
  const ring = [...plot.polygon, plot.polygon[0]].map(([x, y]) => [x, H.plot + 0.04, -y] as [number, number, number]);

  return (
    <group>
      <Line points={ring} color={accent} lineWidth={3} dashed dashSize={0.9} gapSize={0.45} />
      {edges.map((e) => (
        <group key={e.key} position={[e.x, H.label + 0.02, -e.y]} rotation={[-Math.PI / 2, 0, e.angle]}>
          <Text
            font={LABEL_FONT}
            fontSize={e.size}
            color={e.front ? accent : "#1f2937"}
            outlineWidth={e.size * 0.08}
            outlineColor="#ffffff"
            anchorX="center"
            anchorY="middle"
          >
            {e.text}
          </Text>
          {e.front && (
            <Text font={LABEL_FONT} fontSize={e.size * 0.55} color={accent} outlineWidth={e.size * 0.05} outlineColor="#ffffff" anchorX="center" anchorY="top" position={[0, -e.size * 0.6, 0]} letterSpacing={0.1}>
              FRONT
            </Text>
          )}
        </group>
      ))}
      {!flatView && (
        <Html position={[plot.label[0], H.plot + 4, -plot.label[1]]} center zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
          <div className="pointer-events-none select-none whitespace-nowrap rounded-xl bg-white/95 px-3 py-1.5 text-center shadow-lg ring-1 ring-black/5">
            <div className="text-sm font-semibold text-slate-900">Plot {plot.no}</div>
            <div className="text-xs font-medium" style={{ color: accent }}>
              {formatArea(plot.areaSqm, areaUnit)}
            </div>
          </div>
        </Html>
      )}
    </group>
  );
}
