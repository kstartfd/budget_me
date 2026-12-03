import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const baseUrl = process.env.DESIGN_PREVIEW_URL ?? "http://127.0.0.1:5187/";
const capture = process.argv.includes("--capture");
const output = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../screenshots");
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox"] });
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const heading = "This assessment can’t be opened in this version";
const assessmentKey = "magicpath.learning.assessment.English";
const pauseKey = `${assessmentKey}.unfinished-preview`;

async function shot(page, number, name, mobile) {
  if (!capture) return;
  const viewport = page.viewportSize();
  await page.mouse.move(viewport.width - 2, viewport.height - 2);
  await page.screenshot({ path: path.join(output, `${number}-${name}-${mobile ? "telegram" : "desktop"}.png`), fullPage: mobile });
}

async function focused(page, text) {
  await page.getByRole("heading", { name: text }).waitFor();
  await page.waitForFunction(value => document.activeElement?.textContent === value, text);
}

try {
  if (capture) await mkdir(output, { recursive: true });
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const mobile = viewport.width < 768;
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errors = [];
    const writes = [];
    const requests = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => {
      requests.push(`${request.method()} ${request.url()}`);
      if (!["GET", "HEAD"].includes(request.method())) writes.push(`${request.method()} ${request.url()}`);
    });
    await page.goto(baseUrl);
    await page.evaluate(({ assessmentKey, pauseKey }) => {
      localStorage.setItem(assessmentKey, JSON.stringify({ fixture: "existing attempt", answers: ["previous answer"] }));
      sessionStorage.setItem(pauseKey, "existing attempt reference");
    }, { assessmentKey, pauseKey });
    const before = await page.evaluate(({ assessmentKey, pauseKey }) => ({
      attempt: localStorage.getItem(assessmentKey), pause: sessionStorage.getItem(pauseKey), language: localStorage.getItem("learning.preview.language.v1"),
    }), { assessmentKey, pauseKey });

    await page.locator("#preview-state").selectOption("unsupported");
    if (mobile) await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("navigation", { name: "Learning navigation" }).getByRole("button", { name: "Assessments", exact: true }).click();
    await focused(page, heading);
    const region = page.getByRole("region", { name: heading });
    const buttons = region.getByRole("button");
    assert(await buttons.count() === 2, "Fallback contains an unexpected action");
    assert(await region.locator("input, textarea, select, form").count() === 0, "Fallback offers answer input or submission");
    for (const button of await buttons.all()) {
      const box = await button.boundingBox();
      assert(box && box.width >= 44 && box.height >= 44, `Action is smaller than 44px: ${await button.textContent()}`);
    }
    const dimensions = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, width: document.documentElement.scrollWidth }));
    assert(dimensions.width <= dimensions.viewport, `Fallback has horizontal overflow: ${JSON.stringify(dimensions)}`);
    await shot(page, mobile ? "94" : "93", "assessment-unsupported", mobile);
    const requestCount = requests.length;

    await page.keyboard.press("Tab");
    const retry = region.getByRole("button", { name: "Retry", exact: true });
    assert(await retry.evaluate(element => element === document.activeElement), "Keyboard focus did not reach Retry");
    const focusStyle = await retry.evaluate(element => getComputedStyle(element).outlineStyle);
    assert(focusStyle !== "none", "Retry has no visible keyboard focus outline");
    await page.keyboard.press("Enter");
    const checking = region.getByRole("button", { name: "Checking…" });
    await checking.waitFor();
    assert(await checking.getAttribute("aria-disabled") === "true", "Retry does not indicate the pending check");
    await checking.dispatchEvent("click");
    await region.getByRole("status").getByText("This version still can’t open the assessment.").waitFor();
    await shot(page, mobile ? "96" : "95", "assessment-unsupported-retry", mobile);

    await retry.click();
    await region.getByRole("status").getByText("This version still can’t open the assessment.").waitFor();
    await retry.click();
    await region.getByRole("button", { name: "Back to Overview" }).click();
    await focused(page, "Your learning overview");
    await page.getByRole("heading", { name: "Assessment unavailable in this version" }).waitFor();
    assert(await page.locator("#preview-state").inputValue() === "unsupported", "Back changed the preview state");
    const after = await page.evaluate(({ assessmentKey, pauseKey }) => ({
      attempt: localStorage.getItem(assessmentKey), pause: sessionStorage.getItem(pauseKey), language: localStorage.getItem("learning.preview.language.v1"),
    }), { assessmentKey, pauseKey });
    assert(JSON.stringify(after) === JSON.stringify(before), "Retry or Back changed attempt, pause or language context");
    assert(requests.length === requestCount, `Simulated Retry or Back made a network request: ${requests.slice(requestCount).join(", ")}`);
    if (mobile) await page.getByRole("button", { name: "Open menu" }).click();
    await page.locator("#language-select").selectOption("Spanish");
    await page.getByRole("button", { name: "View assessment message" }).click();
    await focused(page, heading);
    assert(await page.locator("#language-select").inputValue() === "Spanish", "Fallback did not retain the selected language");
    assert(writes.length === 0, `Unexpected write request: ${writes.join(", ")}`);
    assert(errors.length === 0, `Browser errors: ${errors.join("; ")}`);
    console.log(`${viewport.width}×${viewport.height}: fallback, keyboard, read-only Retry and Back OK`);
    await context.close();
  }
} finally {
  await browser.close();
}
