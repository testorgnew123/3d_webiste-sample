// Sync plot rows in the database with the static layout (src/data/layout.json).
// - new plot numbers are inserted (PLC from the area statement)
// - plots missing from the layout are deactivated, never deleted
// - status and prices of existing plots are never touched
//
//   npm run plots:sync                    # after every layout import
//   npm run plots:sync -- --demo-statuses # SAMPLE DATA ONLY: random-looking statuses for demos

import { createClient } from "@supabase/supabase-js";

import layoutData from "../src/data/layout.json" with { type: "json" };

type Status = "available" | "reserved" | "booked" | "sold" | "blocked";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (see .env.example)");
const db = createClient(url, key, { auth: { persistSession: false } });
const demo = process.argv.includes("--demo-statuses");

const plots = (layoutData as { plots: { no: string; plc: { label: string; pct: number }[] }[] }).plots;

function demoStatus(no: string): Status {
  let h = 2166136261;
  for (const c of no) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const r = h % 100;
  return r < 60 ? "available" : r < 70 ? "reserved" : r < 80 ? "booked" : r < 94 ? "sold" : "blocked";
}

const { data: existing, error } = await db.from("plots").select("plot_no,active");
if (error) throw error;
const have = new Map(existing.map((r) => [r.plot_no as string, r.active as boolean]));
const inLayout = new Set(plots.map((p) => p.no));

const inserts = plots
  .filter((p) => !have.has(p.no))
  .map((p) => ({ plot_no: p.no, plc: p.plc, status: demo ? demoStatus(p.no) : "available" }));
for (let i = 0; i < inserts.length; i += 500) {
  const { error: e } = await db.from("plots").insert(inserts.slice(i, i + 500));
  if (e) throw e;
}

const reactivate = [...have].filter(([no, active]) => !active && inLayout.has(no)).map(([no]) => no);
const deactivate = [...have].filter(([no, active]) => active && !inLayout.has(no)).map(([no]) => no);
if (reactivate.length) {
  const { error: e } = await db.from("plots").update({ active: true }).in("plot_no", reactivate);
  if (e) throw e;
}
if (deactivate.length) {
  const { error: e } = await db.from("plots").update({ active: false }).in("plot_no", deactivate);
  if (e) throw e;
}

if (demo) {
  for (const status of ["available", "reserved", "booked", "sold", "blocked"] as Status[]) {
    const nos = plots.filter((p) => have.has(p.no) && demoStatus(p.no) === status).map((p) => p.no);
    if (nos.length) {
      const { error: e } = await db.from("plots").update({ status }).in("plot_no", nos);
      if (e) throw e;
    }
  }
}

console.log(`plots: ${inserts.length} inserted, ${reactivate.length} reactivated, ${deactivate.length} deactivated${demo ? " (demo statuses applied)" : ""}`);
