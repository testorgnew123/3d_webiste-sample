"use server";

import { after } from "next/server";
import { z } from "zod";

import { CONSENT_VERSION } from "@/lib/consent";
import { normalizeIndianMobile } from "@/lib/domain";
import { db } from "@/lib/server/db";
import { findPlot } from "@/lib/server/layout";
import { clientIp, clientIpHash, notifyLead, verifyTurnstile } from "@/lib/server/leads";

export type LeadState = { ok: true; name: string } | { ok: false; error: string; fields?: Record<string, string> } | null;

const LeadSchema = z.object({
  kind: z.enum(["site_visit", "plot_enquiry"]),
  name: z.string().trim().min(2, "Please enter your name").max(120),
  phone: z
    .string()
    .transform((v) => normalizeIndianMobile(v))
    .refine((v): v is string => v !== null, "Enter a 10-digit Indian mobile number"),
  email: z.union([z.literal(""), z.email("Enter a valid email").max(200)]),
  message: z.string().trim().max(2000).default(""),
  plotNo: z.string().trim().max(20).default(""),
  preferredDate: z.union([z.literal(""), z.iso.date()]).default(""),
  consent: z.literal("on", { error: "Please agree so we can contact you" }),
  ref: z.string().trim().max(60).default(""),
  utm: z.string().max(600).default("{}"),
  path: z.string().max(200).default(""),
});

const field = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : undefined;
};

export async function submitLead(_prev: LeadState, fd: FormData): Promise<LeadState> {
  // Honeypot: real people never fill the hidden "company" field.
  if (field(fd, "company")) return { ok: true, name: "" };

  const parsed = LeadSchema.safeParse({
    kind: field(fd, "kind"),
    name: field(fd, "name") ?? "",
    phone: field(fd, "phone") ?? "",
    email: field(fd, "email") ?? "",
    message: field(fd, "message"),
    plotNo: field(fd, "plotNo"),
    preferredDate: field(fd, "preferredDate"),
    consent: field(fd, "consent"),
    ref: field(fd, "ref"),
    utm: field(fd, "utm"),
    path: field(fd, "path"),
  });
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) fields[String(issue.path[0])] ??= issue.message;
    return { ok: false, error: "Please check the highlighted fields.", fields };
  }
  const d = parsed.data;

  const ip = await clientIp();
  if (!(await verifyTurnstile(field(fd, "cf-turnstile-response") ?? "", ip))) {
    return { ok: false, error: "Could not verify you are human. Please try again." };
  }

  const sql = db();
  const ipHash = await clientIpHash();
  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  try {
    const [recent] = await sql<{ n: number }[]>`select count(*)::int as n from leads where ip_hash = ${ipHash} and created_at >= ${since}`;
    if (recent.n >= 5) return { ok: false, error: "Too many requests. Please call us or try again in a few minutes." };
  } catch (e) {
    console.error("[lead] rate check failed", (e as Error).message);
  }

  let utm: Record<string, string> = {};
  try {
    const raw = JSON.parse(d.utm) as Record<string, unknown>;
    utm = Object.fromEntries(Object.entries(raw).filter(([k, v]) => /^utm_[a-z]+$/.test(k) && typeof v === "string").map(([k, v]) => [k, String(v).slice(0, 100)]));
  } catch {
    utm = {};
  }
  const plotNo = d.plotNo && findPlot(d.plotNo) ? d.plotNo : null;

  const lead = {
    kind: d.kind,
    name: d.name,
    phone: d.phone,
    email: d.email || null,
    message: d.message,
    plot_no: plotNo,
    preferred_date: d.preferredDate || null,
    consent_version: CONSENT_VERSION,
    utm,
    ref: d.ref || null,
    source_path: d.path || null,
    ip_hash: ipHash,
  };
  try {
    await sql`insert into leads ${sql(lead)}`;
  } catch (e) {
    console.error("[lead] insert failed", (e as Error).message);
    return { ok: false, error: "Something went wrong. Please try again or call us." };
  }

  after(async () => {
    const [project] = await sql<{ name: string; lead_notify_email: string }[]>`select name, lead_notify_email from project where id = 1`;
    await notifyLead({
      to: project?.lead_notify_email ?? "",
      projectName: project?.name ?? "",
      kind: d.kind,
      name: d.name,
      phone: d.phone,
      email: d.email || null,
      plotNo,
      preferredDate: d.preferredDate || null,
      message: d.message,
      ref: d.ref || null,
    });
  });

  return { ok: true, name: d.name };
}
