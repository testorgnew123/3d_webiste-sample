import { z } from "zod";

import { db } from "@/lib/server/db";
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
  const sql = db();
  const since = new Date(Date.now() - 60 * 1000).toISOString();
  try {
    const [recent] = await sql<{ n: number }[]>`select count(*)::int as n from lead_events where ip_hash = ${ipHash} and created_at >= ${since}`;
    if (recent.n < 10) {
      const event = { kind: e.kind, plot_no: e.plot && findPlot(e.plot) ? e.plot : null, ref: e.ref ?? null, utm: e.utm ?? {}, ip_hash: ipHash };
      await sql`insert into lead_events ${sql(event)}`;
    }
  } catch (err) {
    console.error("[event] not recorded", (err as Error).message); // tracking is best effort
  }
  return new Response(null, { status: 204 });
}
