import { describe, expect, it } from "vitest";

import type { XY } from "./domain";
import { fitGeo, haversine, toLatLng, toLocal, type GeoFit } from "./geo-transform";

const truth: GeoFit = { lat0: 26.9, lng0: 75.8, theta: (25 * Math.PI) / 180, tx: 10, ty: -20, rms: 0, northAngleDeg: 25 };
const corners: XY[] = [
  [-120, -80],
  [120, -80],
  [120, 80],
  [-120, 80],
];

describe("geo transform", () => {
  it("recovers rotation from exact control points", () => {
    const fit = fitGeo(corners.map((local) => ({ local, ...toLatLng(truth, local) })));
    expect(fit.rms).toBeLessThan(0.01);
    expect(fit.northAngleDeg).toBeCloseTo(25, 3);
    const a = toLatLng(fit, [60, 40]);
    const b = toLatLng(truth, [60, 40]);
    expect(haversine(a, b)).toBeLessThan(0.05);
  });

  it("round-trips local -> lat/lng -> local", () => {
    const fit = fitGeo(corners.map((local) => ({ local, ...toLatLng(truth, local) })));
    for (const p of [[0, 0], [33.3, -71.2], [119, 79]] as XY[]) {
      const ll = toLatLng(fit, p);
      const back = toLocal(fit, ll.lat, ll.lng);
      expect(back[0]).toBeCloseTo(p[0], 6);
      expect(back[1]).toBeCloseTo(p[1], 6);
    }
  });

  it("reports the residual when a control point is off", () => {
    const pts = corners.map((local) => ({ local, ...toLatLng(truth, local) }));
    pts[2] = { ...pts[2], ...toLatLng(truth, [122, 80]) }; // surveyed 2 m off
    const fit = fitGeo(pts);
    expect(fit.rms).toBeGreaterThan(0.5);
    expect(fit.rms).toBeLessThan(2);
  });

  it("measures distances", () => {
    expect(haversine({ lat: 26.9, lng: 75.8 }, { lat: 27.9, lng: 75.8 })).toBeCloseTo(111_195, -2);
  });
});
