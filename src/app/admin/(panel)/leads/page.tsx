import { Suspense } from "react";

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
  const { db } = await requireStaff();
  const monthAgo = isoDaysAgo(30);
  const [{ data, error }, clicks] = await Promise.all([
    db.from("leads").select("id,created_at,kind,name,phone,email,message,plot_no,preferred_date,status,notes,ref,utm,consent_version").order("created_at", { ascending: false }).limit(2000),
    db.from("lead_events").select("kind,plot_no").gte("created_at", monthAgo),
  ]);
  if (error) throw new Error(error.message);
  const phoneCount = new Map<string, number>();
  for (const l of data) phoneCount.set(l.phone, (phoneCount.get(l.phone) ?? 0) + 1);
  const leads: AdminLead[] = data.map((l) => ({ ...l, utm: (l.utm as Record<string, string>) ?? {}, duplicates: (phoneCount.get(l.phone) ?? 1) - 1 }));
  const wa = (clicks.data ?? []).filter((c) => c.kind === "whatsapp_click").length;
  const calls = (clicks.data ?? []).filter((c) => c.kind === "call_click").length;
  return <LeadsTable initial={leads} whatsappClicks={wa} callClicks={calls} />;
}
