import { Suspense } from "react";

import { requireStaff } from "@/lib/server/staff";
import { publicMediaUrl } from "@/lib/server/db";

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
  const { db } = await requireStaff();
  const [amenities, places, media, pois] = await Promise.all([
    db.from("amenities").select("id,name,description,icon,sort_order,visible").order("sort_order"),
    db.from("places").select("id,name,description,icon,position,camera,sort_order,visible").order("sort_order"),
    db.from("media").select("id,kind,storage_path,external_url,title,caption,sort_order,visible").order("sort_order"),
    db.from("pois").select("id,category,name,lat,lng,drive_minutes,featured,visible,sort_order").order("sort_order"),
  ]);
  for (const r of [amenities, places, media, pois]) if (r.error) throw new Error(r.error.message);
  return (
    <ContentEditor
      amenities={amenities.data ?? []}
      places={places.data ?? []}
      media={(media.data ?? []).map((m) => ({ ...m, preview: m.storage_path ? publicMediaUrl(m.storage_path) : m.external_url }))}
      pois={pois.data ?? []}
    />
  );
}
