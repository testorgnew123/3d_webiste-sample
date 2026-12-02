"use client";

import { AdvancedMarker, APIProvider, InfoWindow, Map, useMap, useMapsLibrary } from "@vis.gl/react-google-maps";
import { Navigation } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import type { Layout, XY } from "@/lib/domain";
import type { PublicProject } from "@/lib/dto";
import { fitGeo, haversine, toLatLng, type GeoFit } from "@/lib/geo-transform";
import type { Poi } from "@/lib/server/public-data";
import { cn } from "@/lib/utils";
import { STATUS_FILL } from "@/scene/palette";

import { effective } from "./filtering";
import { useShowroom } from "./store";
import { glass, Icon } from "./ui";

const CATEGORY_LABEL: Record<string, string> = {
  school: "Schools",
  hospital: "Hospitals",
  transport: "Transport",
  shopping: "Shopping",
  airport: "Airport",
  temple: "Temples",
  recreation: "Recreation",
  office: "Offices",
  other: "Other",
};
const RINGS = [1000, 3000, 5000, 10000];

function centroid(ring: XY[]): XY {
  return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
}

function km(m: number) {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
}

/** Plot and boundary polygons drawn natively on the map (GroundOverlay can't rotate). */
function SiteOverlay({ layout, fit, accent }: { layout: Layout; fit: GeoFit; accent: string }) {
  const map = useMap();
  const maps = useMapsLibrary("maps");
  const core = useMapsLibrary("core");

  useEffect(() => {
    if (!map || !maps || !core) return;
    const path = (ring: XY[]) => ring.map((p) => toLatLng(fit, p));
    const boundary = new maps.Polygon({ map, paths: path(layout.boundary), strokeColor: "#ffffff", strokeWeight: 2, fillColor: "#ece3d0", fillOpacity: 0.35, clickable: false });
    const plots = layout.plots.map((p) => {
      const poly = new maps.Polygon({ map, paths: path(p.polygon), strokeColor: "#3f3527", strokeWeight: 0.6, fillOpacity: 0.85 });
      poly.addListener("click", () => useShowroom.getState().select(p.no));
      return poly;
    });
    const paint = () => {
      const s = useShowroom.getState();
      layout.plots.forEach((p, i) => {
        const sel = p.no === s.selected;
        plots[i].setOptions({ fillColor: sel ? accent : STATUS_FILL[effective(p, s.sales[p.no]).status], strokeColor: sel ? "#0f172a" : "#3f3527", strokeWeight: sel ? 2.5 : 0.6 });
      });
    };
    paint();
    const unsub = useShowroom.subscribe((s, prev) => (s.sales !== prev.sales || s.selected !== prev.selected) && paint());
    const bounds = new core.LatLngBounds();
    path(layout.boundary).forEach((ll) => bounds.extend(ll));
    map.fitBounds(bounds, 80);
    return () => {
      unsub();
      boundary.setMap(null);
      plots.forEach((p) => p.setMap(null));
    };
  }, [map, maps, core, layout, fit, accent]);
  return null;
}

function Rings({ center, radii }: { center: google.maps.LatLngLiteral; radii: number[] }) {
  const map = useMap();
  const maps = useMapsLibrary("maps");
  useEffect(() => {
    if (!map || !maps) return;
    const circles = radii.map((r) => new maps.Circle({ map, center, radius: r, strokeColor: "#ffffff", strokeOpacity: 0.8, strokeWeight: 1.5, fillOpacity: 0, clickable: false }));
    return () => circles.forEach((c) => c.setMap(null));
  }, [map, maps, center, radii]);
  return null;
}

export default function MapView({ layout, project, pois, accent }: { layout: Layout; project: PublicProject; pois: Poi[]; accent: string }) {
  const fit = useMemo(() => (project.controlPoints.length >= 2 ? fitGeo(project.controlPoints) : null), [project.controlPoints]);
  const center = useMemo(() => (fit ? toLatLng(fit, centroid(layout.boundary)) : null), [fit, layout.boundary]);
  const categories = useMemo(() => [...new Set(pois.map((p) => p.category))], [pois]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [rings, setRings] = useState(true);
  const [open, setOpen] = useState<Poi | null>(null);
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";

  if (!fit || !center) {
    return (
      <div className="absolute inset-0 grid place-items-center p-6">
        <p className={cn(glass, "max-w-sm rounded-2xl p-5 text-center text-sm text-slate-600")}>The location map will appear once the site is placed on the map in admin.</p>
      </div>
    );
  }
  const visible = pois.filter((p) => !hidden.includes(p.category)).map((p) => ({ ...p, dist: haversine(center, p) })).sort((a, b) => a.dist - b.dist);
  const ringLabels = RINGS.map((r) => ({ r, pos: { lat: center.lat + r / 111_320, lng: center.lng } }));

  return (
    <div className="absolute inset-0" data-testid="map-view">
      <APIProvider apiKey={apiKey}>
        <Map
          defaultCenter={center}
          defaultZoom={16}
          mapId={process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || "DEMO_MAP_ID"}
          mapTypeId="hybrid"
          gestureHandling="greedy"
          disableDefaultUI
          zoomControl
          className="size-full"
        >
          <SiteOverlay layout={layout} fit={fit} accent={accent} />
          {rings && <Rings center={center} radii={RINGS} />}
          {rings &&
            ringLabels.map(({ r, pos }) => (
              <AdvancedMarker key={r} position={pos} zIndex={1}>
                <span className="rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-white">{km(r)}</span>
              </AdvancedMarker>
            ))}
          {visible.map((p) => (
            <AdvancedMarker key={p.id} position={{ lat: p.lat, lng: p.lng }} onClick={() => setOpen(p)} title={p.name} zIndex={p.featured ? 3 : 2}>
              <span className="grid size-8 place-items-center rounded-full bg-white text-slate-800 shadow-lg ring-2 ring-white">
                <Icon name={p.category} className="size-4" />
              </span>
            </AdvancedMarker>
          ))}
          {open && (
            <InfoWindow position={{ lat: open.lat, lng: open.lng }} onCloseClick={() => setOpen(null)} headerDisabled>
              <div className="space-y-0.5 p-1 text-slate-800">
                <p className="font-semibold">{open.name}</p>
                <p className="text-xs text-slate-500">
                  {km(haversine(center, open))} away{open.driveMinutes ? ` · ~${open.driveMinutes} min drive` : ""}
                </p>
              </div>
            </InfoWindow>
          )}
        </Map>
      </APIProvider>

      <aside className={cn(glass, "pointer-events-auto absolute top-[132px] left-3 z-10 hidden w-[300px] flex-col overflow-hidden rounded-3xl lg:top-[72px] lg:flex lg:max-h-[calc(100dvh-180px)]")}>
        <div className="space-y-3 border-b border-slate-900/5 p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Around the site</h2>
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${center.lat.toFixed(6)},${center.lng.toFixed(6)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-full bg-[var(--brand)] px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Navigation className="size-3.5" /> Directions
            </a>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setHidden((h) => (h.includes(c) ? h.filter((x) => x !== c) : [...h, c]))}
                aria-pressed={!hidden.includes(c)}
                className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium", hidden.includes(c) ? "border-slate-900/10 text-slate-400" : "border-transparent bg-slate-900 text-white")}
              >
                <Icon name={c} className="size-3.5" /> {CATEGORY_LABEL[c] ?? c}
              </button>
            ))}
            <button type="button" onClick={() => setRings((r) => !r)} aria-pressed={rings} className={cn("rounded-full border px-2.5 py-1 text-xs font-medium", rings ? "border-transparent bg-slate-900 text-white" : "border-slate-900/10 text-slate-400")}>
              Distance rings
            </button>
          </div>
        </div>
        <ul className="flex-1 overflow-y-auto p-2">
          {visible.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => setOpen(p)} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-slate-900/5">
                <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-slate-900/5 text-slate-700">
                  <Icon name={p.category} className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{p.name}</span>
                  <span className="block text-xs text-slate-500">
                    {km(p.dist)}
                    {p.driveMinutes ? ` · ${p.driveMinutes} min` : ""}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
      {!apiKey && (
        <p className="pointer-events-none absolute right-3 bottom-24 z-10 rounded-full bg-amber-100 px-3 py-1 text-xs text-amber-900">Development map: set NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</p>
      )}
    </div>
  );
}
