import { toCsv } from "@/lib/csv";
import { staffOrNull } from "@/lib/server/staff";

export async function GET() {
  const s = await staffOrNull();
  if (!s) return new Response("Unauthorized", { status: 401 });
  const { data, error } = await s.db
    .from("leads")
    .select("created_at,kind,name,phone,email,plot_no,preferred_date,message,status,notes,ref,utm,consent_version,consent_at")
    .order("created_at", { ascending: false });
  if (error) return new Response(error.message, { status: 500 });
  const rows = data.map((l) => ({ ...l, utm: Object.entries((l.utm as Record<string, string>) ?? {}).map(([k, v]) => `${k}=${v}`).join(" ") }));
  const cols = ["created_at", "kind", "name", "phone", "email", "plot_no", "preferred_date", "message", "status", "notes", "ref", "utm", "consent_version", "consent_at"];
  return new Response(`﻿${toCsv(rows, cols)}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
