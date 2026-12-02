import "server-only";

import { createNeonAuth } from "@neon/auth/next/server";

import { env } from "./env";

let instance: ReturnType<typeof createNeonAuth> | null = null;

/**
 * Neon Auth (managed Better Auth) for staff logins. Created on first use, so
 * `next build` and the public pages need no auth settings.
 */
export function auth() {
  instance ??= createNeonAuth({ baseUrl: env.neonAuthBaseUrl, cookies: { secret: env.neonAuthCookieSecret } });
  return instance;
}

/** False until NEON_AUTH_BASE_URL and NEON_AUTH_COOKIE_SECRET are set: the admin then stays locked. */
export function authConfigured(): boolean {
  return Boolean(process.env.NEON_AUTH_BASE_URL && process.env.NEON_AUTH_COOKIE_SECRET);
}

/** Staff logins are created by `npm run staff:create`; the app never lets anyone sign up. */
export function isSignUpPath(pathname: string): boolean {
  return /\/sign-up(\/|$)/.test(pathname);
}
