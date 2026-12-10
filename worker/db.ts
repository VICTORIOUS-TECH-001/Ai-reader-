import { neon } from "@neondatabase/serverless";
import type { Env } from "./types";

export type SqlClient = ReturnType<typeof neon>;

export function database(env: Env): SqlClient | null {
  return env.DATABASE_URL ? neon(env.DATABASE_URL) : null;
}
