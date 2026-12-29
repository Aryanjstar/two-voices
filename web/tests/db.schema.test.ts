import { sql } from "drizzle-orm";
import { afterAll, describe, expect, test } from "vitest";
import { db } from "@/server/db";

const slice1Tables = [
  "users",
  "accounts",
  "sessions",
  "verifications",
  "rate_limits",
  "calls",
  "call_participants",
  "call_events",
] as const;

describe("slice 1 schema", () => {
  afterAll(async () => {
    await db.$client.end();
  });

  test("migrates every slice 1 table", async () => {
    const result = await db.execute<{ table_name: string }>(sql`
      select table_name
      from information_schema.tables
      where table_schema = 'public'
    `);
    const names = new Set(result.rows.map((row) => row.table_name));
    for (const table of slice1Tables) {
      expect(names.has(table), `missing table ${table}`).toBe(true);
    }
  });

  test("enforces one seat per call and one row per user on a call", async () => {
    const result = await db.execute<{ conname: string }>(sql`
      select conname
      from pg_constraint
      where conrelid = 'call_participants'::regclass
        and contype = 'u'
    `);
    const names = result.rows.map((row) => row.conname);
    expect(names).toEqual(
      expect.arrayContaining([
        "call_participants_call_user_uidx",
        "call_participants_call_seat_uidx",
      ]),
    );
  });
});
