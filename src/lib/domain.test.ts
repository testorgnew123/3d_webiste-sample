import { describe, expect, it } from "vitest";

import {
  convertArea,
  edgePoints,
  emi,
  formatArea,
  formatFeetInches,
  formatINR,
  formatINRShort,
  formatRoadWidth,
  normalizeIndianMobile,
  plcTotalPct,
  plotPrice,
  pointInPolygon,
  whatsappLink,
  type XY,
} from "./domain";

describe("units", () => {
  it("converts a 25x60 ft plot to sq yd", () => {
    const sqm = 25 * 60 * 0.09290304;
    expect(convertArea(sqm, "sqyd")).toBeCloseTo(166.6667, 4);
    expect(formatArea(sqm, "sqyd")).toBe("166.67 sq yd");
    expect(formatArea(sqm, "sqft")).toBe("1,500 sq ft");
    expect(formatArea(4046.8564224, "acre")).toBe("1.000 acre");
  });

  it("formats feet and inches to the nearest inch", () => {
    expect(formatFeetInches(7.62)).toBe("25'");
    expect(formatFeetInches(7.7724)).toBe(`25'-6"`);
    expect(formatFeetInches(18.29)).toBe("60'");
    expect(formatFeetInches(0.3048 * 11.99)).toBe("12'");
  });

  it("formats road widths", () => {
    expect(formatRoadWidth(9.15, "ft")).toBe("30 ft");
    expect(formatRoadWidth(12.19, "m")).toBe("12 m");
  });
});

describe("money", () => {
  it("uses Indian digit grouping", () => {
    expect(formatINR(1250000)).toBe("₹12,50,000");
  });

  it("shortens to lakh and crore", () => {
    expect(formatINRShort(4560000)).toBe("₹45.6 L");
    expect(formatINRShort(12500000)).toBe("₹1.25 Cr");
    expect(formatINRShort(10000000)).toBe("₹1 Cr");
    expect(formatINRShort(99999)).toBe("₹99,999");
  });
});

describe("pricing", () => {
  it("stacks PLC percentages on the base price", () => {
    const plc = [
      { label: "Corner", pct: 5 },
      { label: "Park Facing", pct: 2.5 },
    ];
    expect(plcTotalPct(plc)).toBe(7.5);
    const sqm = 1500 * 0.09290304; // 166.67 sq yd
    const p = plotPrice(sqm, 30000, "sqyd", plc);
    expect(p.base).toBeCloseTo(5000000, 0);
    expect(p.plcAmount).toBeCloseTo(375000, 0);
    expect(p.total).toBeCloseTo(5375000, 0);
  });

  it("computes EMI for a reducing balance loan", () => {
    expect(emi(1000000, 9, 20)).toBeCloseTo(8997.26, 2);
  });

  it("handles a zero interest rate and empty loans", () => {
    expect(emi(120000, 0, 1)).toBe(10000);
    expect(emi(0, 9, 20)).toBe(0);
    expect(emi(100000, 9, 0)).toBe(0);
  });
});

describe("contact", () => {
  it.each([
    ["+91 98765-43210", "+919876543210"],
    ["098765 43210", "+919876543210"],
    ["919876543210", "+919876543210"],
    ["9876543210", "+919876543210"],
  ])("normalises %s", (input, out) => {
    expect(normalizeIndianMobile(input)).toBe(out);
  });

  it.each(["12345", "5876543210", "+1 202 555 0123", "98765432101"])("rejects %s", (input) => {
    expect(normalizeIndianMobile(input)).toBeNull();
  });

  it("builds WhatsApp links", () => {
    expect(whatsappLink("+919876543210", "Hi, plot 7")).toBe("https://wa.me/919876543210?text=Hi%2C%20plot%207");
  });
});

describe("geometry", () => {
  const square: XY[] = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];

  it("walks edges around the ring, wrapping", () => {
    expect(edgePoints(square, { from: 3, to: 0 })).toEqual([
      [0, 10],
      [0, 0],
    ]);
    expect(edgePoints(square, { from: 1, to: 3 })).toHaveLength(3);
  });

  it("tests points in polygons", () => {
    expect(pointInPolygon(5, 5, square)).toBe(true);
    expect(pointInPolygon(15, 5, square)).toBe(false);
  });
});
