"use client";

import { Download, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { parseCsv, plcToText, textToPlc } from "@/lib/csv";
import { convertArea, FACING_LABEL, FACINGS, formatINR, plotPrice, STATUS_META, STATUSES, type Facing, type Status } from "@/lib/domain";

import { bulkSetStatus, importPlots, updatePlot, type PlotPatchInput } from "../../actions";

export interface AdminPlot {
  no: string;
  block: string;
  areaSqm: number;
  facing: Facing | null;
  type: string;
  corner: boolean;
  status: Status;
  rate: number | null;
  price: number | null;
  plc: { label: string; pct: number }[];
  facingOverride: string | null;
  typeOverride: string | null;
  notes: string;
  version: number;
  active: boolean;
}

const PAGE = 100;
const cellInput = "h-8 w-full min-w-0 rounded-md border border-transparent bg-transparent px-1.5 text-sm hover:border-slate-900/15 focus:border-slate-900/40 focus:bg-white focus:outline-none";
const unitLabel: Record<string, string> = { sqyd: "sq yd", sqft: "sq ft", sqm: "sq m" };

function num(v: string): number | null {
  const t = v.replace(/[,\s₹]/g, "");
  return t === "" ? null : Number(t);
}

export function PlotsTable({ initial, rateUnit, defaultRate, blocks, missing }: { initial: AdminPlot[]; rateUnit: string; defaultRate: number | null; blocks: string[]; missing: number }) {
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<string>("");
  const [block, setBlock] = useState<string>("");
  const [page, setPage] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<Status>("sold");
  const [pending, start] = useTransition();
  const file = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const needle = q.trim().toUpperCase();
    return rows.filter((r) => (!needle || r.no.toUpperCase().includes(needle)) && (!status || r.status === status) && (!block || r.block === block));
  }, [rows, q, status, block]);
  const view = filtered.slice(page * PAGE, page * PAGE + PAGE);

  const save = (no: string, patch: PlotPatchInput, label: string) =>
    start(async () => {
      const row = rows.find((r) => r.no === no);
      if (!row) return;
      const res = await updatePlot(no, row.version, patch);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setRows((rs) =>
        rs.map((r) =>
          r.no !== no
            ? r
            : {
                ...r,
                version: res.version,
                ...(patch.status !== undefined && { status: patch.status }),
                ...(patch.rate !== undefined && { rate: patch.rate }),
                ...(patch.price !== undefined && { price: patch.price }),
                ...(patch.plc !== undefined && { plc: patch.plc }),
                ...(patch.notes !== undefined && { notes: patch.notes }),
                ...(patch.facing_override !== undefined && { facingOverride: patch.facing_override }),
                ...(patch.type_override !== undefined && { typeOverride: patch.type_override }),
              },
        ),
      );
      toast.success(`Plot ${no}: ${label} saved`);
    });

  const applyBulk = () =>
    start(async () => {
      const nos = [...picked];
      const res = await bulkSetStatus(nos, bulk);
      if (!res.ok) return void toast.error(res.error);
      toast.success(`${res.count} plots marked ${STATUS_META[bulk].label.toLowerCase()}`);
      setPicked(new Set());
      router.refresh();
    });

  const onImport = async (f: File) => {
    const parsed = parseCsv(await f.text());
    if (!parsed.length) return void toast.error("The file has no rows.");
    const rowsIn = parsed.map((r) => {
      const out: Record<string, unknown> = { plot_no: r.plot_no ?? r.plot ?? r.no };
      if (r.status) out.status = r.status.toLowerCase();
      if ("rate" in r && r.rate !== "") out.rate = num(r.rate);
      if ("price" in r && r.price !== "") out.price = num(r.price);
      if ("plc" in r) out.plc = textToPlc(r.plc);
      return out;
    });
    if (!window.confirm(`Update ${rowsIn.length} plots from ${f.name}? Only the columns in the file are changed.`)) return;
    start(async () => {
      const res = await importPlots(rowsIn);
      if (!res.ok) return void toast.error(res.error);
      toast.success(`${res.updated} plots updated`);
      if (res.skipped.length) toast.warning(`${res.skipped.length} rows skipped: ${res.skipped.slice(0, 3).join("; ")}${res.skipped.length > 3 ? "…" : ""}`);
      router.refresh();
    });
  };

  const allOnPage = view.length > 0 && view.every((r) => picked.has(r.no));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Plots</h1>
          <p className="text-sm text-slate-500">
            Changes go live on the showroom within a minute. Rate is ₹ per {unitLabel[rateUnit] ?? rateUnit}
            {defaultRate ? ` (default ${formatINR(defaultRate)})` : ""}.{missing > 0 && ` ${missing} layout plots are missing here: run plots:sync.`}
          </p>
        </div>
        <div className="flex gap-2">
          <a href="/admin/plots/export" className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-900/15 bg-white px-3 text-sm font-medium">
            <Download className="size-4" /> Export CSV
          </a>
          <button type="button" onClick={() => file.current?.click()} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-900/15 bg-white px-3 text-sm font-medium">
            <Upload className="size-4" /> Import CSV
          </button>
          <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0]).finally(() => (e.target.value = ""))} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-white p-3 ring-1 ring-slate-900/5">
        <input value={q} onChange={(e) => (setQ(e.target.value), setPage(0))} placeholder="Search plot no." className="h-9 w-40 rounded-lg border border-slate-900/15 px-3 text-sm" aria-label="Search plot number" />
        <select value={status} onChange={(e) => (setStatus(e.target.value), setPage(0))} className="h-9 rounded-lg border border-slate-900/15 bg-white px-2 text-sm" aria-label="Filter by status">
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_META[s].label}
            </option>
          ))}
        </select>
        <select value={block} onChange={(e) => (setBlock(e.target.value), setPage(0))} className="h-9 rounded-lg border border-slate-900/15 bg-white px-2 text-sm" aria-label="Filter by block">
          <option value="">All blocks</option>
          {blocks.map((b) => (
            <option key={b}>{b}</option>
          ))}
        </select>
        <span className="text-sm text-slate-500">{filtered.length} plots</span>
        <span className="flex-1" />
        {picked.size > 0 && (
          <div className="flex items-center gap-2 rounded-lg bg-slate-900 px-2 py-1 text-sm text-white">
            {picked.size} selected · mark as
            <select value={bulk} onChange={(e) => setBulk(e.target.value as Status)} className="h-7 rounded-md bg-white px-1 text-slate-900" aria-label="Bulk status">
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_META[s].label}
                </option>
              ))}
            </select>
            <button type="button" disabled={pending} onClick={applyBulk} className="rounded-md bg-white/15 px-2 py-1 font-medium hover:bg-white/25">
              Apply
            </button>
          </div>
        )}
      </div>

      <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-slate-900/5">
        <table className="w-full min-w-[1100px] text-sm">
          <thead className="border-b border-slate-900/10 text-left text-xs text-slate-500 uppercase">
            <tr>
              <th className="w-8 p-2">
                <input
                  type="checkbox"
                  checked={allOnPage}
                  onChange={() => setPicked((p) => (allOnPage ? new Set([...p].filter((n) => !view.some((r) => r.no === n))) : new Set([...p, ...view.map((r) => r.no)])))}
                  aria-label="Select all on this page"
                />
              </th>
              <th className="p-2">Plot</th>
              <th className="p-2">Area ({unitLabel[rateUnit] ?? "sq yd"})</th>
              <th className="p-2">Status</th>
              <th className="p-2">Rate ₹</th>
              <th className="p-2">Fixed price ₹</th>
              <th className="p-2">PLC</th>
              <th className="p-2">Facing</th>
              <th className="p-2">Type</th>
              <th className="p-2">Internal notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-900/5">
            {view.map((r) => {
              const effRate = r.rate ?? defaultRate;
              const est = r.price ?? (effRate ? plotPrice(r.areaSqm, effRate, rateUnit, r.plc).total : null);
              const k = `${r.no}-${r.version}`;
              return (
                <tr key={r.no} className={r.active ? "" : "opacity-50"}>
                  <td className="p-2">
                    <input type="checkbox" checked={picked.has(r.no)} onChange={() => setPicked((p) => (p.has(r.no) ? new Set([...p].filter((n) => n !== r.no)) : new Set([...p, r.no])))} aria-label={`Select plot ${r.no}`} />
                  </td>
                  <td className="p-2 whitespace-nowrap">
                    <b>{r.no}</b>
                    <span className="ml-1 text-xs text-slate-500">{r.block}</span>
                    {r.corner && <span className="ml-1 rounded bg-slate-100 px-1 text-[10px]">corner</span>}
                  </td>
                  <td className="p-2 tabular-nums">{convertArea(r.areaSqm, rateUnit).toFixed(2)}</td>
                  <td className="p-2">
                    <select
                      value={r.status}
                      disabled={pending}
                      onChange={(e) => save(r.no, { status: e.target.value as Status }, "status")}
                      className="h-8 rounded-md border border-slate-900/15 bg-white px-1 text-sm font-medium"
                      style={{ color: STATUS_META[r.status].color }}
                      aria-label={`Status of plot ${r.no}`}
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_META[s].label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="w-28 p-2">
                    <input
                      key={k}
                      defaultValue={r.rate ?? ""}
                      placeholder={defaultRate ? String(defaultRate) : "—"}
                      inputMode="decimal"
                      className={cellInput}
                      aria-label={`Rate for plot ${r.no}`}
                      onBlur={(e) => num(e.target.value) !== r.rate && save(r.no, { rate: num(e.target.value) }, "rate")}
                    />
                  </td>
                  <td className="w-32 p-2">
                    <input
                      key={k}
                      defaultValue={r.price ?? ""}
                      placeholder={est ? Math.round(est).toLocaleString("en-IN") : "—"}
                      inputMode="decimal"
                      className={cellInput}
                      aria-label={`Fixed price for plot ${r.no}`}
                      onBlur={(e) => num(e.target.value) !== r.price && save(r.no, { price: num(e.target.value) }, "price")}
                    />
                  </td>
                  <td className="w-44 p-2">
                    <input
                      key={k}
                      defaultValue={plcToText(r.plc)}
                      placeholder="e.g. Corner 5%"
                      className={cellInput}
                      aria-label={`PLC for plot ${r.no}`}
                      onBlur={(e) => e.target.value !== plcToText(r.plc) && save(r.no, { plc: textToPlc(e.target.value) }, "PLC")}
                    />
                  </td>
                  <td className="p-2">
                    <select
                      value={r.facingOverride ?? ""}
                      onChange={(e) => save(r.no, { facing_override: (e.target.value || null) as Facing | null }, "facing")}
                      className="h-8 rounded-md border border-slate-900/10 bg-white px-1 text-sm"
                      aria-label={`Facing of plot ${r.no}`}
                    >
                      <option value="">{r.facing ? `${FACING_LABEL[r.facing]} (plan)` : "— (plan)"}</option>
                      {FACINGS.map((f) => (
                        <option key={f} value={f}>
                          {FACING_LABEL[f]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="p-2">
                    <select
                      value={r.typeOverride ?? ""}
                      onChange={(e) => save(r.no, { type_override: e.target.value || null }, "type")}
                      className="h-8 rounded-md border border-slate-900/10 bg-white px-1 text-sm capitalize"
                      aria-label={`Type of plot ${r.no}`}
                    >
                      <option value="">{r.type} (plan)</option>
                      <option value="residential">residential</option>
                      <option value="commercial">commercial</option>
                    </select>
                  </td>
                  <td className="w-56 p-2">
                    <input
                      key={k}
                      defaultValue={r.notes}
                      placeholder="Only staff see this"
                      className={cellInput}
                      aria-label={`Notes for plot ${r.no}`}
                      onBlur={(e) => e.target.value !== r.notes && save(r.no, { notes: e.target.value }, "notes")}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {filtered.length > PAGE && (
        <div className="flex items-center justify-center gap-3 text-sm">
          <button type="button" disabled={page === 0} onClick={() => setPage((p) => p - 1)} className="rounded-lg border px-3 py-1 disabled:opacity-40">
            Previous
          </button>
          Page {page + 1} of {Math.ceil(filtered.length / PAGE)}
          <button type="button" disabled={(page + 1) * PAGE >= filtered.length} onClick={() => setPage((p) => p + 1)} className="rounded-lg border px-3 py-1 disabled:opacity-40">
            Next
          </button>
        </div>
      )}
    </div>
  );
}
