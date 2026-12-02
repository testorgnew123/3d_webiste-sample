import "server-only";

/** ISO timestamp `days` ago. Call only at request time (after cookies()/connection()). */
export function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}
