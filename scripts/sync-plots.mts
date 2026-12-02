// Sync plot rows in the database with the static layout (src/data/layout.json).
// - new plot numbers are inserted (PLC from the area statement)
// - plots missing from the layout are deactivated, never deleted
// - status and prices of existing plots are never touched
//
//   npm run plots:sync                    # after every layout import
//   npm run plots:sync -- --demo-statuses # SAMPLE DATA ONLY: random-looking statuses for demos

import postgres from "postgres";

import layoutData from "../src/data/layout.json" with { type: "json" };

type Status = "available" | "reserved" | "booked" | "sold" | "blocked";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Set DATABASE_URL (see .env.example)");
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
const demo = process.argv.includes("--demo-statuses");

const plots = (layoutData as { plots: { no: string; plc: { label: string; pct: number }[] }[] }).plots;

function demoStatus(no: string): Status {
  let h = 2166136261;
  for (const c of no) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const r = h % 100;
  return r < 60 ? "available" : r < 70 ? "reserved" : r < 80 ? "booked" : r < 94 ? "sold" : "blocked";
}

try {
  const existing = await sql<{ plot_no: string; active: boolean }[]>`select plot_no, active from plots`;
  const have = new Map(existing.map((r) => [r.plot_no, r.active]));
  const inLayout = new Set(plots.map((p) => p.no));

  const inserts = plots
    .filter((p) => !have.has(p.no))
    .map((p) => ({ plot_no: p.no, plc: p.plc, status: demo ? demoStatus(p.no) : "available" }));
  for (let i = 0; i < inserts.length; i += 500) await sql`insert into plots ${sql(inserts.slice(i, i + 500))}`;

  const reactivate = [...have].filter(([no, active]) => !active && inLayout.has(no)).map(([no]) => no);
  const deactivate = [...have].filter(([no, active]) => active && !inLayout.has(no)).map(([no]) => no);
  if (reactivate.length) await sql`update plots set active = true where plot_no in ${sql(reactivate)}`;
  if (deactivate.length) await sql`update plots set active = false where plot_no in ${sql(deactivate)}`;

  if (demo) {
    for (const status of ["available", "reserved", "booked", "sold", "blocked"] as Status[]) {
      const nos = plots.filter((p) => have.has(p.no) && demoStatus(p.no) === status).map((p) => p.no);
      if (nos.length) await sql`update plots set status = ${status} where plot_no in ${sql(nos)}`;
    }
  }

  console.log(`plots: ${inserts.length} inserted, ${reactivate.length} reactivated, ${deactivate.length} deactivated${demo ? " (demo statuses applied)" : ""}`);
} finally {
  await sql.end();
}
