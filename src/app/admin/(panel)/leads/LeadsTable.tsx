"use client";

import { Download, Phone } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { updateLead } from "../../actions";

export interface AdminLead {
  id: string;
  created_at: string;
  kind: "site_visit" | "plot_enquiry";
  name: string;
  phone: string;
  email: string | null;
  message: string;
  plot_no: string | null;
  preferred_date: string | null;
  status: "new" | "contacted" | "converted" | "closed";
  notes: string;
  ref: string | null;
  utm: Record<string, string>;
  consent_version: string;
  duplicates: number;
}

const STATUS_STYLE: Record<AdminLead["status"], string> = {
  new: "bg-amber-100 text-amber-900",
  contacted: "bg-sky-100 text-sky-900",
  converted: "bg-emerald-100 text-emerald-900",
  closed: "bg-slate-100 text-slate-600",
};
const fmt = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

export function LeadsTable({ initial, whatsappClicks, callClicks }: { initial: AdminLead[]; whatsappClicks: number; callClicks: number }) {
  const [rows, setRows] = useState(initial);
  const [status, setStatus] = useState("");
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const [pending, start] = useTransition();

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter(
      (l) =>
        (!status || l.status === status) &&
        (!kind || l.kind === kind) &&
        (!needle || l.name.toLowerCase().includes(needle) || l.phone.includes(needle) || (l.plot_no ?? "").toLowerCase() === needle || (l.ref ?? "").toLowerCase().includes(needle)),
    );
  }, [rows, status, kind, q]);

  const save = (id: string, patch: Partial<Pick<AdminLead, "status" | "notes">>) =>
    start(async () => {
      const res = await updateLead(id, patch);
      if (!res.ok) return void toast.error(res.error);
      setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
      toast.success("Lead updated");
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Leads</h1>
          <p className="text-sm text-slate-500">
            Last 30 days: {whatsappClicks} WhatsApp clicks and {callClicks} call taps (no contact details are recorded for these).
          </p>
        </div>
        <a href="/admin/leads/export" className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-900/15 bg-white px-3 text-sm font-medium">
          <Download className="size-4" /> Export CSV
        </a>
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-white p-3 ring-1 ring-slate-900/5">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, phone, plot or broker" className="h-9 w-64 rounded-lg border border-slate-900/15 px-3 text-sm" aria-label="Search leads" />
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-9 rounded-lg border border-slate-900/15 bg-white px-2 text-sm" aria-label="Filter by status">
          <option value="">All statuses</option>
          <option value="new">New</option>
          <option value="contacted">Contacted</option>
          <option value="converted">Converted</option>
          <option value="closed">Closed</option>
        </select>
        <select value={kind} onChange={(e) => setKind(e.target.value)} className="h-9 rounded-lg border border-slate-900/15 bg-white px-2 text-sm" aria-label="Filter by type">
          <option value="">All types</option>
          <option value="site_visit">Site visit</option>
          <option value="plot_enquiry">Plot enquiry</option>
        </select>
        <span className="text-sm text-slate-500">{filtered.length} leads</span>
      </div>
      <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-slate-900/5">
        <table className="w-full min-w-[980px] text-sm">
          <thead className="border-b border-slate-900/10 text-left text-xs text-slate-500 uppercase">
            <tr>
              <th className="p-3">Received</th>
              <th className="p-3">Contact</th>
              <th className="p-3">Interest</th>
              <th className="p-3">Source</th>
              <th className="p-3">Status</th>
              <th className="p-3">Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-900/5 align-top">
            {filtered.map((l) => (
              <tr key={l.id}>
                <td className="p-3 whitespace-nowrap text-slate-600">{fmt.format(new Date(l.created_at))}</td>
                <td className="p-3">
                  <div className="font-semibold">
                    {l.name}
                    {l.duplicates > 0 && <span className="ml-2 rounded bg-orange-100 px-1.5 py-0.5 text-[11px] font-medium text-orange-800">repeat ×{l.duplicates + 1}</span>}
                  </div>
                  <a href={`tel:${l.phone}`} className="inline-flex items-center gap-1 text-teal-700">
                    <Phone className="size-3" /> {l.phone}
                  </a>
                  {l.email && <div className="text-xs text-slate-500">{l.email}</div>}
                </td>
                <td className="p-3">
                  {l.kind === "site_visit" ? "Site visit" : "Plot enquiry"}
                  {l.plot_no && (
                    <a href={`/plot/${encodeURIComponent(l.plot_no)}`} target="_blank" rel="noreferrer" className="ml-1 font-semibold text-teal-700">
                      · Plot {l.plot_no}
                    </a>
                  )}
                  {l.preferred_date && <div className="text-xs text-slate-500">Visit {l.preferred_date}</div>}
                  {l.message && <p className="mt-1 max-w-xs text-xs text-slate-600">{l.message}</p>}
                </td>
                <td className="p-3 text-xs text-slate-600">
                  {l.ref ? <div>Broker: {l.ref}</div> : null}
                  {Object.entries(l.utm).map(([k, v]) => (
                    <div key={k}>
                      {k.replace("utm_", "")}: {v}
                    </div>
                  ))}
                  {!l.ref && !Object.keys(l.utm).length && "Direct"}
                </td>
                <td className="p-3">
                  <select
                    value={l.status}
                    disabled={pending}
                    onChange={(e) => save(l.id, { status: e.target.value as AdminLead["status"] })}
                    className={`h-8 rounded-md px-2 text-sm font-medium ${STATUS_STYLE[l.status]}`}
                    aria-label={`Status of lead from ${l.name}`}
                  >
                    <option value="new">New</option>
                    <option value="contacted">Contacted</option>
                    <option value="converted">Converted</option>
                    <option value="closed">Closed</option>
                  </select>
                </td>
                <td className="w-64 p-3">
                  <textarea
                    key={`${l.id}-${l.notes}`}
                    defaultValue={l.notes}
                    rows={2}
                    placeholder="Call notes"
                    className="w-full rounded-md border border-slate-900/10 p-1.5 text-sm"
                    aria-label={`Notes for lead from ${l.name}`}
                    onBlur={(e) => e.target.value !== l.notes && save(l.id, { notes: e.target.value })}
                  />
                </td>
              </tr>
            ))}
            {!filtered.length && (
              <tr>
                <td colSpan={6} className="p-6 text-center text-slate-500">
                  No leads match.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
