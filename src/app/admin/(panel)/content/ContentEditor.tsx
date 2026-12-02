"use client";

import { Camera, Plus, Save, Trash2, Upload } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { ICONS } from "@/components/showroom/ui";
import type { Layout } from "@/lib/domain";
import { MEDIA_MAX_BYTES, MEDIA_TYPES } from "@/lib/media";
import { cn } from "@/lib/utils";
import { sceneApi } from "@/scene/api";

import { deleteContent, saveContent, type ContentTable } from "../../actions";

const Scene = dynamic(() => import("@/scene/Scene"), { ssr: false });

/** Photos over the upload limit are re-encoded as JPEG, at most 2560 px on the long side. */
async function shrinkImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size <= MEDIA_MAX_BYTES) return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.85, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= MEDIA_MAX_BYTES) return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg" });
  }
  return file; // still too big: the server refuses it with a clear message
}

const input = "h-9 w-full rounded-lg border border-slate-900/15 bg-white px-2.5 text-sm outline-none focus:border-slate-900/50";
const PLACE_ICONS = ["gate", "park", "club", "temple", "water", "shop", "sport", "pin"];
const POI_CATS = ["school", "hospital", "transport", "shopping", "airport", "temple", "recreation", "office", "other"];

type Item = Record<string, unknown> & { id?: string };

function L({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block space-y-1", className)}>
      <span className="text-[11px] font-medium text-slate-500">{label}</span>
      {children}
    </label>
  );
}

/** Card with save / delete wired to the content actions. `toPayload` maps the draft to the DB row. */
function ItemCard({ table, item, toPayload, onSaved, onDeleted, children }: { table: ContentTable; item: Item; toPayload: (d: Item) => unknown; onSaved: (id: string) => void; onDeleted: () => void; children: ReactNode }) {
  const [pending, start] = useTransition();
  return (
    <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-900/5">
      <div className="grid gap-3 md:grid-cols-6">{children}</div>
      <div className="mt-3 flex justify-end gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              if (!item.id) return onDeleted();
              if (!window.confirm("Delete this item? This cannot be undone.")) return;
              const res = await deleteContent(table, item.id);
              if (res.ok) onDeleted();
              else toast.error(res.error);
            })
          }
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-900/15 px-3 text-sm"
        >
          <Trash2 className="size-4" /> {item.id ? "Delete" : "Discard"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await saveContent(table, toPayload(item));
              if (res.ok) {
                onSaved(res.id);
                toast.success("Saved. Live on the showroom within a minute.");
              } else toast.error(res.error);
            })
          }
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-white"
        >
          <Save className="size-4" /> Save
        </button>
      </div>
    </div>
  );
}

function useList(initial: Item[]) {
  const [items, setItems] = useState<Item[]>(initial);
  const update = (i: number, patch: Item) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const remove = (i: number) => setItems((xs) => xs.filter((_, j) => j !== i));
  return { items, setItems, update, remove };
}

const n = (v: unknown, d = 0) => (v === "" || v === null || v === undefined || Number.isNaN(Number(v)) ? d : Number(v));

export function ContentEditor({ amenities, places, media, pois }: { amenities: Item[]; places: Item[]; media: Item[]; pois: Item[] }) {
  const [tab, setTab] = useState<"amenities" | "places" | "media" | "pois">("amenities");
  const tabs = [
    ["amenities", `Amenities (${amenities.length})`],
    ["places", `Tour places (${places.length})`],
    ["media", `Gallery & brochure (${media.length})`],
    ["pois", `Nearby places (${pois.length})`],
  ] as const;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Content</h1>
      <div className="flex flex-wrap gap-1 rounded-xl bg-slate-900/5 p-1">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id)} className={cn("rounded-lg px-3 py-1.5 text-sm font-medium", tab === id ? "bg-white shadow-sm" : "text-slate-600")}>
            {label}
          </button>
        ))}
      </div>
      {tab === "amenities" && <Amenities initial={amenities} />}
      {tab === "places" && <Places initial={places} />}
      {tab === "media" && <MediaTab initial={media} />}
      {tab === "pois" && <Pois initial={pois} />}
    </div>
  );
}

function Amenities({ initial }: { initial: Item[] }) {
  const { items, setItems, update, remove } = useList(initial);
  return (
    <div className="space-y-3">
      {items.map((it, i) => (
        <ItemCard
          key={(it.id as string) ?? `new-${i}`}
          table="amenities"
          item={it}
          onSaved={(id) => update(i, { id })}
          onDeleted={() => remove(i)}
          toPayload={(d) => ({ id: d.id, name: d.name, description: d.description ?? "", icon: d.icon ?? "sparkles", sort_order: n(d.sort_order), visible: d.visible !== false })}
        >
          <L label="Name" className="md:col-span-2">
            <input className={input} value={String(it.name ?? "")} onChange={(e) => update(i, { name: e.target.value })} />
          </L>
          <L label="Description" className="md:col-span-2">
            <input className={input} value={String(it.description ?? "")} onChange={(e) => update(i, { description: e.target.value })} />
          </L>
          <L label="Icon">
            <select className={input} value={String(it.icon ?? "sparkles")} onChange={(e) => update(i, { icon: e.target.value })}>
              {Object.keys(ICONS).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </L>
          <div className="flex items-end gap-3">
            <L label="Order">
              <input className={input} value={String(it.sort_order ?? 0)} inputMode="numeric" onChange={(e) => update(i, { sort_order: e.target.value })} />
            </L>
            <label className="flex h-9 items-center gap-1.5 text-sm">
              <input type="checkbox" checked={it.visible !== false} onChange={(e) => update(i, { visible: e.target.checked })} /> Show
            </label>
          </div>
        </ItemCard>
      ))}
      <button type="button" onClick={() => setItems((xs) => [...xs, { name: "", description: "", icon: "sparkles", sort_order: xs.length + 1, visible: true }])} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-900/15 bg-white px-3 text-sm font-medium">
        <Plus className="size-4" /> Add amenity
      </button>
    </div>
  );
}

function Places({ initial }: { initial: Item[] }) {
  const { items, setItems, update, remove } = useList(
    initial.map((p) => {
      const pos = (p.position as [number, number]) ?? [0, 0];
      const cam = (p.camera as { azimuthDeg: number; polarDeg: number; distance: number } | null) ?? null;
      return { ...p, x: pos[0], y: pos[1], azimuthDeg: cam?.azimuthDeg ?? "", polarDeg: cam?.polarDeg ?? "", distance: cam?.distance ?? "" };
    }),
  );
  const [layout, setLayout] = useState<Layout | null>(null);
  useEffect(() => {
    import("@/data/layout.json").then((m) => setLayout(m.default as unknown as Layout));
  }, []);

  const capture = (i: number) => {
    const pose = sceneApi.current?.capture();
    if (!pose) return void toast.error("The 3D view is still loading.");
    update(i, { x: pose.target[0], y: pose.target[1], azimuthDeg: pose.azimuthDeg, polarDeg: pose.polarDeg, distance: pose.distance });
    toast.success("Camera captured. Save to publish.");
  };

  return (
    <div className="space-y-3">
      <div className="relative h-[420px] overflow-hidden rounded-2xl bg-[#eceee8] ring-1 ring-slate-900/5">
        {layout ? <Scene layout={layout} gates={[]} accent="#0f766e" onReady={() => {}} /> : <p className="p-6 text-sm text-slate-500">Loading 3D view…</p>}
        <p className="pointer-events-none absolute top-3 left-3 rounded-full bg-white/90 px-3 py-1 text-xs text-slate-600">
          Frame a place in this view, then press “Use current view” on its card.
        </p>
      </div>
      {items.map((it, i) => (
        <ItemCard
          key={(it.id as string) ?? `new-${i}`}
          table="places"
          item={it}
          onSaved={(id) => update(i, { id })}
          onDeleted={() => remove(i)}
          toPayload={(d) => ({
            id: d.id,
            name: d.name,
            description: d.description ?? "",
            icon: d.icon ?? "pin",
            position: [n(d.x), n(d.y)],
            camera: d.distance === "" || d.distance === undefined ? null : { azimuthDeg: n(d.azimuthDeg), polarDeg: n(d.polarDeg, 55), distance: n(d.distance, 70) },
            sort_order: n(d.sort_order),
            visible: d.visible !== false,
          })}
        >
          <L label="Name" className="md:col-span-2">
            <input className={input} value={String(it.name ?? "")} onChange={(e) => update(i, { name: e.target.value })} />
          </L>
          <L label="Description" className="md:col-span-3">
            <input className={input} value={String(it.description ?? "")} onChange={(e) => update(i, { description: e.target.value })} />
          </L>
          <L label="Icon">
            <select className={input} value={String(it.icon ?? "pin")} onChange={(e) => update(i, { icon: e.target.value })}>
              {PLACE_ICONS.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </L>
          <L label="Position x / y (m)" className="md:col-span-2">
            <div className="flex gap-2">
              <input className={input} value={String(it.x ?? "")} onChange={(e) => update(i, { x: e.target.value })} aria-label="x" />
              <input className={input} value={String(it.y ?? "")} onChange={(e) => update(i, { y: e.target.value })} aria-label="y" />
            </div>
          </L>
          <L label="Camera azimuth / tilt / distance" className="md:col-span-3">
            <div className="flex gap-2">
              <input className={input} value={String(it.azimuthDeg ?? "")} onChange={(e) => update(i, { azimuthDeg: e.target.value })} aria-label="azimuth" />
              <input className={input} value={String(it.polarDeg ?? "")} onChange={(e) => update(i, { polarDeg: e.target.value })} aria-label="tilt" />
              <input className={input} value={String(it.distance ?? "")} onChange={(e) => update(i, { distance: e.target.value })} aria-label="distance" />
            </div>
          </L>
          <div className="flex items-end gap-2">
            <button type="button" onClick={() => capture(i)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-900/15 px-2.5 text-sm">
              <Camera className="size-4" /> Use current view
            </button>
          </div>
        </ItemCard>
      ))}
      <button type="button" onClick={() => setItems((xs) => [...xs, { name: "", description: "", icon: "pin", x: 0, y: 0, azimuthDeg: "", polarDeg: "", distance: "", sort_order: xs.length + 1, visible: true }])} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-900/15 bg-white px-3 text-sm font-medium">
        <Plus className="size-4" /> Add place
      </button>
    </div>
  );
}

function MediaTab({ initial }: { initial: Item[] }) {
  const router = useRouter();
  const { items, setItems, update, remove } = useList(initial);
  const [uploading, setUploading] = useState(false);

  const upload = async (files: FileList) => {
    setUploading(true);
    try {
      for (const original of Array.from(files)) {
        const file = await shrinkImage(original);
        const body = new FormData();
        body.append("file", file);
        const res = await fetch("/admin/media", { method: "POST", body });
        const out = (await res.json().catch(() => ({}))) as { key?: string; kind?: string; error?: string };
        if (!res.ok || !out.key) {
          toast.error(out.error ?? `${original.name}: upload failed. Files must be under 4 MB.`);
          continue;
        }
        const saved = await saveContent("media", { kind: out.kind, storage_path: out.key, external_url: null, title: original.name.replace(/\.[^.]+$/, ""), caption: "", sort_order: items.length + 1, visible: true });
        if (!saved.ok) toast.error(saved.error);
      }
      router.refresh();
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-3">
      <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-slate-900/15 bg-white p-6 text-sm text-slate-600 hover:border-slate-900/30">
        <Upload className="size-5" />
        {uploading ? "Uploading…" : "Upload photos or a brochure (PDF), up to 4 MB each"}
        <span className="text-xs text-slate-500">Large photos are shrunk automatically. For videos, add a YouTube or Drive link to an item instead.</span>
        <input type="file" multiple accept={Object.keys(MEDIA_TYPES).join(",")} hidden disabled={uploading} onChange={(e) => e.target.files && upload(e.target.files).finally(() => (e.target.value = ""))} />
      </label>
      {items.map((it, i) => (
        <ItemCard
          key={(it.id as string) ?? `new-${i}`}
          table="media"
          item={it}
          onSaved={(id) => update(i, { id })}
          onDeleted={() => remove(i)}
          toPayload={(d) => ({ id: d.id, kind: d.kind, storage_path: d.storage_path ?? null, external_url: d.external_url || null, title: d.title ?? "", caption: d.caption ?? "", sort_order: n(d.sort_order), visible: d.visible !== false })}
        >
          <div className="md:col-span-1">
            {it.kind === "image" && typeof it.preview === "string" ? (
              // eslint-disable-next-line @next/next/no-img-element -- storage preview
              <img src={it.preview} alt="" className="h-20 w-full rounded-lg object-cover" />
            ) : (
              <div className="grid h-20 place-items-center rounded-lg bg-slate-100 text-xs text-slate-500 uppercase">{String(it.kind)}</div>
            )}
          </div>
          <L label="Type">
            <select className={input} value={String(it.kind)} onChange={(e) => update(i, { kind: e.target.value })}>
              <option value="image">image</option>
              <option value="video">video</option>
              <option value="brochure">brochure</option>
              <option value="logo">logo</option>
            </select>
          </L>
          <L label="Title">
            <input className={input} value={String(it.title ?? "")} onChange={(e) => update(i, { title: e.target.value })} />
          </L>
          <L label="Caption" className="md:col-span-2">
            <input className={input} value={String(it.caption ?? "")} onChange={(e) => update(i, { caption: e.target.value })} />
          </L>
          <div className="flex items-end gap-3">
            <L label="Order">
              <input className={input} value={String(it.sort_order ?? 0)} inputMode="numeric" onChange={(e) => update(i, { sort_order: e.target.value })} />
            </L>
            <label className="flex h-9 items-center gap-1.5 text-sm">
              <input type="checkbox" checked={it.visible !== false} onChange={(e) => update(i, { visible: e.target.checked })} /> Show
            </label>
          </div>
          {!it.storage_path && (
            <L label="Video link (YouTube etc.)" className="md:col-span-6">
              <input className={input} value={String(it.external_url ?? "")} onChange={(e) => update(i, { external_url: e.target.value })} placeholder="https://…" />
            </L>
          )}
        </ItemCard>
      ))}
      <button type="button" onClick={() => setItems((xs) => [...xs, { kind: "video", storage_path: null, external_url: "", title: "", caption: "", sort_order: xs.length + 1, visible: true }])} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-900/15 bg-white px-3 text-sm font-medium">
        <Plus className="size-4" /> Add video link
      </button>
    </div>
  );
}

function Pois({ initial }: { initial: Item[] }) {
  const { items, setItems, update, remove } = useList(initial);
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">Add landmarks buyers care about. Copy coordinates from Google Maps (right-click a spot → the numbers at the top). Distance is calculated automatically.</p>
      {items.map((it, i) => (
        <ItemCard
          key={(it.id as string) ?? `new-${i}`}
          table="pois"
          item={it}
          onSaved={(id) => update(i, { id })}
          onDeleted={() => remove(i)}
          toPayload={(d) => ({
            id: d.id,
            category: d.category,
            name: d.name,
            lat: n(d.lat),
            lng: n(d.lng),
            drive_minutes: d.drive_minutes === "" || d.drive_minutes === null || d.drive_minutes === undefined ? null : n(d.drive_minutes),
            featured: !!d.featured,
            visible: d.visible !== false,
            sort_order: n(d.sort_order),
          })}
        >
          <L label="Name" className="md:col-span-2">
            <input className={input} value={String(it.name ?? "")} onChange={(e) => update(i, { name: e.target.value })} />
          </L>
          <L label="Category">
            <select className={input} value={String(it.category ?? "other")} onChange={(e) => update(i, { category: e.target.value })}>
              {POI_CATS.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </L>
          <L label="Latitude, longitude" className="md:col-span-2">
            <input
              className={input}
              value={`${it.lat ?? ""}${it.lat !== undefined && it.lat !== "" ? ", " : ""}${it.lng ?? ""}`}
              onChange={(e) => {
                const [lat, lng] = e.target.value.split(",").map((s) => s.trim());
                update(i, { lat: lat ?? "", lng: lng ?? "" });
              }}
              placeholder="26.8017, 75.6810"
            />
          </L>
          <L label="Drive (min)">
            <input className={input} value={String(it.drive_minutes ?? "")} inputMode="numeric" onChange={(e) => update(i, { drive_minutes: e.target.value })} />
          </L>
          <div className="flex items-end gap-3">
            <label className="flex h-9 items-center gap-1.5 text-sm">
              <input type="checkbox" checked={!!it.featured} onChange={(e) => update(i, { featured: e.target.checked })} /> Featured
            </label>
            <label className="flex h-9 items-center gap-1.5 text-sm">
              <input type="checkbox" checked={it.visible !== false} onChange={(e) => update(i, { visible: e.target.checked })} /> Show
            </label>
          </div>
        </ItemCard>
      ))}
      <button type="button" onClick={() => setItems((xs) => [...xs, { category: "school", name: "", lat: "", lng: "", drive_minutes: "", featured: false, visible: true, sort_order: xs.length + 1 }])} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-900/15 bg-white px-3 text-sm font-medium">
        <Plus className="size-4" /> Add nearby place
      </button>
    </div>
  );
}
