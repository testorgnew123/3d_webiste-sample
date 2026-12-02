import { Suspense } from "react";

import { db } from "@/lib/server/db";
import { requireStaff } from "@/lib/server/staff";
import { isoDaysAgo } from "@/lib/server/time";

import { AdminLoading } from "../Loading";
import { LeadsTable, type AdminLead } from "./LeadsTable";

export default function LeadsPage() {
  return (
    <Suspense fallback={<AdminLoading label="Loading leads…" />}>
      <LeadsData />
    </Suspense>
  );
}

async function LeadsData() {
  await requireStaff();
  const monthAgo = isoDaysAgo(30);
  const sql = db();
  const [data, [clicks]] = await Promise.all([
    sql<Omit<AdminLead, "duplicates">[]>`
      select id, created_at, kind, name, phone, email, message, plot_no, preferred_date, status, notes, ref, utm, consent_version
      from leads order by created_at desc limit 2000`,
    sql<{ wa: number; calls: number }[]>`
      select count(*) filter (where kind = 'whatsapp_click')::int as wa, count(*) filter (where kind = 'call_click')::int as calls
      from lead_events where created_at >= ${monthAgo}`,
  ]);
  const phoneCount = new Map<string, number>();
  for (const l of data) phoneCount.set(l.phone, (phoneCount.get(l.phone) ?? 0) + 1);
  const leads: AdminLead[] = data.map((l) => ({ ...l, utm: l.utm ?? {}, duplicates: (phoneCount.get(l.phone) ?? 1) - 1 }));
  const { wa, calls } = clicks;
  return <LeadsTable initial={leads} whatsappClicks={wa} callClicks={calls} />;
}
