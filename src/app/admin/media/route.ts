import { randomUUID } from "node:crypto";

import { checkUpload } from "@/lib/media";
import { putMedia } from "@/lib/server/media-store";
import { staffOrNull } from "@/lib/server/staff";

// Staff upload of one gallery photo or brochure. Returns the key the media row stores.
export async function POST(request: Request) {
  const s = await staffOrNull();
  if (!s) return Response.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });
  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return Response.json({ error: "The upload didn't arrive. Please try again." }, { status: 400 });
  }
  if (!(file instanceof File)) return Response.json({ error: "No file received." }, { status: 400 });
  const check = checkUpload(file.name, file.type, file.size, randomUUID());
  if (!check.ok) return Response.json({ error: check.error }, { status: 400 });
  await putMedia(check.key, await file.arrayBuffer(), file.type);
  return Response.json({ key: check.key, kind: check.kind });
}
