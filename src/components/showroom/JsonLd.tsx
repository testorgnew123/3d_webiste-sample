import type { PublicProject } from "@/lib/dto";
import { fitGeo, toLatLng } from "@/lib/geo-transform";
import { layout } from "@/lib/server/layout";

/** schema.org Place for search engines and AI answers. */
export function JsonLd({ project }: { project: PublicProject }) {
  const fit = project.controlPoints.length >= 2 ? fitGeo(project.controlPoints) : null;
  const [x0, y0, x1, y1] = layout.bounds;
  const geo = fit ? toLatLng(fit, [(x0 + x1) / 2, (y0 + y1) / 2]) : null;
  const data = {
    "@context": "https://schema.org",
    "@type": "Place",
    name: project.name,
    description: project.description || project.tagline,
    ...(project.address ? { address: project.address } : {}),
    ...(geo ? { geo: { "@type": "GeoCoordinates", latitude: Number(geo.lat.toFixed(6)), longitude: Number(geo.lng.toFixed(6)) } } : {}),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
