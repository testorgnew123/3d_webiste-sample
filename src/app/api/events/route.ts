import { z } from "zod";

import { serviceDb } from "@/lib/server/db";
import { findPlot } from "@/lib/server/layout";
import { clientIpHash } from "@/lib/server/leads";

// PII-free click events (WhatsApp / call buttons), so the lead list counts the
// enquiries that never fill a form.
const Event = z.object({
  kind: z.enum(["whatsapp_click", "call_click"]),
  plot: z.string().max(20).optional(),
  ref: z.string().max(60).optional(),
  utm: z.record(z.string().regex(/^utm_[a-z]+$/), z.string().max(100)).optional(),
});

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = JSON.parse(await req.text());
  } catch {
    return new Response(null, { status: 400 });
  }
  const parsed = Event.safeParse(body);
  if (!parsed.success) return new Response(null, { status: 400 });
  const e = parsed.data;
  const ipHash = await clientIpHash();
  const db = serviceDb();
  const since = new Date(Date.now() - 60 * 1000).toISOString();
  const { count } = await db.from("lead_events").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", since);
  if ((count ?? 0) < 10) {
    await db.from("lead_events").insert({
      kind: e.kind,
      plot_no: e.plot && findPlot(e.plot) ? e.plot : null,
      ref: e.ref ?? null,
      utm: e.utm ?? {},
      ip_hash: ipHash,
    });
  }
  return new Response(null, { status: 204 });
}
