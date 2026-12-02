"use client";

import { Plus, Trash2 } from "lucide-react";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import type { XY } from "@/lib/domain";
import { fitGeo } from "@/lib/geo-transform";

import { saveProject, type ProjectInput } from "../../actions";

type Point = { label: string; local: [number, number]; lat: number; lng: number };
type Form = Omit<ProjectInput, "control_points" | "default_rate"> & { control_points: Point[]; default_rate: number | null };

const input = "h-10 w-full rounded-lg border border-slate-900/15 bg-white px-3 text-sm outline-none focus:border-slate-900/50";

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-slate-500">{hint}</span>}
    </label>
  );
}

export function ProjectForm({ initial, corners }: { initial: Form; corners: XY[] }) {
  const [f, setF] = useState<Form>(initial);
  const [pending, start] = useTransition();
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((s) => ({ ...s, [k]: v }));
  const text = (k: keyof Form) => ({ value: String(f[k] ?? ""), onChange: (e: { target: { value: string } }) => set(k, e.target.value as never) });

  const fit = useMemo(() => {
    try {
      return f.control_points.length >= 2 ? fitGeo(f.control_points) : null;
    } catch {
      return null;
    }
  }, [f.control_points]);

  const setPoint = (i: number, patch: Partial<Point>) => set("control_points", f.control_points.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  const submit = () =>
    start(async () => {
      const res = await saveProject(f as ProjectInput);
      if (res.ok) toast.success("Settings saved. The showroom updates within a minute.");
      else toast.error(res.error);
    });

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Settings</h1>
        <button type="submit" disabled={pending} className="h-10 rounded-lg bg-slate-900 px-5 text-sm font-semibold text-white disabled:opacity-60">
          {pending ? "Saving…" : "Save changes"}
        </button>
      </div>

      <section className="grid gap-4 rounded-2xl bg-white p-5 ring-1 ring-slate-900/5 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Project</h2>
        <Field label="Project name">
          <input className={input} {...text("name")} required />
        </Field>
        <Field label="Tagline">
          <input className={input} {...text("tagline")} />
        </Field>
        <Field label="Developer / builder">
          <input className={input} {...text("builder_name")} />
        </Field>
        <Field label="Location label" hint="Short, e.g. 'Ajmer Road, Jaipur'">
          <input className={input} {...text("location_label")} />
        </Field>
        <Field label="Address">
          <input className={input} {...text("address")} />
        </Field>
        <Field label="Brand colour" hint="#rrggbb, used for buttons and highlights">
          <div className="flex gap-2">
            <input type="color" value={f.accent || "#0f766e"} onChange={(e) => set("accent", e.target.value)} className="h-10 w-12 rounded-lg border border-slate-900/15" aria-label="Pick brand colour" />
            <input className={input} {...text("accent")} placeholder="#0f766e" />
          </div>
        </Field>
        <div className="md:col-span-2">
          <Field label="Description">
            <textarea className={`${input} h-24 py-2`} {...text("description")} />
          </Field>
        </div>
      </section>

      <section className="grid gap-4 rounded-2xl bg-white p-5 ring-1 ring-slate-900/5 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Legal (shown on every page)</h2>
        <Field label="RERA registration number" hint="RERA Act s.11(2): required on all advertisements">
          <input className={input} {...text("rera_number")} />
        </Field>
        <Field label="RERA authority website">
          <input className={input} {...text("rera_url")} placeholder="https://rera.rajasthan.gov.in" />
        </Field>
        <Field label="Layout approval number">
          <input className={input} {...text("approval_number")} />
        </Field>
        <div className="md:col-span-2">
          <Field label="Disclaimer">
            <textarea className={`${input} h-20 py-2`} {...text("disclaimer")} />
          </Field>
        </div>
      </section>

      <section className="grid gap-4 rounded-2xl bg-white p-5 ring-1 ring-slate-900/5 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Contact and leads</h2>
        <Field label="WhatsApp number" hint="International format, e.g. +919876543210. Leave empty to hide WhatsApp.">
          <input className={input} {...text("whatsapp")} inputMode="tel" />
        </Field>
        <Field label="Phone shown to visitors">
          <input className={input} {...text("phone")} inputMode="tel" />
        </Field>
        <Field label="Email shown to visitors">
          <input className={input} {...text("email")} type="email" />
        </Field>
        <Field label="Send new leads to" hint="Instant email for every form submission">
          <input className={input} {...text("lead_notify_email")} type="email" />
        </Field>
      </section>

      <section className="grid gap-4 rounded-2xl bg-white p-5 ring-1 ring-slate-900/5 md:grid-cols-3">
        <h2 className="font-semibold md:col-span-3">Pricing</h2>
        <label className="flex items-center gap-3 md:col-span-3">
          <input type="checkbox" checked={f.show_price} onChange={(e) => set("show_price", e.target.checked)} className="size-4" />
          <span className="text-sm">Show prices on the public site (otherwise prices and rates are never sent to visitors)</span>
        </label>
        <Field label="Rates are per">
          <select className={input} value={f.rate_unit} onChange={(e) => set("rate_unit", e.target.value as Form["rate_unit"])}>
            <option value="sqyd">sq yd (gaj)</option>
            <option value="sqft">sq ft</option>
            <option value="sqm">sq m</option>
          </select>
        </Field>
        <Field label="Default rate ₹" hint="Used for plots without their own rate">
          <input className={input} value={f.default_rate ?? ""} inputMode="decimal" onChange={(e) => set("default_rate", e.target.value === "" ? null : Number(e.target.value.replace(/[,\s]/g, "")))} />
        </Field>
      </section>

      <section className="space-y-3 rounded-2xl bg-white p-5 ring-1 ring-slate-900/5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">Map placement</h2>
            <p className="text-xs text-slate-500">
              Pair 3 or more points on the plan with their GPS position (ideally the surveyor&apos;s DGPS boundary corners). Plan corners: {corners.slice(0, 4).map((c) => `(${c[0]}, ${c[1]})`).join(", ")}…
            </p>
          </div>
          {fit && (
            <p className={`rounded-lg px-3 py-1.5 text-sm font-medium ${fit.rms < 1 ? "bg-emerald-50 text-emerald-800" : fit.rms < 3 ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-800"}`}>
              Fit error {fit.rms.toFixed(2)} m · north {fit.northAngleDeg.toFixed(1)}°
            </p>
          )}
        </div>
        <div className="space-y-2">
          {f.control_points.map((p, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 md:grid-cols-[1.2fr_1fr_1fr_1fr_1fr_auto]">
              <input className={input} value={p.label} placeholder="Label" onChange={(e) => setPoint(i, { label: e.target.value })} aria-label="Point label" />
              <input className={input} value={p.local[0]} inputMode="decimal" onChange={(e) => setPoint(i, { local: [Number(e.target.value), p.local[1]] })} aria-label="Plan x (m)" title="Plan x (m)" />
              <input className={input} value={p.local[1]} inputMode="decimal" onChange={(e) => setPoint(i, { local: [p.local[0], Number(e.target.value)] })} aria-label="Plan y (m)" title="Plan y (m)" />
              <input className={input} value={p.lat} inputMode="decimal" onChange={(e) => setPoint(i, { lat: Number(e.target.value) })} aria-label="Latitude" title="Latitude" />
              <input className={input} value={p.lng} inputMode="decimal" onChange={(e) => setPoint(i, { lng: Number(e.target.value) })} aria-label="Longitude" title="Longitude" />
              <button type="button" onClick={() => set("control_points", f.control_points.filter((_, j) => j !== i))} className="grid h-10 w-10 place-items-center rounded-lg border border-slate-900/15" aria-label="Remove point">
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => set("control_points", [...f.control_points, { label: "", local: corners[f.control_points.length % corners.length] ?? [0, 0], lat: 0, lng: 0 }])}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-900/15 px-3 text-sm font-medium"
        >
          <Plus className="size-4" /> Add point
        </button>
      </section>
    </form>
  );
}
