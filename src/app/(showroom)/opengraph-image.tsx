import { ImageResponse } from "next/og";

import { layout } from "@/lib/server/layout";
import { OG_SIZE, OgCard, planDataUri } from "@/lib/server/og";
import { getPublicProject } from "@/lib/server/public-data";

export const alt = "Interactive 3D master plan";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  const p = await getPublicProject();
  const accent = p.accent ?? "#0f766e";
  return new ImageResponse(
    <OgCard accent={accent} kicker="3D MASTER PLAN" title={p.name} lines={[p.locationLabel, `${layout.plots.length} plots · live availability`].filter(Boolean)} plan={planDataUri(accent)} />,
    size,
  );
}
