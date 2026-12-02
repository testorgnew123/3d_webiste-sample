// Local layout metres <-> WGS84 lat/lng.
// A rigid transform (rotation + translation, scale fixed: the layout is already
// in metres) is fitted by least squares over >= 2 control points, ideally the
// surveyor's DGPS boundary corners. RMS residual tells how well the plan sits.

import type { XY } from "./domain";

export interface ControlPoint {
  local: XY; // layout metres
  lat: number;
  lng: number;
}

export interface GeoFit {
  lat0: number;
  lng0: number;
  theta: number; // radians, rotates local axes onto east/north
  tx: number; // metres east
  ty: number; // metres north
  rms: number; // metres
  /** Clockwise angle from drawing-up to true north, degrees. */
  northAngleDeg: number;
}

function metresPerDegree(latDeg: number) {
  const p = (latDeg * Math.PI) / 180;
  return {
    lat: 111132.92 - 559.82 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p),
    lng: 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p),
  };
}

export function fitGeo(points: ControlPoint[]): GeoFit {
  if (points.length < 2) throw new Error("need at least 2 control points");
  const lat0 = points.reduce((s, p) => s + p.lat, 0) / points.length;
  const lng0 = points.reduce((s, p) => s + p.lng, 0) / points.length;
  const m = metresPerDegree(lat0);
  const q = points.map((p) => [(p.lng - lng0) * m.lng, (p.lat - lat0) * m.lat] as XY);
  const pl = points.map((p) => p.local);
  const cp = centroid(pl);
  const cq = centroid(q);
  let sCos = 0;
  let sSin = 0;
  pl.forEach((p, i) => {
    const px = p[0] - cp[0];
    const py = p[1] - cp[1];
    const qx = q[i][0] - cq[0];
    const qy = q[i][1] - cq[1];
    sCos += px * qx + py * qy;
    sSin += px * qy - py * qx;
  });
  const theta = Math.atan2(sSin, sCos);
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const tx = cq[0] - (c * cp[0] - s * cp[1]);
  const ty = cq[1] - (s * cp[0] + c * cp[1]);
  let sq = 0;
  pl.forEach((p, i) => {
    const ex = c * p[0] - s * p[1] + tx - q[i][0];
    const ey = s * p[0] + c * p[1] + ty - q[i][1];
    sq += ex * ex + ey * ey;
  });
  const northAngleDeg = (((theta * 180) / Math.PI) % 360 + 360) % 360;
  return { lat0, lng0, theta, tx, ty, rms: Math.sqrt(sq / points.length), northAngleDeg };
}

export function toLatLng(fit: GeoFit, [x, y]: XY): { lat: number; lng: number } {
  const c = Math.cos(fit.theta);
  const s = Math.sin(fit.theta);
  const e = c * x - s * y + fit.tx;
  const n = s * x + c * y + fit.ty;
  const m = metresPerDegree(fit.lat0);
  return { lat: fit.lat0 + n / m.lat, lng: fit.lng0 + e / m.lng };
}

export function toLocal(fit: GeoFit, lat: number, lng: number): XY {
  const m = metresPerDegree(fit.lat0);
  const e = (lng - fit.lng0) * m.lng - fit.tx;
  const n = (lat - fit.lat0) * m.lat - fit.ty;
  const c = Math.cos(fit.theta);
  const s = Math.sin(fit.theta);
  return [c * e + s * n, -s * e + c * n];
}

/** Great-circle distance in metres. */
export function haversine(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371008.8;
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLng = (b.lng - a.lng) * toRad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function centroid(pts: XY[]): XY {
  return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
}
