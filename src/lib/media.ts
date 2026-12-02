// Upload rules shared by the admin editor (browser) and the upload route (server).
// Files pass through a Netlify function, whose requests are capped at about 6 MB,
// so uploads stay under 4 MB: photos are shrunk in the browser first, and videos
// are added as links (YouTube, Drive) instead of files.

export const MEDIA_MAX_BYTES = 4 * 1024 * 1024;

export const MEDIA_TYPES = {
  "image/jpeg": "image",
  "image/png": "image",
  "image/webp": "image",
  "image/avif": "image",
  "application/pdf": "brochure",
} as const;

export type MediaType = keyof typeof MEDIA_TYPES;

/** Stored file keys: `<kind>/<uuid>-<safe name>`. The serving route accepts nothing else. */
export const MEDIA_KEY = /^(image|brochure)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[a-z0-9.-]{1,60}$/;

export function safeFileName(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9.]+/g, "-")
      .replace(/^[-.]+/, "")
      .slice(-60) || "file"
  );
}

export type UploadCheck = { ok: true; kind: (typeof MEDIA_TYPES)[MediaType]; key: string } | { ok: false; error: string };

export function checkUpload(name: string, type: string, size: number, uuid: string): UploadCheck {
  const kind = MEDIA_TYPES[type as MediaType];
  if (!kind) return { ok: false, error: `${name}: only JPEG, PNG, WebP, AVIF images and PDF brochures can be uploaded. Add videos as a link.` };
  if (size > MEDIA_MAX_BYTES) return { ok: false, error: `${name} is larger than 4 MB. Please upload a smaller file.` };
  if (size === 0) return { ok: false, error: `${name} is empty.` };
  return { ok: true, kind, key: `${kind}/${uuid}-${safeFileName(name)}` };
}
