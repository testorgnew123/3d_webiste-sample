"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { FACINGS, STATUSES } from "@/lib/domain";
import { findPlot } from "@/lib/server/layout";
import { TAGS } from "@/lib/server/public-data";
import { auth, authConfigured } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { clientIpHash } from "@/lib/server/leads";
import { deleteMedia } from "@/lib/server/media-store";
import { staffOrNull } from "@/lib/server/staff";

export type Result<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };

const SIGNED_OUT = { ok: false as const, error: "Your session has ended. Please sign in again." };
const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Invalid value";
const failed = (e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : String(e) });

/** Partial updates write only the fields that were sent. */
function defined<T extends object>(o: T): Record<string, unknown> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
}

// ---------------------------------------------------------------- auth

const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export async function signIn(_prev: { error: string } | null, fd: FormData): Promise<{ error: string } | null> {
  const email = String(fd.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };
  if (!authConfigured()) return { error: "Admin login isn't set up yet: add the Neon Auth settings (see the README)." };

  // Brute-force throttle: 5 failures per email, 10 per network, in 15 minutes.
  const sql = db();
  const ipHash = await clientIpHash();
  const since = new Date(Date.now() - LOGIN_WINDOW_MS).toISOString();
  const [fails] = await sql<{ by_email: number; by_ip: number }[]>`
    select count(*) filter (where email = ${email})::int as by_email,
           count(*) filter (where ip_hash = ${ipHash})::int as by_ip
    from login_attempts where created_at >= ${since}`;
  if (fails.by_email >= 5 || fails.by_ip >= 10) return { error: "Too many failed sign-ins. Please wait 15 minutes and try again." };

  const { data, error } = await auth().signIn.email({ email, password });
  if (error || !data?.user) {
    await sql`insert into login_attempts (email, ip_hash) values (${email}, ${ipHash})`;
    return { error: "Email or password is incorrect." };
  }
  const [staff] = await sql`select 1 from staff where user_id = ${data.user.id}`;
  if (!staff) {
    await auth().signOut();
    return { error: "This account does not have admin access." };
  }
  await sql`delete from login_attempts where email = ${email} or created_at < now() - interval '1 day'`;
  redirect("/admin");
}

export async function signOut() {
  await auth().signOut();
  redirect("/admin/login");
}

// ---------------------------------------------------------------- plots

const Plc = z.array(z.object({ label: z.string().trim().min(1).max(40), pct: z.number().positive().max(100) })).max(8);

const PlotPatch = z
  .object({
    status: z.enum(STATUSES),
    rate: z.number().nonnegative().max(1e8).nullable(),
    price: z.number().nonnegative().max(1e11).nullable(),
    plc: Plc,
    facing_override: z.enum(FACINGS).nullable(),
    type_override: z.string().trim().min(1).max(40).nullable(),
    notes: z.string().max(2000),
  })
  .partial();

export type PlotPatchInput = z.input<typeof PlotPatch>;

/** Optimistic locking: the write only lands if nobody saved this plot since `version` was read. */
export async function updatePlot(plotNo: string, version: number, patch: PlotPatchInput): Promise<Result<{ version: number }>> {
  const s = await staffOrNull();
  if (!s) return SIGNED_OUT;
  const p = PlotPatch.safeParse(patch);
  if (!p.success) return { ok: false, error: firstIssue(p.error) };
  const sql = db();
  try {
    const rows = await sql<{ version: number }[]>`
      update plots set ${sql(defined({ ...p.data, updated_by: s.userId }))}
      where plot_no = ${plotNo} and version = ${version}
      returning version`;
    if (!rows.length) return { ok: false, error: `Plot ${plotNo} was changed by someone else. Refresh to see the latest values.` };
    updateTag(TAGS.plots);
    return { ok: true, version: rows[0].version };
  } catch (e) {
    return failed(e);
  }
}

export async function bulkSetStatus(plotNos: string[], status: string): Promise<Result<{ count: number }>> {
  const s = await staffOrNull();
  if (!s) return SIGNED_OUT;
  const st = z.enum(STATUSES).safeParse(status);
  const nos = z.array(z.string().max(20)).max(5000).safeParse(plotNos);
  if (!st.success || !nos.success || !nos.data.length) return { ok: false, error: "Pick plots and a status." };
  const sql = db();
  try {
    const rows = await sql`update plots set status = ${st.data}, updated_by = ${s.userId} where plot_no in ${sql(nos.data)} returning plot_no`;
    updateTag(TAGS.plots);
    return { ok: true, count: rows.length };
  } catch (e) {
    return failed(e);
  }
}

const ImportRow = z.object({
  plot_no: z.string().trim().min(1).max(20),
  status: z.enum(STATUSES).optional(),
  rate: z.number().nonnegative().max(1e8).nullable().optional(),
  price: z.number().nonnegative().max(1e11).nullable().optional(),
  plc: Plc.optional(),
});

/** CSV import: only the columns present are written; unknown plot numbers are reported, not created. */
export async function importPlots(rows: unknown[]): Promise<Result<{ updated: number; skipped: string[] }>> {
  const s = await staffOrNull();
  if (!s) return SIGNED_OUT;
  if (!Array.isArray(rows) || rows.length > 5000) return { ok: false, error: "Too many rows." };
  const skipped: string[] = [];
  const valid: z.infer<typeof ImportRow>[] = [];
  rows.forEach((r, i) => {
    const p = ImportRow.safeParse(r);
    if (!p.success) skipped.push(`row ${i + 2}: ${firstIssue(p.error)}`);
    else if (!findPlot(p.data.plot_no)) skipped.push(`row ${i + 2}: plot ${p.data.plot_no} is not on the layout`);
    else valid.push(p.data);
  });
  let updated = 0;
  const sql = db();
  for (let i = 0; i < valid.length; i += 25) {
    const chunk = valid.slice(i, i + 25);
    const results = await Promise.allSettled(
      chunk.map(({ plot_no, ...patch }) => sql`update plots set ${sql(defined({ ...patch, updated_by: s.userId }))} where plot_no = ${plot_no} returning plot_no`),
    );
    results.forEach((r, j) => {
      if (r.status === "rejected") skipped.push(`plot ${chunk[j].plot_no}: ${(r.reason as Error).message}`);
      else if (!r.value.length) skipped.push(`plot ${chunk[j].plot_no}: not found`);
      else updated++;
    });
  }
  if (updated) updateTag(TAGS.plots);
  return { ok: true, updated, skipped };
}

// ---------------------------------------------------------------- leads

const LeadPatch = z.object({ status: z.enum(["new", "contacted", "converted", "closed"]), notes: z.string().max(4000) }).partial();

export async function updateLead(id: string, patch: z.input<typeof LeadPatch>): Promise<Result> {
  const s = await staffOrNull();
  if (!s) return SIGNED_OUT;
  const p = LeadPatch.safeParse(patch);
  if (!p.success || !z.uuid().safeParse(id).success) return { ok: false, error: "Invalid lead update." };
  const fields = defined(p.data);
  if (!Object.keys(fields).length) return { ok: true };
  const sql = db();
  try {
    await sql`update leads set ${sql(fields)} where id = ${id}`;
    return { ok: true };
  } catch (e) {
    return failed(e);
  }
}

// ---------------------------------------------------------------- project settings

const ControlPoint = z.object({
  label: z.string().max(40).default(""),
  local: z.tuple([z.number(), z.number()]),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

const Project = z.object({
  name: z.string().trim().min(1).max(120),
  tagline: z.string().trim().max(200),
  builder_name: z.string().trim().max(120),
  location_label: z.string().trim().max(120),
  address: z.string().trim().max(300),
  description: z.string().trim().max(3000),
  rera_number: z.string().trim().max(120),
  rera_url: z.union([z.literal(""), z.url().max(300)]),
  approval_number: z.string().trim().max(200),
  disclaimer: z.string().trim().max(3000),
  whatsapp: z.union([z.literal(""), z.string().regex(/^\+[1-9]\d{7,14}$/, "WhatsApp number must be in +91XXXXXXXXXX format")]),
  phone: z.string().trim().max(30),
  email: z.union([z.literal(""), z.email()]),
  lead_notify_email: z.union([z.literal(""), z.email()]),
  show_price: z.boolean(),
  rate_unit: z.enum(["sqyd", "sqft", "sqm"]),
  default_rate: z.number().nonnegative().max(1e8).nullable(),
  accent: z.union([z.literal(""), z.string().regex(/^#[0-9a-fA-F]{6}$/, "Accent must be a #rrggbb colour")]),
  control_points: z.array(ControlPoint).max(20),
});

export type ProjectInput = z.input<typeof Project>;

export async function saveProject(input: ProjectInput): Promise<Result> {
  const s = await staffOrNull();
  if (!s) return SIGNED_OUT;
  const p = Project.safeParse(input);
  if (!p.success) return { ok: false, error: firstIssue(p.error) };
  const { accent, ...rest } = p.data;
  const sql = db();
  try {
    await sql`update project set ${sql({ ...rest, theme: accent ? { accent } : {}, updated_at: new Date().toISOString() })} where id = 1`;
  } catch (e) {
    return failed(e);
  }
  updateTag(TAGS.project);
  updateTag(TAGS.plots); // prices depend on show_price and the default rate
  return { ok: true };
}

// ---------------------------------------------------------------- content (amenities, tour places, media, POIs)

const Amenity = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300),
  icon: z.string().max(40),
  sort_order: z.number().int().min(0).max(10000),
  visible: z.boolean(),
});
const Place = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(400),
  icon: z.string().max(40),
  position: z.tuple([z.number(), z.number()]),
  camera: z.object({ azimuthDeg: z.number(), polarDeg: z.number().min(0).max(90), distance: z.number().positive().max(5000) }).nullable(),
  sort_order: z.number().int().min(0).max(10000),
  visible: z.boolean(),
});
const Media = z
  .object({
    id: z.uuid().optional(),
    kind: z.enum(["image", "video", "brochure", "logo"]),
    storage_path: z.string().max(300).nullable(),
    external_url: z.union([z.url().max(500), z.null()]),
    title: z.string().trim().max(120),
    caption: z.string().trim().max(300),
    sort_order: z.number().int().min(0).max(10000),
    visible: z.boolean(),
  })
  .refine((m) => m.storage_path || m.external_url, "Upload a file or give a link");
const Poi = z.object({
  id: z.uuid().optional(),
  category: z.enum(["school", "hospital", "transport", "shopping", "airport", "temple", "recreation", "office", "other"]),
  name: z.string().trim().min(1).max(120),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  drive_minutes: z.number().int().min(0).max(600).nullable(),
  featured: z.boolean(),
  visible: z.boolean(),
  sort_order: z.number().int().min(0).max(10000),
});

const schemas = { amenities: Amenity, places: Place, media: Media, pois: Poi } as const;
export type ContentTable = keyof typeof schemas;

export async function saveContent(table: ContentTable, input: unknown): Promise<Result<{ id: string }>> {
  const s = await staffOrNull();
  if (!s) return SIGNED_OUT;
  if (!Object.hasOwn(schemas, table)) return { ok: false, error: "Unknown content type." };
  const p = schemas[table].safeParse(input);
  if (!p.success) return { ok: false, error: firstIssue(p.error) };
  const { id, ...fields } = p.data as { id?: string } & Record<string, unknown>;
  const row = defined(fields);
  const sql = db();
  try {
    const rows = id
      ? await sql<{ id: string }[]>`update ${sql(table)} set ${sql(row)} where id = ${id} returning id`
      : await sql<{ id: string }[]>`insert into ${sql(table)} ${sql(row)} returning id`;
    if (rows.length !== 1) return { ok: false, error: "That item no longer exists. Refresh the page." };
    updateTag(TAGS.content);
    return { ok: true, id: rows[0].id };
  } catch (e) {
    return failed(e);
  }
}

export async function deleteContent(table: ContentTable, id: string): Promise<Result> {
  const s = await staffOrNull();
  if (!s) return SIGNED_OUT;
  if (!Object.hasOwn(schemas, table) || !z.uuid().safeParse(id).success) return { ok: false, error: "Invalid item." };
  const sql = db();
  try {
    if (table === "media") {
      const [m] = await sql<{ storage_path: string | null }[]>`delete from media where id = ${id} returning storage_path`;
      if (m?.storage_path) await deleteMedia(m.storage_path).catch((e) => console.error("[media] file not deleted", (e as Error).message));
    } else {
      await sql`delete from ${sql(table)} where id = ${id}`;
    }
  } catch (e) {
    return failed(e);
  }
  updateTag(TAGS.content);
  return { ok: true };
}
