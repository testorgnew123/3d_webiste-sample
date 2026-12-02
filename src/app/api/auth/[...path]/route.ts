import { auth, isSignUpPath } from "@/lib/server/auth";

// Proxies the browser's auth requests to Neon Auth. Sign-up is refused here:
// staff logins are created by `npm run staff:create`, and admin access also
// needs a row in the staff table.

type Ctx = { params: Promise<{ path: string[] }> };

let handler: ReturnType<ReturnType<typeof auth>["handler"]> | null = null;
const neon = () => (handler ??= auth().handler());

function refuse(request: Request): Response | null {
  return isSignUpPath(new URL(request.url).pathname) ? Response.json({ message: "Sign-up is disabled." }, { status: 403 }) : null;
}

export const GET = (request: Request, ctx: Ctx) => refuse(request) ?? neon().GET(request, ctx);
export const POST = (request: Request, ctx: Ctx) => refuse(request) ?? neon().POST(request, ctx);
export const PUT = (request: Request, ctx: Ctx) => refuse(request) ?? neon().PUT(request, ctx);
export const PATCH = (request: Request, ctx: Ctx) => refuse(request) ?? neon().PATCH(request, ctx);
export const DELETE = (request: Request, ctx: Ctx) => refuse(request) ?? neon().DELETE(request, ctx);
