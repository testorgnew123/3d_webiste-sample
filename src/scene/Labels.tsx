"use client";

import { Text as DreiText } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { BatchedText, Text } from "troika-three-text";

import { areaBuckets, matches } from "@/components/showroom/filtering";
import { useShowroom } from "@/components/showroom/store";
import type { Layout } from "@/lib/domain";

import { H } from "./build";
import { SCENE } from "./palette";

export const LABEL_FONT = "/fonts/inter-latin-600-normal.woff";

const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const ray = new THREE.Ray();
const hit = new THREE.Vector3();

/** All plot numbers in a single draw call. */
export function PlotLabels({ layout }: { layout: Layout }) {
  const invalidate = useThree((s) => s.invalidate);
  const { batch, texts, median } = useMemo(() => {
    const batch = new BatchedText();
    const texts: Text[] = [];
    const sizes: number[] = [];
    for (const p of layout.plots) {
      const [x, y, r] = p.label;
      const chars = Math.max(p.no.length, 1);
      const size = Math.min(Math.max(Math.min(r * 0.75, (1.7 * r) / (0.62 * chars)), 0.5), 3.2);
      const t = new Text();
      t.text = p.no;
      t.font = LABEL_FONT;
      t.fontSize = size;
      t.anchorX = "center";
      t.anchorY = "middle";
      t.color = SCENE.label;
      t.position.set(x, H.label, -y);
      t.rotation.x = -Math.PI / 2;
      t.updateMatrix();
      batch.addText(t);
      texts.push(t);
      sizes.push(size);
    }
    sizes.sort((a, b) => a - b);
    return { batch, texts, median: sizes[Math.floor(sizes.length / 2)] ?? 1 };
  }, [layout]);

  useEffect(() => {
    const buckets = areaBuckets(layout.plots);
    let lastFilters: unknown = null;
    let lastSales: unknown = null;
    const recolor = () => {
      const s = useShowroom.getState();
      if (s.filters === lastFilters && s.sales === lastSales) return;
      lastFilters = s.filters;
      lastSales = s.sales;
      layout.plots.forEach((p, i) => {
        texts[i].color = matches(p, s.sales[p.no], s.filters, buckets) ? SCENE.label : SCENE.labelDim;
      });
      batch.sync(() => invalidate());
    };
    recolor();
    const unsub = useShowroom.subscribe(recolor);
    return () => {
      unsub();
    };
  }, [batch, texts, layout, invalidate]);

  useEffect(() => () => batch.dispose(), [batch]);

  // Level of detail: hide numbers once they would render smaller than ~6 px.
  useFrame(({ camera, size }) => {
    const cam = camera as THREE.PerspectiveCamera;
    ray.origin.copy(cam.position);
    cam.getWorldDirection(ray.direction);
    const dist = ray.intersectPlane(ground, hit) ? cam.position.distanceTo(hit) : cam.position.y;
    const pxPerMetre = size.height / (2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
    const show = pxPerMetre * median > (batch.visible ? 5 : 6.5);
    if (show !== batch.visible) {
      // eslint-disable-next-line react-hooks/immutability -- three.js scene-graph node, not React state
      batch.visible = show;
      invalidate();
    }
  });

  return <primitive object={batch} />;
}

export function RoadLabels({ layout }: { layout: Layout }) {
  return (
    <group>
      {layout.roadLabels.map((l, i) => {
        let rot = (l.rot * Math.PI) / 180;
        if (l.rot > 90 && l.rot <= 270) rot -= Math.PI; // keep text upright
        return (
          <DreiText
            key={i}
            font={LABEL_FONT}
            fontSize={2.2}
            letterSpacing={0.12}
            color="#f1f2f4"
            fillOpacity={0.9}
            anchorX="center"
            anchorY="middle"
            position={[l.x, H.road + 0.03, -l.y]}
            rotation={[-Math.PI / 2, 0, rot]}
          >
            {l.text}
          </DreiText>
        );
      })}
    </group>
  );
}
