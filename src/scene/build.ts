// Procedural geometry built from the static layout. Layout (x, y) maps to
// three.js (x, 0, -y): +y on the drawing points away from the default camera.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { pointInPolygon, type Layout, type LayoutPlot, type XY } from "@/lib/domain";

/** Fixed layer heights (metres) so flat surfaces never z-fight. */
export const H = { ground: -0.05, site: 0, road: 0.04, park: 0.08, plotBase: 0.04, plot: 0.3, wall: 1.6, label: 0.36 };

export function shapeOf(outer: XY[], holes: XY[][] = []): THREE.Shape {
  const shape = new THREE.Shape(outer.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  return shape;
}

export function flat(outer: XY[], holes: XY[][], h: number): THREE.BufferGeometry {
  const g = new THREE.ShapeGeometry(shapeOf(outer, holes));
  g.rotateX(-Math.PI / 2);
  g.translate(0, h, 0);
  g.deleteAttribute("uv");
  return g;
}

export function prism(outer: XY[], holes: XY[][], base: number, top: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shapeOf(outer, holes), { depth: top - base, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, base, 0);
  g.deleteAttribute("uv");
  return g;
}

export function mergeAll(geoms: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = geoms.map((g) => (g.index ? g.toNonIndexed() : g));
  const merged = mergeGeometries(prepared, false);
  if (!merged) throw new Error("geometry merge failed");
  return merged;
}

// ---------------------------------------------------------------- plots

export interface PlotMesh {
  geometry: THREE.BufferGeometry;
  outline: THREE.BufferGeometry;
  ranges: [number, number][]; // [first vertex, vertex count] per plot (layout order)
  shade: Float32Array; // per-vertex light factor: tops 1, sides darker
}

export function buildPlots(plots: LayoutPlot[]): PlotMesh {
  const geoms: THREE.BufferGeometry[] = [];
  const ranges: [number, number][] = [];
  let offset = 0;
  for (const p of plots) {
    const g = prism(p.polygon, [], H.plotBase, H.plot); // ExtrudeGeometry is already non-indexed
    const count = g.attributes.position.count;
    ranges.push([offset, count]);
    offset += count;
    geoms.push(g);
  }
  const geometry = mergeAll(geoms);
  const normals = geometry.attributes.normal;
  const shade = new Float32Array(offset);
  for (let i = 0; i < offset; i++) shade[i] = normals.getY(i) > 0.5 ? 1 : 0.8;
  geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(offset * 3), 3));
  geometry.computeBoundingSphere();

  const seg: number[] = [];
  const y = H.plot + 0.01;
  for (const p of plots) {
    const poly = p.polygon;
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i];
      const [bx, by] = poly[(i + 1) % poly.length];
      seg.push(ax, y, -ay, bx, y, -by);
    }
  }
  const outline = new THREE.BufferGeometry();
  outline.setAttribute("position", new THREE.Float32BufferAttribute(seg, 3));
  return { geometry, outline, ranges, shade };
}

// ---------------------------------------------------------------- boundary wall

export function buildWall(boundary: XY[], height = H.wall, thickness = 0.25): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < boundary.length; i++) {
    const [ax, ay] = boundary[i];
    const [bx, by] = boundary[(i + 1) % boundary.length];
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 0.2) continue;
    const box = new THREE.BoxGeometry(len + thickness, height, thickness);
    box.rotateY(Math.atan2(by - ay, bx - ax));
    box.translate((ax + bx) / 2, height / 2, -(ay + by) / 2);
    parts.push(box);
  }
  return mergeAll(parts);
}

// ---------------------------------------------------------------- props (instanced)

function colorize(g: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute("uv");
  return g;
}

export function treeGeometry(): THREE.BufferGeometry {
  const trunk = colorize(new THREE.CylinderGeometry(0.12, 0.18, 1.6, 5).translate(0, 0.8, 0), "#7a5a3a");
  const crown = colorize(new THREE.IcosahedronGeometry(1.5, 0).scale(1, 1.15, 1).translate(0, 2.7, 0), "#5f9e4f");
  return mergeAll([trunk, crown]);
}

export function lampGeometry(): THREE.BufferGeometry {
  const pole = colorize(new THREE.CylinderGeometry(0.05, 0.07, 5, 5).translate(0, 2.5, 0), "#4b5563");
  const arm = colorize(new THREE.BoxGeometry(0.9, 0.08, 0.08).translate(0.45, 4.95, 0), "#4b5563");
  const head = colorize(new THREE.BoxGeometry(0.45, 0.12, 0.22).translate(0.85, 4.88, 0), "#fef3c7");
  return mergeAll([pole, arm, head]);
}

export interface Instance {
  x: number; // layout metres
  y: number;
  rot: number; // radians around up axis
  scale: number;
}

/** Deterministic pseudo-random sequence so trees never "jump" between reloads. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

/** Trees along the inside edge of green areas plus a jittered grid in wide parks. */
export function scatterTrees(areas: XY[][], spacing = 7, inset = 1.6): Instance[] {
  const out: Instance[] = [];
  const rand = rng(1234567);
  for (const poly of areas) {
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i];
      const [bx, by] = poly[(i + 1) % poly.length];
      const len = Math.hypot(bx - ax, by - ay);
      const steps = Math.floor(len / spacing);
      const nx = -(by - ay) / len;
      const ny = (bx - ax) / len; // inward (left) normal for CCW rings
      for (let k = 0; k <= steps; k++) {
        const t = (k + 0.5) / (steps + 1);
        const x = ax + (bx - ax) * t + nx * inset;
        const y = ay + (by - ay) * t + ny * inset;
        if (pointInPolygon(x, y, poly)) out.push({ x, y, rot: rand() * Math.PI * 2, scale: 0.8 + rand() * 0.5 });
      }
    }
    const xs = poly.map((p) => p[0]);
    const ys = poly.map((p) => p[1]);
    const [minx, maxx, miny, maxy] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    if (maxx - minx < spacing * 3 || maxy - miny < spacing * 3) continue;
    for (let x = minx + spacing * 1.5; x < maxx - spacing; x += spacing * 1.3) {
      for (let y = miny + spacing * 1.5; y < maxy - spacing; y += spacing * 1.3) {
        const jx = x + (rand() - 0.5) * spacing * 0.8;
        const jy = y + (rand() - 0.5) * spacing * 0.8;
        if (rand() < 0.75 && pointInPolygon(jx, jy, poly)) out.push({ x: jx, y: jy, rot: rand() * Math.PI * 2, scale: 0.8 + rand() * 0.6 });
      }
    }
  }
  return out;
}

/** Street lamps at plot frontages, spaced out, arms reaching over the road. */
export function placeLamps(plots: LayoutPlot[], minGap = 18): Instance[] {
  const out: Instance[] = [];
  for (const p of plots) {
    for (const e of p.edges) {
      if (!e.front || e.len < 3) continue;
      const [ax, ay] = p.polygon[e.from];
      const [bx, by] = p.polygon[e.to];
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const nx = (by - ay) / len;
      const ny = -(bx - ax) / len; // outward normal for CCW rings
      const x = ax + nx * 0.6;
      const y = ay + ny * 0.6;
      if (out.some((o) => Math.hypot(o.x - x, o.y - y) < minGap)) continue;
      out.push({ x, y, rot: Math.atan2(ny, nx), scale: 1 });
    }
  }
  return out;
}

export function instanceMatrices(items: Instance[], baseY: number): THREE.Matrix4[] {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  return items.map((it) => {
    q.setFromAxisAngle(up, it.rot);
    m.compose(new THREE.Vector3(it.x, baseY, -it.y), q, new THREE.Vector3(it.scale, it.scale, it.scale));
    return m.clone();
  });
}

// ---------------------------------------------------------------- amenity buildings

function boxAt(cx: number, cy: number, w: number, d: number, h: number, base: number, color: string) {
  return colorize(new THREE.BoxGeometry(w, h, d).translate(cx, base + h / 2, -cy), color);
}

/** Simple massing per amenity kind, sized to the footprint. */
export function amenityProp(kind: string, outer: XY[]): THREE.BufferGeometry | null {
  const xs = outer.map((p) => p[0]);
  const ys = outer.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const s = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const base = H.park;
  switch (kind) {
    case "club":
      return mergeAll([
        boxAt(cx, cy, s * 0.7, s * 0.5, 5, base, "#f4f0e8"),
        boxAt(cx, cy, s * 0.76, s * 0.56, 0.4, base + 5, "#b9a58a"),
      ]);
    case "temple":
      return mergeAll([
        boxAt(cx, cy, s * 0.45, s * 0.45, 3.5, base, "#f6dfb8"),
        colorize(new THREE.ConeGeometry(s * 0.2, 7, 4).rotateY(Math.PI / 4).translate(cx, base + 3.5 + 3.5, -cy), "#e8a35a"),
      ]);
    case "water": {
      const legs = [-1, 1].flatMap((dx) => [-1, 1].map((dy) => boxAt(cx + dx * 1.6, cy + dy * 1.6, 0.4, 0.4, 12, base, "#c9c2b6")));
      const tank = colorize(new THREE.CylinderGeometry(3.2, 2.6, 4, 16).translate(cx, base + 14, -cy), "#e6e1d8");
      return mergeAll([...legs, tank]);
    }
    default:
      return boxAt(cx, cy, s * 0.5, s * 0.5, 4, base, "#efe9df");
  }
}

/** Entrance arch aligned with the nearest boundary edge. */
export function gateGeometry(at: XY, boundary: XY[]): THREE.BufferGeometry {
  let best = { d: Infinity, angle: 0 };
  for (let i = 0; i < boundary.length; i++) {
    const [ax, ay] = boundary[i];
    const [bx, by] = boundary[(i + 1) % boundary.length];
    const t = Math.max(0, Math.min(1, ((at[0] - ax) * (bx - ax) + (at[1] - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
    const d = Math.hypot(ax + (bx - ax) * t - at[0], ay + (by - ay) * t - at[1]);
    if (d < best.d) best = { d, angle: Math.atan2(by - ay, bx - ax) };
  }
  const span = 13;
  const parts = [
    colorize(new THREE.BoxGeometry(1.4, 6.5, 1.4).translate(-span / 2, 3.25, 0), "#cbb48c"),
    colorize(new THREE.BoxGeometry(1.4, 6.5, 1.4).translate(span / 2, 3.25, 0), "#cbb48c"),
    colorize(new THREE.BoxGeometry(span + 2.4, 1.3, 1.8).translate(0, 7, 0), "#b89a6a"),
    colorize(new THREE.BoxGeometry(span * 0.5, 0.9, 0.3).translate(0, 7, 0.95), "#2f3b35"),
  ];
  const g = mergeAll(parts);
  g.rotateY(best.angle);
  g.translate(at[0], 0, -at[1]);
  return g;
}

export function siteSphere(layout: Layout) {
  const [minx, miny, maxx, maxy] = layout.bounds;
  const center = new THREE.Vector3((minx + maxx) / 2, 0, -(miny + maxy) / 2);
  const radius = Math.hypot(maxx - minx, maxy - miny) / 2;
  return { center, radius };
}
