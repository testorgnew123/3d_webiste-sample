"use client";

import { CheckCircle2, MessageCircle } from "lucide-react";
import { startTransition, useActionState, useState } from "react";

import { submitLead, type LeadState } from "@/app/actions";
import { consentText } from "@/lib/consent";
import { whatsappLink } from "@/lib/domain";
import type { PublicProject } from "@/lib/dto";
import { cn } from "@/lib/utils";

import { getAttribution, trackClick } from "./hooks";
import { Turnstile, TURNSTILE_SITE_KEY } from "./Turnstile";

const input = "h-11 w-full rounded-xl border border-slate-900/12 bg-white px-3 text-sm outline-none transition focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/20";

function Err({ msg }: { msg?: string }) {
  return msg ? <p className="mt-1 text-xs text-red-600">{msg}</p> : null;
}

// The form only mounts inside an opened dialog, so these run in the browser.
function isoToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function readAttribution() {
  const a = getAttribution();
  return { ref: a.ref, utm: JSON.stringify(a.utm), path: window.location.pathname };
}

export function LeadForm({ project, plotNo }: { project: PublicProject; plotNo: string | null }) {
  const [state, action, pending] = useActionState<LeadState, FormData>(submitLead, null);
  const [today] = useState(isoToday);
  const [attr] = useState(readAttribution);
  // Turnstile tokens are single-use. Field errors are caught before the token is checked,
  // but any other server error may have spent it, so those remount the widget for a new one.
  const widgetKey = state && !state.ok && !state.fields ? `retry:${state.error}` : "first";
  const [verifiedFor, setVerifiedFor] = useState<string | null>(null);
  const verified = !TURNSTILE_SITE_KEY || verifiedFor === widgetKey;

  if (state?.ok) {
    const msg = `Hi, I'm ${state.name}. I just sent an enquiry${plotNo ? ` for Plot ${plotNo}` : ""} at ${project.name}.`;
    return (
      <div className="space-y-4 py-2 text-center" role="status">
        <CheckCircle2 className="mx-auto size-12 text-[var(--brand)]" />
        <div>
          <p className="text-lg font-semibold">Thank you{state.name ? `, ${state.name.split(" ")[0]}` : ""}!</p>
          <p className="text-sm text-slate-600">Our team will call you shortly.</p>
        </div>
        {project.whatsapp && (
          <a
            href={whatsappLink(project.whatsapp, msg)}
            target="_blank"
            rel="noreferrer"
            onClick={() => trackClick("whatsapp_click", plotNo)}
            className="inline-flex h-11 items-center gap-2 rounded-full bg-[#1fa855] px-5 text-sm font-semibold text-white"
          >
            <MessageCircle className="size-4" /> Continue on WhatsApp
          </a>
        )}
      </div>
    );
  }

  const fields = state && !state.ok ? (state.fields ?? {}) : {};
  const kind = plotNo ? "plot_enquiry" : "site_visit";

  return (
    <form
      className="space-y-3"
      noValidate
      onSubmit={(e) => {
        // Dispatch manually: a plain `action` prop resets every field after the
        // server responds, which would wipe the visitor's input on a validation error.
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="plotNo" value={plotNo ?? ""} />
      <input type="hidden" name="ref" value={attr.ref} />
      <input type="hidden" name="utm" value={attr.utm} />
      <input type="hidden" name="path" value={attr.path} />
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Company
          <input type="text" name="company" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <div>
        <label className="mb-1 block text-xs font-medium text-slate-600" htmlFor="lead-name">
          Full name
        </label>
        <input id="lead-name" name="name" autoComplete="name" required className={cn(input, fields.name && "border-red-400")} />
        <Err msg={fields.name} />
      </div>
      <div>
        <label className="mb-1 block text-xs font-medium text-slate-600" htmlFor="lead-phone">
          Mobile number
        </label>
        <div className={cn(input, "flex items-center gap-2 px-0 pl-3", fields.phone && "border-red-400")}>
          <span className="text-sm text-slate-500">+91</span>
          <input id="lead-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel-national" required className="h-full flex-1 bg-transparent pr-3 text-sm outline-none" />
        </div>
        <Err msg={fields.phone} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600" htmlFor="lead-email">
            Email <span className="text-slate-400">(optional)</span>
          </label>
          <input id="lead-email" name="email" type="email" autoComplete="email" className={cn(input, fields.email && "border-red-400")} />
          <Err msg={fields.email} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600" htmlFor="lead-date">
            Visit date <span className="text-slate-400">(optional)</span>
          </label>
          <input id="lead-date" name="preferredDate" type="date" min={today || undefined} className={input} />
        </div>
      </div>
      <div>
        <label className="mb-1 block text-xs font-medium text-slate-600" htmlFor="lead-msg">
          Message <span className="text-slate-400">(optional)</span>
        </label>
        <textarea id="lead-msg" name="message" rows={2} maxLength={2000} className={cn(input, "h-auto py-2")} />
      </div>
      <label className={cn("flex gap-2.5 text-xs leading-snug text-slate-600", fields.consent && "text-red-600")}>
        <input type="checkbox" name="consent" className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]" />
        <span>{consentText(project.builderName)}</span>
      </label>
      <Turnstile key={widgetKey} onToken={(ok) => setVerifiedFor(ok ? widgetKey : null)} />
      {state && !state.ok && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending || !verified}
        className="h-12 w-full rounded-2xl bg-[var(--brand)] text-sm font-semibold text-white shadow-lg shadow-black/10 transition hover:brightness-110 disabled:opacity-60"
      >
        {pending ? "Sending…" : !verified ? "Verifying…" : plotNo ? `Enquire about Plot ${plotNo}` : "Request a site visit"}
      </button>
    </form>
  );
}
