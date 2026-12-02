import { Suspense } from "react";

import { requireStaff } from "@/lib/server/staff";
import { db, publicMediaUrl } from "@/lib/server/db";

import { AdminLoading } from "../Loading";
import { ContentEditor } from "./ContentEditor";

export default function ContentPage() {
  return (
    <Suspense fallback={<AdminLoading label="Loading content…" />}>
      <ContentData />
    </Suspense>
  );
}

async function ContentData() {
  await requireStaff();
  const sql = db();
  const [amenities, places, media, pois] = await Promise.all([
    sql`select id, name, description, icon, sort_order, visible from amenities order by sort_order`,
    sql`select id, name, description, icon, position, camera, sort_order, visible from places order by sort_order`,
    sql<{ storage_path: string | null; external_url: string | null }[]>`
      select id, kind, storage_path, external_url, title, caption, sort_order, visible from media order by sort_order`,
    sql`select id, category, name, lat, lng, drive_minutes, featured, visible, sort_order from pois order by sort_order`,
  ]);
  return (
    <ContentEditor
      amenities={[...amenities]}
      places={[...places]}
      media={media.map((m) => ({ ...m, preview: m.storage_path ? publicMediaUrl(m.storage_path) : m.external_url }))}
      pois={[...pois]}
    />
  );
}
