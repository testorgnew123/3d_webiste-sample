"use client";

import { Calculator, Check, ChevronDown, Link2, MessageCircle, X } from "lucide-react";
import { useMemo, useState } from "react";

import { FACING_LABEL, formatArea, formatINR, formatINRShort, formatRoadWidth, plcTotalPct, STATUS_META, whatsappLink, type Layout, type LengthUnit } from "@/lib/domain";
import type { PublicProject } from "@/lib/dto";
import { plotSvg } from "@/lib/plan-svg";
import { cn } from "@/lib/utils";

import { EmiCalculator } from "./EmiCalculator";
import { areaBuckets, bucketOf, effective } from "./filtering";
import { trackClick } from "./hooks";
import { useShowroom } from "./store";
import { glass, Segmented, StatusBadge } from "./ui";

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-slate-900/[0.035] p-3">
      <p className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">{label}</p>
      <div className="mt-1 text-sm font-semibold text-slate-900">{children}</div>
    </div>
  );
}

export function PlotPanel({ layout, project }: { layout: Layout; project: PublicProject }) {
  const selected = useShowroom((s) => s.selected);
  const sale = useShowroom((s) => (s.selected ? s.sales[s.selected] : undefined));
  const areaUnit = useShowroom((s) => s.areaUnit);
  const lengthUnit = useShowroom((s) => s.lengthUnit);
  const [copied, setCopied] = useState(false);
  const [emiOpen, setEmiOpen] = useState(false);
  const accent = project.accent ?? "#0f766e";
  const plot = useMemo(() => layout.plots.find((p) => p.no === selected) ?? null, [layout, selected]);
  const svg = useMemo(() => (plot ? plotSvg(plot, { unit: lengthUnit, accent, northAngleDeg: layout.northAngleDeg }) : ""), [plot, lengthUnit, accent, layout.northAngleDeg]);
  const buckets = useMemo(() => areaBuckets(layout.plots), [layout]);
  if (!plot) return null;

  const e = effective(plot, sale);
  const available = e.status === "available";
  const plc = sale?.plc ?? plot.plc;
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/plot/${encodeURIComponent(plot.no)}`;
  const close = () => useShowroom.getState().select(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard blocked
    }
  };

  const similar = () => {
    useShowroom.getState().setFilters({ statuses: ["available"], buckets: [bucketOf(plot.areaSqm, buckets)], facings: e.facing ? [e.facing] : [] });
    useShowroom.setState({ selected: null, panel: "filters" });
  };

  return (
    <aside
      key={plot.no}
      className={cn(
        glass,
        "pointer-events-auto absolute z-30 flex flex-col overflow-hidden",
        "inset-x-0 bottom-0 max-h-[56dvh] rounded-t-3xl",
        "lg:inset-x-auto lg:top-3 lg:right-3 lg:bottom-3 lg:max-h-none lg:w-[min(400px,34vw)] lg:rounded-3xl",
      )}
      aria-label={`Plot ${plot.no} details`}
    >
      <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-slate-900/15 lg:hidden" />
      <header className="flex items-start justify-between gap-3 px-5 pt-3 pb-3 lg:pt-5">
        <div>
          <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">Selected plot</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-semibold tracking-tight">Plot {plot.no}</h2>
            <StatusBadge status={e.status} />
          </div>
          <p className="mt-0.5 text-sm text-slate-500 capitalize">
            {plot.block ? `Block ${plot.block.replace(/^Block\s+/i, "")}` : ""}
            {plot.block ? " · " : ""}
            {e.type}
            {plot.corner ? " · corner" : ""}
          </p>
        </div>
        <button type="button" onClick={close} className="rounded-full p-2 text-slate-500 hover:bg-slate-900/5" aria-label="Close plot details">
          <X className="size-5" />
        </button>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto px-5 pb-5">
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Plot area">
            <span data-testid="plot-area">{formatArea(plot.areaSqm, areaUnit)}</span>
          </Stat>
          <Stat label="Facing">
            {e.facing ? FACING_LABEL[e.facing] : "—"}
            {plot.roadWidthM && <span className="ml-1.5 text-xs font-medium text-slate-500">{formatRoadWidth(plot.roadWidthM, lengthUnit)} road</span>}
          </Stat>
          <Stat label="Size">{plot.dims || `${plot.edges.length} sides`}</Stat>
          <Stat label="PLC">{plc.length ? plc.map((x) => `${x.label} ${x.pct}%`).join(", ") : "None"}</Stat>
        </div>

        {project.showPrice && sale?.price ? (
          <div className="rounded-2xl border border-slate-900/10 p-4">
            <p className="text-xs text-slate-500">Price{plc.length ? ` incl. ${plcTotalPct(plc)}% PLC` : ""}</p>
            <p className="text-2xl font-semibold tracking-tight" title={formatINR(sale.price)}>
              {formatINRShort(sale.price)}
            </p>
            {sale.rate ? (
              <p className="text-xs text-slate-500">
                {formatINR(sale.rate)} / {project.rateUnit === "sqyd" ? "sq yd" : project.rateUnit === "sqft" ? "sq ft" : "sq m"} · taxes and registration extra
              </p>
            ) : null}
          </div>
        ) : null}

        {!available && (
          <div className="rounded-2xl p-3 text-sm" style={{ backgroundColor: `${STATUS_META[e.status].color}14` }}>
            <p className="font-medium">This plot is {STATUS_META[e.status].label.toLowerCase()}.</p>
            <button type="button" onClick={similar} className="mt-1 text-sm font-semibold text-[var(--brand)] underline-offset-2 hover:underline">
              Show similar available plots
            </button>
          </div>
        )}

        <section>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">Dimensions</h3>
            <Segmented<LengthUnit>
              size="sm"
              value={lengthUnit}
              onChange={(v) => useShowroom.setState({ lengthUnit: v })}
              options={[
                { value: "ft", label: "ft" },
                { value: "m", label: "m" },
              ]}
            />
          </div>
          <div className="rounded-2xl bg-white p-2 ring-1 ring-slate-900/5 [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
          <div className="mt-2 flex justify-center">
            <Segmented size="sm" value={areaUnit} onChange={(v) => useShowroom.setState({ areaUnit: v })} options={[
              { value: "sqyd", label: "sq yd" },
              { value: "sqft", label: "sq ft" },
              { value: "sqm", label: "sq m" },
            ]} />
          </div>
        </section>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => useShowroom.setState({ panel: "visit", enquiryPlot: plot.no })}
            className="h-12 w-full rounded-2xl bg-[var(--brand)] text-sm font-semibold text-white shadow-lg shadow-black/10 transition hover:brightness-110"
          >
            Enquire about this plot
          </button>
          <div className="grid grid-cols-2 gap-2">
            {project.whatsapp ? (
              <a
                href={whatsappLink(project.whatsapp, `Hi, I'm interested in Plot ${plot.no} (${formatArea(plot.areaSqm, areaUnit)}) at ${project.name}. ${url}`)}
                target="_blank"
                rel="noreferrer"
                onClick={() => trackClick("whatsapp_click", plot.no)}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-2xl border border-slate-900/10 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50"
              >
                <MessageCircle className="size-4" /> WhatsApp
              </a>
            ) : (
              <span />
            )}
            <button type="button" onClick={copy} className="inline-flex h-11 items-center justify-center gap-2 rounded-2xl border border-slate-900/10 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50">
              {copied ? <Check className="size-4" /> : <Link2 className="size-4" />} {copied ? "Copied" : "Copy link"}
            </button>
          </div>
        </div>

        <section className="rounded-2xl border border-slate-900/10">
          <button type="button" onClick={() => setEmiOpen((o) => !o)} className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold" aria-expanded={emiOpen}>
            <span className="inline-flex items-center gap-2">
              <Calculator className="size-4 text-[var(--brand)]" /> EMI calculator
            </span>
            <ChevronDown className={cn("size-4 transition", emiOpen && "rotate-180")} />
          </button>
          {emiOpen && (
            <div className="border-t border-slate-900/5 p-4">
              <EmiCalculator price={project.showPrice ? (sale?.price ?? null) : null} />
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
