import type { MetadataRoute } from "next";

import { layout } from "@/lib/server/layout";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return [
    { url: base, changeFrequency: "daily", priority: 1 },
    ...layout.plots.map((p) => ({ url: `${base}/plot/${encodeURIComponent(p.no)}`, changeFrequency: "daily" as const, priority: 0.6 })),
  ];
}
