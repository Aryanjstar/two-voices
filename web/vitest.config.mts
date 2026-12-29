import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    testTimeout: 30_000,
    environment: "node",
    fileParallelism: false,
    exclude: ["e2e/**", "node_modules/**", ".next/**"],
    setupFiles: ["./tests/setup.ts"],
    env: {
      DATABASE_URL:
        process.env.DATABASE_URL ??
        "postgres://127.0.0.1:5432/two_voices_test",
      APP_URL: "http://localhost:3000",
      BETTER_AUTH_URL: "http://localhost:3000",
      BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-12",
      AUTH_CAPTURE_EMAIL: "1",
      LIVEKIT_URL: "ws://127.0.0.1:7880",
      LIVEKIT_API_KEY: "devkey",
      LIVEKIT_API_SECRET: "secret",
    },
  },
});
