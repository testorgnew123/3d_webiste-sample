import { describe, expect, it } from "vitest";

import { toPlotSales, toPublicProject, type PlotRow, type ProjectRow } from "./dto";

const project: ProjectRow = {
  name: "P",
  tagline: "",
  builder_name: "",
  location_label: "",
  address: "",
  description: "",
  rera_number: "",
  rera_url: "",
  approval_number: "",
  disclaimer: "",
  whatsapp: "",
  phone: "",
  email: "",
  lead_notify_email: "sales-inbox@example.com",
  show_price: false,
  rate_unit: "sqyd",
  default_rate: 25000,
  theme: { accent: "javascript:alert(1)" },
  control_points: [],
};

const row = (over: Partial<PlotRow & { notes: string }>): PlotRow & { notes: string } => ({
  plot_no: "1",
  active: true,
  status: "available",
  rate: 30000,
  price: null,
  plc: [{ label: "Corner", pct: 5 }],
  facing_override: null,
  type_override: null,
  notes: "owner wants 10% off — internal",
  ...over,
});

const layout = { plots: [{ no: "1", areaSqm: 1500 * 0.09290304 }, { no: "2", areaSqm: 100 }] } as never;

describe("public DTOs", () => {
  it("never exposes prices, rates or notes when show_price is off", () => {
    const sales = toPlotSales([row({})], project, layout);
    const json = JSON.stringify(sales);
    expect(sales[0]).toEqual({ no: "1", status: "available", plc: [{ label: "Corner", pct: 5 }] });
    expect(json).not.toMatch(/price|rate|internal|30000|25000/);
  });

  it("computes the price with PLC when show_price is on", () => {
    const [s] = toPlotSales([row({})], { ...project, show_price: true }, layout);
    expect(s.rate).toBe(30000);
    expect(s.price).toBe(5_250_000); // 166.67 sq yd × ₹30,000 + 5% corner PLC
  });

  it("prefers a fixed price and falls back to the default rate", () => {
    const [a, b] = toPlotSales([row({ price: 4100000 }), row({ plot_no: "2", rate: null, plc: [] })], { ...project, show_price: true }, layout);
    expect(a.price).toBe(4100000);
    expect(b.rate).toBe(25000);
  });

  it("drops inactive plots and plots missing from the layout", () => {
    expect(toPlotSales([row({ active: false }), row({ plot_no: "99" })], project, layout)).toEqual([]);
  });

  it("keeps internal settings out of the public project and rejects bad accents", () => {
    const p = toPublicProject(project);
    expect(JSON.stringify(p)).not.toContain("sales-inbox");
    expect(p.accent).toBeNull();
    expect(p).not.toHaveProperty("defaultRate");
  });
});
