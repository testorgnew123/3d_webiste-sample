import { describe, expect, it } from "vitest";

import { checkUpload, MEDIA_KEY, MEDIA_MAX_BYTES, safeFileName } from "./media";

const UUID = "123e4567-e89b-42d3-a456-426614174000";

describe("media uploads", () => {
  it("accepts photos and brochures under the limit, with a servable key", () => {
    const photo = checkUpload("Site Photo 1.JPG", "image/jpeg", 2_000_000, UUID);
    expect(photo).toEqual({ ok: true, kind: "image", key: `image/${UUID}-site-photo-1.jpg` });
    const pdf = checkUpload("Brochure (final).pdf", "application/pdf", 900_000, UUID);
    expect(pdf).toMatchObject({ ok: true, kind: "brochure" });
    for (const r of [photo, pdf]) if (r.ok) expect(r.key).toMatch(MEDIA_KEY);
  });

  it("refuses videos, other types, empty files and anything over 4 MB", () => {
    expect(checkUpload("tour.mp4", "video/mp4", 1000, UUID)).toMatchObject({ ok: false, error: expect.stringContaining("link") });
    expect(checkUpload("page.html", "text/html", 1000, UUID).ok).toBe(false);
    expect(checkUpload("empty.png", "image/png", 0, UUID).ok).toBe(false);
    expect(checkUpload("huge.pdf", "application/pdf", MEDIA_MAX_BYTES + 1, UUID)).toMatchObject({ ok: false, error: expect.stringContaining("4 MB") });
  });

  it("keeps stored names safe to serve", () => {
    expect(safeFileName("../../etc/passwd")).toBe("etc-passwd");
    expect(safeFileName("...")).toBe("file");
    expect(MEDIA_KEY.test(`image/${UUID}-../secret`)).toBe(false);
    expect(MEDIA_KEY.test(`video/${UUID}-clip.mp4`)).toBe(false);
  });
});
