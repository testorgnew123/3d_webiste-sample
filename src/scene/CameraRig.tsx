"use client";

import { CameraControls } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import CameraControlsImpl from "camera-controls";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

import { useShowroom } from "@/components/showroom/store";
import type { Layout } from "@/lib/domain";

import { compassListeners, sceneApi, type CameraPose } from "./api";
import { H, siteSphere } from "./build";

const { ACTION } = CameraControlsImpl;
const DEG = Math.PI / 180;
const POLAR_3D = 50 * DEG;
const POLAR_2D = 0.0001;
const MAX_POLAR = 75 * DEG;

/** Width of UI that covers the canvas when a plot is open: side panel on wide screens, bottom sheet on narrow. */
function panelInset() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  return w >= 1024 ? { right: Math.min(420, w * 0.34), bottom: 0, w, h } : { right: 0, bottom: h * 0.5, w, h };
}

/**
 * Keep depth precision and fog proportional to zoom. Layers are only centimetres apart,
 * so a fixed 1 m near plane loses the depth test once a phone fits the site from ~1.5 km.
 */
function fitDepthAndFog(scene: THREE.Scene, camera: THREE.PerspectiveCamera, distance: number, siteRadius: number) {
  const near = THREE.MathUtils.clamp(distance / 40, 0.5, 60);
  const far = distance * 12 + siteRadius * 12;
  if (Math.abs(camera.near - near) > near * 0.05 || Math.abs(camera.far - far) > far * 0.05) {
    camera.near = near;
    camera.far = far;
    camera.updateProjectionMatrix();
  }
  const fog = scene.fog as THREE.Fog | null;
  if (!fog) return;
  fog.near = distance * 2 + siteRadius;
  fog.far = distance * 6 + siteRadius * 4;
}

export function CameraRig({ layout }: { layout: Layout }) {
  const ref = useRef<CameraControlsImpl>(null);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const scene = useThree((s) => s.scene);
  const site = useMemo(() => siteSphere(layout), [layout]);
  const northAz = -layout.northAngleDeg * DEG; // azimuth that puts true north at the top of the screen

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.minDistance = 6;
    c.maxDistance = site.radius * 5;
    c.maxPolarAngle = MAX_POLAR;
    c.dollyToCursor = true;
    c.smoothTime = 0.35;
    c.draggingSmoothTime = 0.1;
    c.restThreshold = 0.005;
    c.mouseButtons.left = ACTION.TRUCK;
    c.mouseButtons.right = ACTION.ROTATE;
    c.mouseButtons.wheel = ACTION.DOLLY;
    c.touches.one = ACTION.TOUCH_TRUCK;
    c.touches.two = ACTION.TOUCH_DOLLY_ROTATE;
    c.touches.three = ACTION.TOUCH_ROTATE;
    c.verticalDragToForward = true; // dragging moves across the ground like a map
    const b = new THREE.Box3(
      new THREE.Vector3(site.center.x - site.radius * 1.6, -1, site.center.z - site.radius * 1.6),
      new THREE.Vector3(site.center.x + site.radius * 1.6, 1, site.center.z + site.radius * 1.6),
    );
    c.setBoundary(b);

    const emitCompass = () => {
      const deg = ((c.azimuthAngle - northAz) * 180) / Math.PI;
      compassListeners.forEach((fn) => fn(deg));
      fitDepthAndFog(scene, camera, c.distance, site.radius);
    };
    c.addEventListener("update", emitCompass);

    const lookAt = (target: THREE.Vector3, azimuth: number, polar: number, distance: number, animate: boolean) => {
      const p = new THREE.Vector3().setFromSphericalCoords(distance, polar, azimuth).add(target);
      return c.setLookAt(p.x, p.y, p.z, target.x, target.y, target.z, animate);
    };
    const is2D = () => useShowroom.getState().view === "2d";

    /** Distance that fits the site's footprint on screen, given aspect ratio and tilt. */
    const fitSite = (azimuth: number, polar: number) => {
      const [x0, y0, x1, y1] = layout.bounds;
      const rotated = Math.abs(Math.sin(azimuth)) > 0.05;
      const diag = Math.hypot(x1 - x0, y1 - y0);
      const w = rotated ? diag : x1 - x0;
      const d = rotated ? diag : y1 - y0;
      const vfov = camera.fov * DEG;
      const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
      const chrome = Math.min(0.4, 200 / window.innerHeight); // top bar + legend + dock
      const byWidth = w / 2 / Math.tan(hfov / 2);
      const byDepth = (d * Math.cos(polar)) / 2 / Math.tan(vfov / 2) / (1 - chrome);
      return Math.max(byWidth, byDepth) * 1.15; // margin for perspective
    };

    const api = {
      home(animate = true) {
        const az = is2D() ? northAz : 0;
        const polar = is2D() ? POLAR_2D : camera.aspect < 0.8 ? 36 * DEG : POLAR_3D; // steeper on portrait phones
        void c.setFocalOffset(0, 0, 0, animate);
        void lookAt(site.center, az, polar, fitSite(az, polar), animate);
      },
      flyToPlot(no: string) {
        const plot = layout.plots.find((p) => p.no === no);
        if (!plot) return;
        const [x0, y0, x1, y1] = plot.bbox;
        const target = new THREE.Vector3(plot.label[0], H.plot, -plot.label[1]);
        const radius = Math.max(Math.hypot(x1 - x0, y1 - y0) * 1.25, 14);
        const distance = c.getDistanceToFitSphere(radius);
        const polar = is2D() ? POLAR_2D : THREE.MathUtils.clamp(c.polarAngle, 35 * DEG, 58 * DEG);
        const inset = panelInset();
        const visH = 2 * distance * Math.tan((camera.fov * DEG) / 2);
        const visW = visH * (inset.w / inset.h);
        // camera-controls treats +y as screen-down, so a positive y lifts the plot above the bottom sheet.
        void c.setFocalOffset((inset.right / 2 / inset.w) * visW, (inset.bottom / 2 / inset.h) * visH, 0, true);
        void lookAt(target, c.azimuthAngle, polar, distance, true);
      },
      clearFocus() {
        void c.setFocalOffset(0, 0, 0, true);
      },
      async setMode(mode: "3d" | "2d") {
        if (mode === "2d") {
          c.mouseButtons.right = ACTION.NONE;
          c.touches.two = ACTION.TOUCH_DOLLY_TRUCK;
          c.touches.three = ACTION.TOUCH_TRUCK;
          await c.rotateTo(northAz, POLAR_2D, true);
          c.minPolarAngle = 0;
          c.maxPolarAngle = POLAR_2D;
          c.minAzimuthAngle = northAz;
          c.maxAzimuthAngle = northAz;
        } else {
          c.minPolarAngle = 0;
          c.maxPolarAngle = MAX_POLAR;
          c.minAzimuthAngle = -Infinity;
          c.maxAzimuthAngle = Infinity;
          c.mouseButtons.right = ACTION.ROTATE;
          c.touches.two = ACTION.TOUCH_DOLLY_ROTATE;
          c.touches.three = ACTION.TOUCH_ROTATE;
          await c.rotateTo(c.azimuthAngle, POLAR_3D, true);
        }
      },
      async flyTo(pose: CameraPose) {
        const target = new THREE.Vector3(pose.target[0], 0, -pose.target[1]);
        const az = is2D() ? northAz : (pose.azimuthDeg ?? (c.azimuthAngle * 180) / Math.PI) * DEG;
        const polar = is2D() ? POLAR_2D : (pose.polarDeg ?? 55) * DEG;
        void c.setFocalOffset(0, 0, 0, true);
        await lookAt(target, az, polar, pose.distance ?? 70, true);
      },
      zoom(factor: number) {
        void c.dollyTo(THREE.MathUtils.clamp(c.distance * factor, c.minDistance, c.maxDistance), true);
      },
      northUp() {
        void c.rotateAzimuthTo(northAz, true);
      },
      capture(): CameraPose {
        const t = c.getTarget(new THREE.Vector3());
        return {
          target: [Number(t.x.toFixed(2)), Number((-t.z).toFixed(2))],
          azimuthDeg: Number(((c.azimuthAngle * 180) / Math.PI).toFixed(1)),
          polarDeg: Number(((c.polarAngle * 180) / Math.PI).toFixed(1)),
          distance: Number(c.distance.toFixed(1)),
        };
      },
    };
    sceneApi.current = api;

    // Opening shot: from high and far, settle into the overview.
    // Opening shot, then whatever state the UI is already in (deep links can select
    // a plot or switch to 2D before the canvas has mounted).
    void lookAt(site.center, 0, 15 * DEG, c.getDistanceToFitSphere(site.radius) * 1.8, false);
    const initial = useShowroom.getState();
    if (initial.view === "2d") void api.setMode("2d").then(() => (initial.selected ? api.flyToPlot(initial.selected) : api.home(true)));
    else if (initial.selected) api.flyToPlot(initial.selected);
    else api.home(true);
    emitCompass();

    return () => {
      c.removeEventListener("update", emitCompass);
      if (sceneApi.current === api) sceneApi.current = null;
    };
  }, [layout, site, northAz, camera, scene]);

  return <CameraControls ref={ref} makeDefault />;
}
