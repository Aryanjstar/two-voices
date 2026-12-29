import { drizzle } from "drizzle-orm/postgres";
import { getEnv } from "@/server/env";

export const db = drizzle({
  connection: {
    url: getEnv().DATABASE_URL,
    max: 10,
  },
});
