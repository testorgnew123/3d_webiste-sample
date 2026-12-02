import { toCsv } from "@/lib/csv";
import { convertArea } from "@/lib/domain";
import { layout } from "@/lib/server/layout";
import { db } from "@/lib/server/db";
import { staffOrNull } from "@/lib/server/staff";

export async function GET() {
  const s = await staffOrNull();
  if (!s) return new Response("Unauthorized", { status: 401 });
  type Row = { plot_no: string; status: string; rate: string | null; price: string | null; plc: unknown; facing_override: string | null; type_override: string | null; notes: string; updated_at: string };
  let data: Row[];
  try {
    data = await db()<Row[]>`select plot_no, active, status, rate, price, plc, facing_override, type_override, notes, updated_at from plots`;
  } catch (e) {
    return new Response((e as Error).message, { status: 500 });
  }
  const byNo = new Map(data.map((r) => [r.plot_no, r]));
  const rows = layout.plots.map((p) => {
    const r = byNo.get(p.no);
    return {
      plot_no: p.no,
      block: p.block ?? "",
      area_sqyd: convertArea(p.areaSqm, "sqyd").toFixed(2),
      dims: p.dims ?? "",
      facing: r?.facing_override ?? p.facing ?? "",
      type: r?.type_override ?? p.type,
      corner: p.corner ? "yes" : "no",
      status: r?.status ?? "",
      rate: r?.rate ?? "",
      price: r?.price ?? "",
      plc: ((r?.plc as { label: string; pct: number }[]) ?? []).map((x) => `${x.label} ${x.pct}%`).join("; "),
      notes: r?.notes ?? "",
      updated_at: r?.updated_at ?? "",
    };
  });
  const csv = toCsv(rows, Object.keys(rows[0] ?? { plot_no: "" }));
  return new Response(`﻿${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="plots.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
