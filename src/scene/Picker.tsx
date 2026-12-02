"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";

import { useShowroom } from "@/components/showroom/store";
import { pointInPolygon, type Layout } from "@/lib/domain";

import { H } from "./build";

const TAP_PX = 6;

/** Exact picking: ray -> plot-top plane -> bbox prefilter -> point in polygon. Same in 2D and 3D. */
export function makePicker(layout: Layout) {
  const plots = layout.plots;
  return (x: number, y: number): string | null => {
    for (const p of plots) {
      const [x0, y0, x1, y1] = p.bbox;
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      if (pointInPolygon(x, y, p.polygon)) return p.no;
    }
    return null;
  };
}

export function Picker({ layout }: { layout: Layout }) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const pick = useMemo(() => makePicker(layout), [layout]);

  useEffect(() => {
    const el = gl.domElement;
    const raycaster = new THREE.Raycaster();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -H.plot);
    const hit = new THREE.Vector3();
    const ndc = new THREE.Vector2();
    let down: { x: number; y: number; id: number } | null = null;
    let dragging = false;
    let frame = 0;

    const at = (clientX: number, clientY: number) => {
      const r = el.getBoundingClientRect();
      ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      return raycaster.ray.intersectPlane(plane, hit) ? pick(hit.x, -hit.z) : null;
    };

    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY, id: e.pointerId };
      dragging = false;
    };
    const onMove = (e: PointerEvent) => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > TAP_PX) dragging = true;
      if (e.pointerType !== "mouse" || down) {
        if (useShowroom.getState().hovered) useShowroom.setState({ hovered: null, pointer: null });
        return;
      }
      cancelAnimationFrame(frame);
      const { clientX, clientY } = e;
      frame = requestAnimationFrame(() => {
        const no = at(clientX, clientY);
        const s = useShowroom.getState();
        if (no !== s.hovered || no) useShowroom.setState({ hovered: no, pointer: no ? { x: clientX, y: clientY } : null });
        el.style.cursor = no ? "pointer" : "";
      });
    };
    const onUp = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      const tap = !dragging && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= TAP_PX && e.button === 0;
      down = null;
      if (!tap) return;
      useShowroom.getState().select(at(e.clientX, e.clientY));
    };
    const onLeave = () => {
      cancelAnimationFrame(frame);
      useShowroom.setState({ hovered: null, pointer: null });
      el.style.cursor = "";
    };

    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointerleave", onLeave);

    // Test hook (dev / E2E builds only): where a plot's label point lands on screen.
    const testHook = process.env.NODE_ENV === "development" || process.env.NEXT_PUBLIC_E2E === "1";
    if (testHook) {
      (window as unknown as { __plotScreen?: (no: string) => { x: number; y: number } | null }).__plotScreen = (no: string) => {
        const p = layout.plots.find((q) => q.no === no);
        if (!p) return null;
        const v = new THREE.Vector3(p.label[0], H.plot, -p.label[1]).project(camera);
        const r = el.getBoundingClientRect();
        return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
      };
    }
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, [gl, camera, pick, layout]);

  return null;
}
