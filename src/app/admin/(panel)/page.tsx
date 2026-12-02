import Link from "next/link";
import { Suspense } from "react";

import { STATUS_META, STATUSES, type Status } from "@/lib/domain";
import { db } from "@/lib/server/db";
import { requireStaff } from "@/lib/server/staff";
import { isoDaysAgo } from "@/lib/server/time";

import { AdminLoading } from "./Loading";

export default function Overview() {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Dashboard />
    </Suspense>
  );
}

const fmt = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

async function Dashboard() {
  const { name } = await requireStaff();
  const weekAgo = isoDaysAgo(7);
  const sql = db();
  const [plots, [stats], recentLeads, history] = await Promise.all([
    sql<{ status: Status }[]>`select status from plots where active`,
    sql<{ leads_week: number; leads_new: number; clicks: number }[]>`
      select (select count(*)::int from leads where created_at >= ${weekAgo}) as leads_week,
             (select count(*)::int from leads where status = 'new') as leads_new,
             (select count(*)::int from lead_events where kind = 'whatsapp_click' and created_at >= ${weekAgo}) as clicks`,
    sql<{ id: string; created_at: string; kind: string; name: string; plot_no: string | null; status: string }[]>`
      select id, created_at, kind, name, plot_no, status from leads order by created_at desc limit 6`,
    sql<{ plot_no: string; old_status: string | null; new_status: string; changed_at: string }[]>`
      select plot_no, old_status, new_status, changed_at from plot_status_history order by changed_at desc limit 8`,
  ]);
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<Status, number>;
  for (const r of plots) counts[r.status]++;
  const total = plots.length;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Hello, {name.split(" ")[0]}</h1>
      <section className="grid gap-3 sm:grid-cols-3">
        <Card label="New leads to call" value={stats.leads_new} href="/admin/leads" />
        <Card label="Leads in the last 7 days" value={stats.leads_week} href="/admin/leads" />
        <Card label="WhatsApp clicks, last 7 days" value={stats.clicks} />
      </section>
      <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-900/5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Inventory · {total} plots</h2>
          <Link href="/admin/plots" className="text-sm font-medium text-teal-700">
            Manage plots →
          </Link>
        </div>
        <div className="flex h-3 overflow-hidden rounded-full bg-slate-100">
          {STATUSES.map((s) => (
            <div key={s} style={{ width: `${(counts[s] / Math.max(total, 1)) * 100}%`, backgroundColor: STATUS_META[s].color }} title={`${STATUS_META[s].label}: ${counts[s]}`} />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-sm">
          {STATUSES.map((s) => (
            <span key={s} className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full" style={{ backgroundColor: STATUS_META[s].color }} />
              {STATUS_META[s].label} <b className="tabular-nums">{counts[s]}</b>
            </span>
          ))}
        </div>
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-900/5">
          <h2 className="mb-3 font-semibold">Latest leads</h2>
          <ul className="divide-y divide-slate-900/5 text-sm">
            {recentLeads.map((l) => (
              <li key={l.id} className="flex items-center justify-between py-2">
                <span>
                  <b>{l.name}</b> · {l.kind === "site_visit" ? "site visit" : `plot ${l.plot_no ?? ""}`}
                </span>
                <span className="text-xs text-slate-500">{fmt.format(new Date(l.created_at))}</span>
              </li>
            ))}
            {!recentLeads.length && <li className="py-2 text-slate-500">No leads yet.</li>}
          </ul>
        </section>
        <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-900/5">
          <h2 className="mb-3 font-semibold">Recent status changes</h2>
          <ul className="divide-y divide-slate-900/5 text-sm">
            {history.map((h, i) => (
              <li key={i} className="flex items-center justify-between py-2">
                <span>
                  Plot <b>{h.plot_no}</b>: {h.old_status ? STATUS_META[h.old_status as Status].label : "new"} → {STATUS_META[h.new_status as Status].label}
                </span>
                <span className="text-xs text-slate-500">{fmt.format(new Date(h.changed_at))}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function Card({ label, value, href }: { label: string; value: number; href?: string }) {
  const body = (
    <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-900/5 transition hover:ring-slate-900/15">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums">{value}</p>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}
