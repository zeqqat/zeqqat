import { expect, test, type Page } from "@playwright/test";
import { SCHEDULE_STATE } from "./constants";
import { flowOutput } from "./run-flow";

// Having Zeqqat run a loop by itself: the form, a lap from start to end on
// its page, and stopping it. The model is a stand-in (scheduled-seed.ts).
// What laps do in every other case is scheduled-loops-flow.ts.

test.describe.configure({ mode: "serial" });
test.use({ storageState: SCHEDULE_STATE, timezoneId: "Africa/Nairobi" });

async function shot(page: Page, name: string) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, `${name} sticks out sideways`).toBeLessThanOrEqual(0);
  // The side menu slides away first.
  if (process.env.LOOP_SHOTS) await page.waitForTimeout(500);
  if (process.env.LOOP_SHOTS) await page.screenshot({ path: `test-results/shots/schedule-${name}.jpg`, type: "jpeg", quality: 70, fullPage: true });
}

test("a schedule is set, a lap asks before it changes something, and runs to its end", async ({ page }) => {
  await page.goto("/signin");
  await page.waitForURL(/localhost:\d+\/[a-z0-9_]+/);
  const loop = `/${new URL(page.url()).pathname.split("/")[1]}/production/loops/weekly_picture`;
  await page.goto(loop);
  await expect(page.locator(".zq-lp-card")).toContainText("Not scheduled");
  await expect(page.locator(".zq-lp-col")).toContainText("Your AI starts each lap. The plan is: every Monday 9:00.");
  await shot(page, "off");

  // The form starts from what the loop itself says.
  await page.getByRole("link", { name: "Set a schedule" }).click();
  await expect(page.getByLabel("How often")).toHaveValue("days");
  await expect(page.getByLabel("Mon", { exact: true })).toBeChecked();
  await expect(page.getByLabel("At", { exact: true })).toHaveValue("09:00");
  await expect(page.getByLabel("Time zone")).toHaveValue("Africa/Nairobi");
  // The step that says it needs a browser is left to the person's own AI.
  await expect(page.getByLabel("Put it on the site")).toBeChecked();
  await expect(page.getByLabel("Make the picture")).not.toBeChecked();
  await expect(page.getByLabel("Model")).toContainText("DeepSeek V4.1 Flash, $0.15 in, $0.60 out per million tokens");
  await shot(page, "form");
  await page.setViewportSize({ width: 380, height: 800 });
  await shot(page, "form-phone");
  await page.setViewportSize({ width: 1280, height: 900 });

  // A mistake is named, and nothing is lost.
  await page.getByLabel("A month costs at most ($)").fill("0.10");
  await page.getByRole("button", { name: "Save schedule" }).click();
  await expect(page.locator(".zq-form-err")).toContainText("The limit for a month can't be lower than the one for a lap.");
  await expect(page.getByLabel("How often")).toHaveValue("days");
  await expect(page.getByLabel("Mon", { exact: true })).toBeChecked();
  await expect(page.getByLabel("Put it on the site")).toBeChecked();
  await expect(page.getByLabel("A month costs at most ($)")).toHaveValue("0.10");
  await page.getByLabel("A month costs at most ($)").fill("2");
  await page.getByRole("button", { name: "Save schedule" }).click();
  await expect(page).toHaveURL(new RegExp(`${loop}$`));
  await expect(page.locator(".zq-lp-card")).toContainText("Every Monday 9:00");
  await expect(page.locator(".zq-lp-col")).toContainText("Every Monday 9:00, Nairobi time. Next lap:");
  await expect(page.locator(".zq-lp-col")).toContainText("On DeepSeek V4.1 Flash, at most $0.50 a lap and $2.00 a month.");
  await shot(page, "on");

  await page.getByRole("button", { name: "Run a lap now" }).click();
  await expect(page).toHaveURL(/tab=laps/);
  const wait = page.locator("#waiting");
  await expect(async () => {
    await page.reload();
    await expect(wait).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await expect(wait).toContainText("Run createImagesJobs (create) in OpenRouter, on \"studio\"?");
  await wait.getByText("What would be sent").click();
  await expect(wait).toContainText("A red bicycle");
  await shot(page, "asks");
  await page.setViewportSize({ width: 380, height: 800 });
  await shot(page, "asks-phone");
  await page.setViewportSize({ width: 1280, height: 900 });
  await wait.getByRole("button", { name: "Yes, every lap" }).click();

  // Then the step for the person's own AI.
  await expect(async () => {
    await page.reload();
    await expect(wait).toContainText("Your AI’s turn", { timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await expect(wait).toContainText('Run the Zeqqat loop "Weekly picture"');
  await shot(page, "your-ai");
  await wait.getByRole("button", { name: "End this lap" }).click();
  await expect(page.locator("#waiting")).toHaveCount(0);
  await expect(page.locator(".zq-lp-box").first()).toContainText("You stopped this lap");
  await expect(page.locator(".zq-lp-box").first()).toContainText("Run by Zeqqat on DeepSeek V4.1 Flash, $0.002.");
  await shot(page, "laps");

  await page.goto(loop);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.locator(".zq-lp-card")).toContainText("Not scheduled");
});

test("laps on a schedule: time, limits, questions, restarts, credits", async () => {
  test.setTimeout(180_000);
  expect(await flowOutput("scheduled-loops-flow")).toContain("scheduled loops flow passed");
});
