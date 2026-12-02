import "server-only";

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { getStore } from "@netlify/blobs";

import { MEDIA_KEY } from "@/lib/media";

// Uploaded marketing media (gallery photos, brochures). On Netlify they live in the
// "media" Netlify Blobs store; during local development and tests, in a .media folder.

const onNetlify = () => Boolean((globalThis as { netlifyBlobsContext?: string }).netlifyBlobsContext || process.env.NETLIFY_BLOBS_CONTEXT);

function backend(): "blobs" | "local" {
  if (onNetlify()) return "blobs";
  if (process.env.NODE_ENV === "production") throw new Error("Netlify Blobs is not available, so uploads can't be stored.");
  return "local";
}

const localPath = (key: string) => join(process.cwd(), ".media", ...key.split("/"));

function checkKey(key: string) {
  if (!MEDIA_KEY.test(key)) throw new Error(`Invalid media key: ${key}`);
}

export async function putMedia(key: string, data: ArrayBuffer, contentType: string): Promise<void> {
  checkKey(key);
  if (backend() === "blobs") {
    await getStore("media").set(key, data, { metadata: { contentType } });
    return;
  }
  const file = localPath(key);
  await mkdir(dirname(file), { recursive: true });
  await Promise.all([writeFile(file, Buffer.from(data)), writeFile(`${file}.type`, contentType)]);
}

export async function getMedia(key: string): Promise<{ data: ArrayBuffer; contentType: string } | null> {
  if (!MEDIA_KEY.test(key)) return null;
  if (backend() === "blobs") {
    const entry = await getStore("media").getWithMetadata(key, { type: "arrayBuffer" });
    if (!entry) return null;
    return { data: entry.data, contentType: String(entry.metadata.contentType ?? "application/octet-stream") };
  }
  try {
    const file = localPath(key);
    const [data, contentType] = await Promise.all([readFile(file), readFile(`${file}.type`, "utf8")]);
    return { data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer, contentType };
  } catch {
    return null;
  }
}

export async function deleteMedia(key: string): Promise<void> {
  checkKey(key);
  if (backend() === "blobs") {
    await getStore("media").delete(key);
    return;
  }
  const file = localPath(key);
  await Promise.all([rm(file, { force: true }), rm(`${file}.type`, { force: true })]);
}
