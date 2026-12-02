"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";

import { areaBuckets, effective, matches } from "@/components/showroom/filtering";
import { useShowroom, type ShowroomState } from "@/components/showroom/store";
import type { Layout } from "@/lib/domain";

import { buildPlots } from "./build";
import { BLOCK_FILL, dimColor, SCENE, STATUS_FILL, tmpColor, white } from "./palette";

export function PlotLayer({ layout, accent }: { layout: Layout; accent: string }) {
  const invalidate = useThree((s) => s.invalidate);
  const mesh = useMemo(() => buildPlots(layout.plots), [layout]);
  const buckets = useMemo(() => areaBuckets(layout.plots), [layout]);
  const blockIndex = useMemo(() => new Map(layout.blocks.map((b, i) => [b.name, i])), [layout]);
  const accentColor = useMemo(() => new THREE.Color(accent), [accent]);

  useEffect(() => {
    const colors = mesh.geometry.attributes.color as THREE.BufferAttribute;
    const arr = colors.array as Float32Array;
    const statusColors = Object.fromEntries(Object.entries(STATUS_FILL).map(([k, v]) => [k, new THREE.Color(v)]));
    const blockColors = BLOCK_FILL.map((c) => new THREE.Color(c));

    const paint = (s: ShowroomState) => {
      layout.plots.forEach((p, i) => {
        const sale = s.sales[p.no];
        const e = effective(p, sale);
        if (s.colorBy === "block") tmpColor.copy(blockColors[(blockIndex.get(e.block) ?? 0) % blockColors.length]);
        else tmpColor.copy(statusColors[e.status]);
        if (!matches(p, sale, s.filters, buckets)) tmpColor.lerp(dimColor, 0.8);
        if (p.no === s.selected) tmpColor.lerp(white, 0.55).lerp(accentColor, 0.25);
        else if (p.no === s.hovered) tmpColor.lerp(white, 0.35);
        const [start, count] = mesh.ranges[i];
        for (let v = start; v < start + count; v++) {
          const k = mesh.shade[v];
          arr[v * 3] = tmpColor.r * k;
          arr[v * 3 + 1] = tmpColor.g * k;
          arr[v * 3 + 2] = tmpColor.b * k;
        }
      });
      // eslint-disable-next-line react-hooks/immutability -- GPU buffer flag on a three.js attribute, not React state
      colors.needsUpdate = true;
      invalidate();
    };

    paint(useShowroom.getState());
    return useShowroom.subscribe((s, prev) => {
      if (s.sales !== prev.sales || s.filters !== prev.filters || s.colorBy !== prev.colorBy || s.selected !== prev.selected || s.hovered !== prev.hovered) paint(s);
    });
  }, [mesh, layout, buckets, blockIndex, accentColor, invalidate]);

  useEffect(() => () => {
    mesh.geometry.dispose();
    mesh.outline.dispose();
  }, [mesh]);

  return (
    <group>
      <mesh geometry={mesh.geometry}>
        <meshLambertMaterial vertexColors />
      </mesh>
      <lineSegments geometry={mesh.outline}>
        <lineBasicMaterial color={SCENE.outline} transparent opacity={0.5} />
      </lineSegments>
    </group>
  );
}
