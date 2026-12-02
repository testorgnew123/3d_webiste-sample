import type { Metadata } from "next";

import { Showroom } from "@/components/showroom/Showroom";
import { JsonLd } from "@/components/showroom/JsonLd";
import { layout } from "@/lib/server/layout";
import { getPlotSales, getPublicContent, getPublicProject } from "@/lib/server/public-data";

export async function generateMetadata(): Promise<Metadata> {
  const p = await getPublicProject();
  const title = `${p.name}${p.locationLabel ? ` · ${p.locationLabel}` : ""} | 3D master plan`;
  const description = `Explore ${layout.plots.length} plots at ${p.name} in 3D: live availability, sizes, facing, dimensions${p.showPrice ? " and prices" : ""}.${p.reraNumber ? ` RERA ${p.reraNumber}.` : ""}`;
  return { title, description, openGraph: { title, description, type: "website" }, twitter: { card: "summary_large_image", title, description } };
}

export default async function Home() {
  const [project, content, sales] = await Promise.all([getPublicProject(), getPublicContent(), getPlotSales()]);
  return (
    <>
      <JsonLd project={project} />
      <Showroom project={project} content={content} sales={sales} />
    </>
  );
}
