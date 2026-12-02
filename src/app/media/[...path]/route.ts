import { getMedia } from "@/lib/server/media-store";

// Public gallery photos and brochures. Keys contain a UUID and never change, so
// browsers and the CDN can keep them for a year.
export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const media = await getMedia((await params).path.join("/"));
  if (!media) return new Response("Not found", { status: 404 });
  return new Response(media.data, {
    headers: {
      "Content-Type": media.contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
