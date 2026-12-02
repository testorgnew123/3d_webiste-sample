import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import type { XY } from "@/lib/domain";
import { STATUS_CODE, toPlotSales, toPublicProject, type PlotRow, type PlotSale, type ProjectRow, type PublicProject, type StatusSnapshot } from "@/lib/dto";

import { publicMediaUrl, serviceDb } from "./db";
import { layout } from "./layout";

// Cache tags. Admin actions call updateTag() with these after every save.
export const TAGS = { project: "project", plots: "plots", content: "content" } as const;

export interface Amenity {
  id: string;
  name: string;
  description: string;
  icon: string;
}

export interface PlaceCamera {
  azimuthDeg: number;
  polarDeg: number;
  distance: number;
}

export interface Place {
  id: string;
  name: string;
  description: string;
  icon: string;
  position: XY;
  camera: PlaceCamera | null;
}

export interface MediaItem {
  id: string;
  kind: "image" | "video" | "brochure" | "logo";
  url: string;
  title: string;
  caption: string;
}

export interface Poi {
  id: string;
  category: string;
  name: string;
  lat: number;
  lng: number;
  driveMinutes: number | null;
  featured: boolean;
}

export interface PublicContent {
  amenities: Amenity[];
  places: Place[];
  media: MediaItem[];
  pois: Poi[];
}

const PROJECT_COLUMNS =
  "name,tagline,builder_name,location_label,address,description,rera_number,rera_url,approval_number,disclaimer,whatsapp,phone,email,lead_notify_email,show_price,rate_unit,default_rate,theme,control_points";

async function projectRow(): Promise<ProjectRow> {
  const { data, error } = await serviceDb().from("project").select(PROJECT_COLUMNS).eq("id", 1).single();
  if (error) throw new Error(`project settings: ${error.message}`);
  return data as ProjectRow;
}

export async function getPublicProject(): Promise<PublicProject> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAGS.project);
  return toPublicProject(await projectRow());
}

export async function getPlotSales(): Promise<PlotSale[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(TAGS.plots, TAGS.project);
  const [project, plots] = await Promise.all([
    projectRow(),
    serviceDb().from("plots").select("plot_no,active,status,rate,price,plc,facing_override,type_override"),
  ]);
  if (plots.error) throw new Error(`plots: ${plots.error.message}`);
  return toPlotSales(plots.data as PlotRow[], project, layout);
}

/** Live status for polling clients. Short-lived; the CDN adds s-maxage on top. */
export async function getStatusSnapshot(): Promise<StatusSnapshot> {
  "use cache";
  cacheLife({ stale: 10, revalidate: 10, expire: 60 });
  cacheTag(TAGS.plots);
  const { data, error } = await serviceDb().from("plots").select("plot_no,status,updated_at").eq("active", true);
  if (error) throw new Error(`status: ${error.message}`);
  const rows = data as { plot_no: string; status: keyof typeof STATUS_CODE; updated_at: string }[];
  const at = rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), "");
  return { at, plots: rows.map((r) => [r.plot_no, STATUS_CODE[r.status]]) };
}

export async function getPublicContent(): Promise<PublicContent> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAGS.content);
  const db = serviceDb();
  const [amenities, places, media, pois] = await Promise.all([
    db.from("amenities").select("id,name,description,icon").eq("visible", true).order("sort_order"),
    db.from("places").select("id,name,description,icon,position,camera").eq("visible", true).order("sort_order"),
    db.from("media").select("id,kind,storage_path,external_url,title,caption").eq("visible", true).order("sort_order"),
    db.from("pois").select("id,category,name,lat,lng,drive_minutes,featured").eq("visible", true).order("sort_order"),
  ]);
  for (const r of [amenities, places, media, pois]) if (r.error) throw new Error(`content: ${r.error.message}`);
  return {
    amenities: amenities.data as Amenity[],
    places: (places.data ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      icon: p.icon,
      position: p.position as XY,
      camera: (p.camera as PlaceCamera | null) ?? null,
    })),
    media: (media.data ?? []).map((m) => ({
      id: m.id,
      kind: m.kind,
      url: m.storage_path ? publicMediaUrl(m.storage_path) : (m.external_url as string),
      title: m.title,
      caption: m.caption,
    })),
    pois: (pois.data ?? []).map((p) => ({
      id: p.id,
      category: p.category,
      name: p.name,
      lat: p.lat,
      lng: p.lng,
      driveMinutes: p.drive_minutes,
      featured: p.featured,
    })),
  };
}
