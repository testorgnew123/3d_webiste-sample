import { connection } from "next/server";

import { getStatusSnapshot } from "@/lib/server/public-data";

// Live plot status for open showrooms (polled every 30 s while the tab is visible).
// The CDN absorbs traffic; the server-side cache absorbs the rest.
export async function GET() {
  await connection();
  const snapshot = await getStatusSnapshot();
  return Response.json(snapshot, {
    headers: { "Cache-Control": "public, s-maxage=10, stale-while-revalidate=30" },
  });
}
