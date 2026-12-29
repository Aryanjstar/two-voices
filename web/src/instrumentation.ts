export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getEnv } = await import("./server/env");
    getEnv();
    if (process.env.NEXT_PHASE !== "phase-production-build") {
      const { startTicker } = await import("./server/jobs/ticker");
      startTicker();
    }
  }
}
