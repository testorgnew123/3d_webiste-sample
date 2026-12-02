import "server-only";

import { createHash } from "node:crypto";

import { headers } from "next/headers";

import { env } from "./env";

/** Client IP as reported by the hosting proxy. Never stored raw. */
export async function clientIpHash(): Promise<string> {
  const h = await headers();
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  return createHash("sha256").update(`${env.leadHashSalt}:${ip}`).digest("hex").slice(0, 32);
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
}

export async function verifyTurnstile(token: string, ip: string): Promise<boolean> {
  if (!env.turnstileSecret) {
    // Without keys only development may pass; production must be configured.
    return process.env.NODE_ENV !== "production";
  }
  if (!token) return false;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret: env.turnstileSecret, response: token, ...(ip ? { remoteip: ip } : {}) }),
      signal: AbortSignal.timeout(5000),
    });
    const json = (await res.json()) as { success?: boolean };
    return json.success === true;
  } catch {
    return false;
  }
}

export interface LeadEmail {
  to: string;
  projectName: string;
  kind: string;
  name: string;
  phone: string;
  email: string | null;
  plotNo: string | null;
  preferredDate: string | null;
  message: string;
  ref: string | null;
}

/** Instant notification so sales can call back while the lead is warm. */
export async function notifyLead(l: LeadEmail): Promise<void> {
  const lines = [
    `New ${l.kind === "site_visit" ? "site visit request" : "plot enquiry"} — ${l.projectName}`,
    "",
    `Name: ${l.name}`,
    `Phone: ${l.phone}`,
    l.email ? `Email: ${l.email}` : null,
    l.plotNo ? `Plot: ${l.plotNo}` : null,
    l.preferredDate ? `Preferred visit date: ${l.preferredDate}` : null,
    l.ref ? `Referred by: ${l.ref}` : null,
    l.message ? `\n${l.message}` : null,
    "",
    `Open the lead list: ${env.siteUrl}/admin/leads`,
  ].filter((x) => x !== null);
  if (!env.resendApiKey || !env.leadFromEmail || !l.to) {
    console.info("[lead] email not configured; lead saved:", l.kind, l.plotNo ?? "");
    return;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.resendApiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.leadFromEmail, to: [l.to], subject: lines[0], text: lines.join("\n") }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error("[lead] email failed", res.status);
  } catch (e) {
    console.error("[lead] email failed", e);
  }
}
