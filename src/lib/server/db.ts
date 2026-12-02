import "server-only";

import postgres from "postgres";

import { env } from "./env";

/**
 * Values come back in the shapes the app was written against: timestamps as ISO
 * strings, dates as `YYYY-MM-DD`, numerics and bigints as strings, json as objects.
 */
export const DB_TYPES = {
  isoTimestamp: {
    to: 1184,
    from: [1184],
    serialize: (x: string | Date) => (x instanceof Date ? x.toISOString() : x),
    parse: (x: string) => new Date(x).toISOString(),
  },
  plainDate: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
};

function connect() {
  return postgres(env.databaseUrl, {
    max: 3,
    prepare: false, // Neon's pooled endpoint runs PgBouncer in transaction mode
    idle_timeout: 20, // let frozen serverless instances drop their connections
    connect_timeout: 10,
    onnotice: () => {},
    types: DB_TYPES,
  });
}

let client: ReturnType<typeof connect> | null = null;

/** The server's database pool. Server-only: browsers never reach the database. */
export function db() {
  client ??= connect();
  return client;
}

/** Rows a query must return exactly one of. */
export function one<T>(rows: readonly T[]): T {
  if (rows.length !== 1) throw new Error(`Expected one row, got ${rows.length}`);
  return rows[0];
}

export function publicMediaUrl(path: string): string {
  return `/media/${path.split("/").map(encodeURIComponent).join("/")}`;
}
