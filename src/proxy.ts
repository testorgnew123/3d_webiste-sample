import { NextResponse, type NextRequest } from "next/server";

import { auth, authConfigured } from "@/lib/server/auth";

// Keeps the staff session fresh for the admin area and sends signed-out visitors
// to the login page. Public pages never touch auth.
let guard: ((request: NextRequest) => Promise<NextResponse>) | null = null;

export async function proxy(request: NextRequest) {
  if (!authConfigured()) return NextResponse.next(); // admin login not set up yet; pages refuse access
  guard ??= auth().middleware({ loginUrl: "/admin/login", publicRoutes: ["/admin/login"] });
  return guard(request);
}

export const config = { matcher: ["/admin/:path*"] };
