import { chromium } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const baseUrl = process.env.DESIGN_PREVIEW_URL ?? "http://127.0.0.1:5187/";
const capture = process.argv.includes("--capture");
const output = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../screenshots");
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
const assert = (condition, message) => { if (!condition) throw new Error(message); };

async function screenshot(page, file) {
  if (capture) await page.screenshot({ path: path.join(output, file), fullPage: page.viewportSize().width < 768, animations: "disabled" });
}
async function checkOverflow(page, state) {
  const { width, viewport } = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: document.documentElement.clientWidth }));
  assert(width <= viewport, `${state}: horizontal overflow ${width} > ${viewport}`);
}
async function openWizard(page, mobile) {
  if (mobile) await page.getByRole("button", { name: "Open menu" }).click();
  const selector = page.locator("#language-select");
  assert(await selector.locator('option[value="German"]').count() === 1, "Existing German profile was removed");
  await selector.selectOption("");
  await page.getByRole("heading", { name: "Add your first language" }).waitFor();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  const heading = page.getByRole("heading", { name: "Which language do you want to learn?" });
  await heading.waitFor();
  await page.waitForFunction(() => document.activeElement?.textContent === "Which language do you want to learn?");
  const choices = page.getByRole("group", { name: "Languages to study" });
  const names = await choices.locator("button b").allTextContents();
  assert(JSON.stringify(names) === JSON.stringify(["English", "Spanish", "Irish", "Polish"]), `Study options were ${names}`);
  await page.keyboard.press("Tab");
  const first = choices.getByRole("button").first();
  assert(await first.evaluate(el => el === document.activeElement), "Keyboard focus did not reach the first study language");
  await page.keyboard.press("Space");
  assert(await first.getAttribute("aria-pressed") === "true", "Space did not select the focused study language");
  for (const control of await choices.getByRole("button").all()) {
    const box = await control.boundingBox();
    assert(box && box.width >= 44 && box.height >= 44, "Study choice is smaller than 44 px");
  }
  await checkOverflow(page, "language choices");
  return choices;
}
async function reachStart(page, language) {
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  const explanation = page.getByLabel("Preferred explanation language");
  await explanation.waitFor();
  const options = await explanation.locator("option").allTextContents();
  for (const name of ["English", "Russian", "German", "French"]) if (name !== language) assert(options.includes(name), `Explanation option ${name} is missing`);
  assert(!options.includes(language), "Study and translation language must differ");
  await explanation.selectOption("Russian");
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("heading", { name: "Where do you want to start?" }).waitFor();
  await page.waitForFunction(() => document.activeElement?.textContent === "Where do you want to start?");
}

try {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const mobile = viewport.width < 768;
    for (const language of ["Irish", "Polish"]) {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(baseUrl);
      const choices = await openWizard(page, mobile);
      const choice = choices.getByRole("button", { name: new RegExp(`^${language}`) });
      await choice.click();
      assert(await choice.getAttribute("aria-pressed") === "true", `${language} is not selected`);
      if (language === "Irish") await screenshot(page, mobile ? "102-language-choice-telegram.png" : "101-language-choice-desktop.png");
      await reachStart(page, language);
      const placement = page.getByRole("button", { name: /Take an AI-generated placement test/ });
      await placement.click();
      assert(await placement.getAttribute("aria-pressed") === "true", `${language} placement was not selected`);
      await page.getByText("Requires a connected AI provider; this differs from Quick grammar screening.").waitFor();
      assert(await page.getByText("Quick grammar assessment", { exact: true }).count() === 0, `${language} showed a Quick result`);
      await checkOverflow(page, `${language} starting point`);
      await screenshot(page, language === "Irish" ? (mobile ? "104-irish-start-telegram.png" : "103-irish-start-desktop.png") : (mobile ? "110-polish-start-telegram.png" : "109-polish-start-desktop.png"));
      await page.getByRole("button", { name: "Continue to assessment" }).click();
      await page.getByRole("heading", { name: "AI-generated placement test" }).waitFor();
      await page.getByText("Quick grammar screening is not available for this language.", { exact: false }).waitFor();
      assert(await page.getByText("The verb to be: am, is, are").count() === 0, `${language} displayed English sample content`);
      await page.waitForFunction((name) => JSON.parse(localStorage.getItem("learning.preview.profiles.v1") || "{}")[name]?.start === "placement", language);
      await page.reload();
      assert(await page.locator("#language-select").inputValue() === language, `${language} was lost on reload`);
      if (mobile) await page.getByRole("button", { name: "Open menu" }).click();
      await page.locator("#language-select").selectOption("German");
      assert(await page.locator("#language-select").inputValue() === "German", "Existing German profile cannot be opened");
      assert(errors.length === 0, `Browser errors: ${errors.join(", ")}`);
      await context.close();
      console.log(`${language} · ${viewport.width}: selection, placement, no samples, reload and German profile OK`);
    }
    for (const language of ["English", "Spanish"]) {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
      const page = await context.newPage();
      await page.goto(baseUrl);
      const choices = await openWizard(page, mobile);
      await choices.getByRole("button", { name: new RegExp(`^${language}`) }).click();
      await reachStart(page, language);
      await page.getByText("Optional grammar screening").waitFor();
      assert(await page.getByRole("button", { name: /Take adaptive assessment/ }).isEnabled(), `${language} Quick was disabled`);
      await checkOverflow(page, `${language} starting point`);
      await context.close();
      console.log(`${language} · ${viewport.width}: Quick remains available`);
    }
  }
} finally {
  await browser.close();
}
