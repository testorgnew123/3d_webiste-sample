"use client";

import { PerformanceMonitor } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";

import { useShowroom } from "@/components/showroom/store";
import type { Layout, XY } from "@/lib/domain";

import { sceneApi } from "./api";
import { siteSphere } from "./build";
import { CameraRig } from "./CameraRig";
import { Features } from "./Features";
import { PlotLabels, RoadLabels } from "./Labels";
import { SCENE } from "./palette";
import { Picker } from "./Picker";
import { PlotLayer } from "./PlotLayer";
import { Selection } from "./Selection";

/** Keeps the camera in step with selection and view mode, and reports readiness. */
function Director({ onReady }: { onReady: () => void }) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    // Two frames means the first draw has landed. Background tabs pause rAF, so a
    // timer backs it up and the loader can never get stuck.
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(onReady);
    });
    const timer = setTimeout(onReady, 2500);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [onReady]);

  useEffect(() => {
    const unsub = useShowroom.subscribe((s, prev) => {
      if (s.selected !== prev.selected) {
        if (s.selected) sceneApi.current?.flyToPlot(s.selected);
        else sceneApi.current?.clearFocus();
      }
      if (s.view !== prev.view) {
        if (s.view !== "map") void sceneApi.current?.setMode(s.view);
        invalidate();
      }
    });
    return unsub;
  }, [invalidate]);

  useEffect(() => {
    const el = gl.domElement;
    const lost = (e: Event) => {
      e.preventDefault();
      useShowroom.setState({ webglLost: true });
    };
    el.addEventListener("webglcontextlost", lost);
    return () => el.removeEventListener("webglcontextlost", lost);
  }, [gl]);

  return null;
}

export default function Scene({ layout, gates, accent, onReady }: { layout: Layout; gates: XY[]; accent: string; onReady: () => void }) {
  const [dpr, setDpr] = useState(1.5);
  const { radius } = useMemo(() => siteSphere(layout), [layout]);

  return (
    <Canvas
      flat
      frameloop="demand"
      dpr={[1, dpr]}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      camera={{ fov: 35, near: 1, far: radius * 30, position: [0, radius * 2, radius * 2] }}
      onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
      style={{ touchAction: "none" }}
    >
      <PerformanceMonitor onDecline={() => setDpr(1)} onIncline={() => setDpr(1.5)} />
      <fog attach="fog" args={[SCENE.sky, radius * 3, radius * 10]} />
      <hemisphereLight args={["#ffffff", "#c2b394", 1.6]} />
      <directionalLight position={[radius * 0.6, radius * 1.4, radius * 0.4]} intensity={1.4} />
      <Features layout={layout} gates={gates} />
      <PlotLayer layout={layout} accent={accent} />
      <PlotLabels layout={layout} />
      <RoadLabels layout={layout} />
      <Selection layout={layout} accent={accent} />
      <CameraRig layout={layout} />
      <Picker layout={layout} />
      <Director onReady={onReady} />
    </Canvas>
  );
}
