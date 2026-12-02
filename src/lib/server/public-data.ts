import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import type { XY } from "@/lib/domain";
import { STATUS_CODE, toPlotSales, toPublicProject, type PlotRow, type PlotSale, type ProjectRow, type PublicProject, type StatusSnapshot } from "@/lib/dto";

import { db, publicMediaUrl } from "./db";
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

async function projectRow(): Promise<ProjectRow> {
  const rows = await db()<ProjectRow[]>`
    select name, tagline, builder_name, location_label, address, description, rera_number, rera_url,
           approval_number, disclaimer, whatsapp, phone, email, lead_notify_email, show_price,
           rate_unit, default_rate, theme, control_points
    from project where id = 1`;
  if (rows.length !== 1) throw new Error("project settings: the project row is missing (run npm run db:seed)");
  return { ...rows[0] };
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
    db()<PlotRow[]>`select plot_no, active, status, rate, price, plc, facing_override, type_override from plots`,
  ]);
  return toPlotSales(plots, project, layout);
}

/** Live status for polling clients. Short-lived; the CDN adds s-maxage on top. */
export async function getStatusSnapshot(): Promise<StatusSnapshot> {
  "use cache";
  cacheLife({ stale: 10, revalidate: 10, expire: 60 });
  cacheTag(TAGS.plots);
  const rows = await db()<{ plot_no: string; status: keyof typeof STATUS_CODE; updated_at: string }[]>`
    select plot_no, status, updated_at from plots where active`;
  const at = rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), "");
  return { at, plots: rows.map((r) => [r.plot_no, STATUS_CODE[r.status]]) };
}

export async function getPublicContent(): Promise<PublicContent> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAGS.content);
  const sql = db();
  const [amenities, places, media, pois] = await Promise.all([
    sql<Amenity[]>`select id, name, description, icon from amenities where visible order by sort_order`,
    sql<{ id: string; name: string; description: string; icon: string; position: unknown; camera: unknown }[]>`
      select id, name, description, icon, position, camera from places where visible order by sort_order`,
    sql<{ id: string; kind: MediaItem["kind"]; storage_path: string | null; external_url: string | null; title: string; caption: string }[]>`
      select id, kind, storage_path, external_url, title, caption from media where visible order by sort_order`,
    sql<{ id: string; category: string; name: string; lat: number; lng: number; drive_minutes: number | null; featured: boolean }[]>`
      select id, category, name, lat, lng, drive_minutes, featured from pois where visible order by sort_order`,
  ]);
  return {
    amenities: amenities.map((a) => ({ ...a })),
    places: places.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      icon: p.icon,
      position: p.position as XY,
      camera: (p.camera as PlaceCamera | null) ?? null,
    })),
    media: media.map((m) => ({
      id: m.id,
      kind: m.kind,
      url: m.storage_path ? publicMediaUrl(m.storage_path) : (m.external_url as string),
      title: m.title,
      caption: m.caption,
    })),
    pois: pois.map((p) => ({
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
