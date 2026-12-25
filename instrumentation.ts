// Runs once when a server starts. The Node-only work lives in
// instrumentation-node.ts so the Edge build never sees Node modules.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const telemetry = await import("./lib/telemetry");
    // First ping before anything can fail, so installs that never come up
    // are still counted (lib/telemetry.ts).
    void telemetry.pingStarting();
    try {
      const { runMigrations } = await import("./instrumentation-node");
      const failed = await runMigrations();
      if (failed) {
        await telemetry.startTelemetry(failed);
        return;
      }
      const { syncOfficialCatalogOnStartup } = await import("./lib/official-catalog");
      await syncOfficialCatalogOnStartup();
      const { adoptOperatorPresetApps, applyPresetKinds } = await import("./lib/catalog-owner");
      await adoptOperatorPresetApps().catch((err) => console.error("[zeqqat] moving the operator's apps to @zeqqat failed:", err));
      await applyPresetKinds().catch((err) => console.error("[zeqqat] correcting app tool kinds failed:", err));
      const { backfillKeyHints } = await import("./lib/key-hint-backfill");
      await backfillKeyHints().catch((err) => console.error("[zeqqat] key hint backfill failed:", err));
      // Goes on with workflow runs a restart cut off, and polls that are due.
      const { startWorkflowPoller } = await import("./lib/workflows/engine");
      startWorkflowPoller();
      // Files apps made are kept for a day (lib/made-files.ts).
      const { startMadeFileCleanup } = await import("./lib/made-files");
      startMadeFileCleanup();
    } catch (err) {
      await telemetry.startTelemetry("startup");
      throw err;
    }
    await telemetry.startTelemetry();
  }
}
