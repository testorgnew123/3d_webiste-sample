import { ImageResponse } from "next/og";

import { FACING_LABEL, formatArea } from "@/lib/domain";
import { findPlot } from "@/lib/server/layout";
import { OG_SIZE, OgCard, planDataUri } from "@/lib/server/og";
import { getPublicProject } from "@/lib/server/public-data";

export const alt = "Plot on the master plan";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ no: string }> }) {
  const { no } = await params;
  const plot = findPlot(decodeURIComponent(no));
  const p = await getPublicProject();
  const accent = p.accent ?? "#0f766e";
  const lines = plot
    ? [formatArea(plot.areaSqm, "sqyd"), plot.facing ? `${FACING_LABEL[plot.facing]} facing` : "", plot.dims ?? "", p.name].filter(Boolean)
    : [p.name];
  return new ImageResponse(<OgCard accent={accent} kicker="PLOT DETAILS" title={plot ? `Plot ${plot.no}` : p.name} lines={lines} plan={planDataUri(accent, plot?.no)} />, size);
}
