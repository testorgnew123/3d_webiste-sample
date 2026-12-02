"use client";

import { useId, useState } from "react";

import { emi, formatINR, formatINRShort } from "@/lib/domain";

function Field({ label, value, onChange, min, max, step, suffix }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step: number; suffix: string }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <label htmlFor={id} className="font-medium text-slate-600">
          {label}
        </label>
        <span className="flex items-center gap-1">
          <input
            type="number"
            inputMode="decimal"
            value={value}
            min={min}
            max={max}
            step={step}
            onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value) || 0)))}
            className="w-16 rounded-md border border-slate-900/10 bg-white px-1.5 py-0.5 text-right text-xs tabular-nums"
            aria-label={label}
          />
          <span className="text-slate-500">{suffix}</span>
        </span>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[var(--brand)]" />
    </div>
  );
}

export function EmiCalculator({ price }: { price: number | null }) {
  const [amount, setAmount] = useState(price ? String(Math.round(price)) : "");
  const [down, setDown] = useState(20);
  const [rate, setRate] = useState(8.75);
  const [years, setYears] = useState(15);
  const principal = Number(amount.replace(/[^\d.]/g, "")) || 0;
  const loan = principal * (1 - down / 100);
  const monthly = emi(loan, rate, years);
  const total = monthly * years * 12;

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <label className="text-xs font-medium text-slate-600" htmlFor="emi-price">
          Plot price
        </label>
        <div className="flex items-center rounded-xl border border-slate-900/10 bg-white px-3">
          <span className="text-sm text-slate-500">₹</span>
          <input
            id="emi-price"
            inputMode="numeric"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))}
            placeholder="Enter plot price"
            className="h-10 flex-1 bg-transparent px-2 text-sm tabular-nums outline-none"
          />
          {principal > 0 && <span className="text-xs text-slate-500">{formatINRShort(principal)}</span>}
        </div>
      </div>
      <Field label="Down payment" value={down} onChange={setDown} min={0} max={90} step={5} suffix="%" />
      <Field label="Interest rate" value={rate} onChange={setRate} min={5} max={16} step={0.05} suffix="% p.a." />
      <Field label="Loan tenure" value={years} onChange={setYears} min={1} max={30} step={1} suffix="years" />
      <div className="rounded-2xl bg-slate-900 p-4 text-white">
        <p className="text-xs text-white/60">Estimated EMI</p>
        <p className="text-2xl font-semibold tabular-nums">{monthly > 0 ? formatINR(monthly) : "—"}<span className="text-sm font-normal text-white/60"> / month</span></p>
        {monthly > 0 && (
          <p className="mt-1 text-xs text-white/60">
            Loan {formatINRShort(loan)} · interest {formatINRShort(total - loan)} over {years} years
          </p>
        )}
      </div>
      <p className="text-[11px] leading-snug text-slate-500">Indicative only. Lender terms, eligibility, stamp duty, registration and other charges are not included.</p>
    </div>
  );
}
