import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres";
import { getEnv } from "@/server/env";

// Its own small pool: the work inside the lock uses the main one.
const lockDb = drizzle({
  connection: { url: getEnv().DATABASE_URL, max: 5 },
});

/**
 * Runs `work` on one app copy at a time. Returns false when another copy holds
 * the lock. PostgreSQL frees the lock if the app stops halfway.
 */
export async function withLock(
  name: string,
  work: () => Promise<void>,
): Promise<boolean> {
  return lockDb.transaction(async (tx) => {
    const result = await tx.execute<{ locked: boolean }>(
      sql`select pg_try_advisory_xact_lock(hashtextextended(${name}, 0)) as locked`,
    );
    if (!result.rows[0]?.locked) return false;
    await work();
    return true;
  });
}
