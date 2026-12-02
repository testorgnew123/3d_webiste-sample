import { Suspense } from "react";

import type { Status } from "@/lib/domain";
import { layout } from "@/lib/server/layout";
import { requireStaff } from "@/lib/server/staff";

import { AdminLoading } from "../Loading";
import { PlotsTable, type AdminPlot } from "./PlotsTable";

export default function PlotsPage() {
  return (
    <Suspense fallback={<AdminLoading label="Loading plots…" />}>
      <PlotsData />
    </Suspense>
  );
}

async function PlotsData() {
  const { db } = await requireStaff();
  const [{ data, error }, { data: project }] = await Promise.all([
    db.from("plots").select("plot_no,active,status,rate,price,plc,facing_override,type_override,notes,version,updated_at"),
    db.from("project").select("rate_unit,default_rate,show_price").eq("id", 1).single(),
  ]);
  if (error) throw new Error(error.message);
  const byNo = new Map((data ?? []).map((r) => [r.plot_no as string, r]));
  const rows: AdminPlot[] = layout.plots.flatMap((p) => {
    const r = byNo.get(p.no);
    if (!r) return [];
    return [
      {
        no: p.no,
        block: p.block ?? "",
        areaSqm: p.areaSqm,
        facing: p.facing,
        type: p.type,
        corner: p.corner,
        status: r.status as Status,
        rate: r.rate === null ? null : Number(r.rate),
        price: r.price === null ? null : Number(r.price),
        plc: (r.plc as { label: string; pct: number }[]) ?? [],
        facingOverride: r.facing_override,
        typeOverride: r.type_override,
        notes: r.notes,
        version: r.version,
        active: r.active,
      },
    ];
  });
  return (
    <PlotsTable
      initial={rows}
      rateUnit={project?.rate_unit ?? "sqyd"}
      defaultRate={project?.default_rate === null || project?.default_rate === undefined ? null : Number(project.default_rate)}
      blocks={layout.blocks.map((b) => b.name)}
      missing={layout.plots.length - rows.length}
    />
  );
}
