import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Showroom } from "@/components/showroom/Showroom";
import { FACING_LABEL, formatArea, STATUS_META } from "@/lib/domain";
import { findPlot, layout } from "@/lib/server/layout";
import { getPlotSales, getPublicContent, getPublicProject } from "@/lib/server/public-data";

export async function generateStaticParams() {
  return layout.plots.map((p) => ({ no: p.no }));
}

export async function generateMetadata({ params }: PageProps<"/plot/[no]">): Promise<Metadata> {
  const { no } = await params;
  const plot = findPlot(decodeURIComponent(no));
  if (!plot) return {};
  const [project, sales] = await Promise.all([getPublicProject(), getPlotSales()]);
  const sale = sales.find((s) => s.no === plot.no);
  const facing = sale?.facing ?? plot.facing;
  const bits = [formatArea(plot.areaSqm, "sqyd"), facing ? `${FACING_LABEL[facing]} facing` : null, plot.dims, plot.corner ? "corner plot" : null].filter(Boolean);
  const title = `Plot ${plot.no} · ${bits[0]} | ${project.name}`;
  const description = `Plot ${plot.no} at ${project.name}: ${bits.join(", ")}.${sale ? ` ${STATUS_META[sale.status].label}.` : ""} See it on the 3D master plan.`;
  return { title, description, openGraph: { title, description }, twitter: { card: "summary_large_image", title, description } };
}

export default function PlotPage({ params }: PageProps<"/plot/[no]">) {
  return (
    <Suspense fallback={<div className="h-dvh w-full bg-[#eceee8]" />}>
      <PlotRoute params={params} />
    </Suspense>
  );
}

async function PlotRoute({ params }: Pick<PageProps<"/plot/[no]">, "params">) {
  const { no } = await params;
  const plotNo = decodeURIComponent(no);
  if (!findPlot(plotNo)) notFound();
  const [project, content, sales] = await Promise.all([getPublicProject(), getPublicContent(), getPlotSales()]);
  return <Showroom project={project} content={content} sales={sales} initialPlot={plotNo} />;
}
