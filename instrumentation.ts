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
      // While nobody owns this install, say in the log what its first account needs.
      const { logSetupToken } = await import("./lib/setup-token-log");
      await logSetupToken().catch((err) => console.error("[zeqqat] couldn't check for an owner:", err));
      // Goes on with workflow runs a restart cut off, and polls that are due.
      const { startWorkflowPoller } = await import("./lib/workflows/engine");
      startWorkflowPoller();
      // Starts the laps of loops on a schedule, and goes on with those cut off.
      const { startLoopScheduler } = await import("./lib/loops/auto/start");
      startLoopScheduler();
      // Files apps made are kept for a day (lib/made-files.ts).
      const { startMadeFileCleanup } = await import("./lib/made-files");
      startMadeFileCleanup();
      // What YouTube answered is kept for 30 days (lib/youtube-data.ts).
      const { startYoutubeCleanup } = await import("./lib/youtube-data");
      startYoutubeCleanup();
      // A deleted workspace's activity is kept for 90 days (lib/deleted-workspaces.ts).
      const { startDeletedWorkspaceCleanup } = await import("./lib/deleted-workspaces");
      startDeletedWorkspaceCleanup();
      // Which account each connection really is (lib/instance-account.ts).
      const { startAccountChecks } = await import("./lib/instance-account");
      startAccountChecks();
      // Paid by Zeqqat, off unless its settings are there (lib/paid).
      const { paid, readPaidSettings } = await import("./lib/paid/settings");
      if (paid()) (await import("./lib/paid/studio")).startStudio();
      else if (process.env.ZEQQAT_PAID === "1") console.error("[zeqqat] ZEQQAT_PAID is on, but paying Zeqqat stays off until these are set:", (readPaidSettings() as { wrong?: string[] }).wrong?.join("; "));
      const { paidReadiness } = await import("./lib/paid/ready");
      void paidReadiness().then((lines) => lines.forEach((l) => console.log(`[zeqqat] ${l}`)), () => undefined);
    } catch (err) {
      await telemetry.startTelemetry("startup");
      throw err;
    }
    await telemetry.startTelemetry();
  }
}
