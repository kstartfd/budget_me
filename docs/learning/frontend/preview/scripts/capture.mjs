import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const output = path.resolve(here, "../../screenshots");
const baseUrl = process.env.DESIGN_PREVIEW_URL ?? "http://127.0.0.1:5187/";
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH || undefined,
  args: ["--no-sandbox"],
});

const desktop = { width: 1440, height: 900 };
const telegram = { width: 390, height: 844 };
const nav = (page) => page.getByRole("navigation", { name: "Learning navigation" });

const shots = [
  { name: "01-overview-active-desktop", viewport: desktop },
  { name: "02-overview-new-desktop", viewport: desktop, state: "new" },
  { name: "03-overview-completed-desktop", viewport: desktop, state: "done" },
  { name: "04-overview-unfinished-assessment-desktop", viewport: desktop, state: "unfinished" },
  { name: "05-overview-due-review-desktop", viewport: desktop, state: "due" },
  { name: "06-overview-insufficient-data-desktop", viewport: desktop, state: "insufficient" },
  { name: "07-overview-missing-ai-key-desktop", viewport: desktop, state: "missing-ai" },
  { name: "08-overview-unavailable-service-desktop", viewport: desktop, state: "unavailable" },
  { name: "09-onboarding-no-language-desktop", viewport: desktop, noLanguage: true },
  { name: "10-learning-path-desktop", viewport: desktop, section: "Learning Path" },
  { name: "11-knowledge-base-desktop", viewport: desktop, section: "Knowledge Base" },
  { name: "12-practice-desktop", viewport: desktop, section: "Practice" },
  { name: "13-assessments-desktop", viewport: desktop, section: "Assessments" },
  { name: "14-progress-desktop", viewport: desktop, section: "Progress" },
  { name: "15-ai-tutor-desktop", viewport: desktop, section: "AI Tutor" },
  { name: "16-settings-desktop", viewport: desktop, section: "Settings" },
  { name: "17-overview-new-telegram", viewport: telegram, state: "new" },
  { name: "18-navigation-telegram", viewport: telegram, menu: true },
  { name: "19-assessments-telegram", viewport: telegram, section: "Assessments" },
  { name: "20-knowledge-base-telegram", viewport: telegram, section: "Knowledge Base" },
  { name: "21-learning-path-no-program-desktop", viewport: desktop, section: "Learning Path", state: "new" },
  { name: "22-learning-path-completed-desktop", viewport: desktop, section: "Learning Path", state: "done" },
  { name: "23-learning-path-no-program-telegram", viewport: telegram, section: "Learning Path", state: "new" },
  { name: "24-learning-path-current-desktop", viewport: desktop, section: "Learning Path", state: "current" },
  { name: "25-learning-path-unfinished-assessment-desktop", viewport: desktop, section: "Learning Path", state: "unfinished" },
  { name: "26-learning-path-due-review-desktop", viewport: desktop, section: "Learning Path", state: "due" },
  { name: "27-learning-path-insufficient-data-desktop", viewport: desktop, section: "Learning Path", state: "insufficient" },
  { name: "28-learning-path-missing-ai-key-desktop", viewport: desktop, section: "Learning Path", state: "missing-ai" },
  { name: "29-learning-path-unavailable-service-desktop", viewport: desktop, section: "Learning Path", state: "unavailable" },
  { name: "30-learning-path-unfinished-assessment-telegram", viewport: telegram, section: "Learning Path", state: "unfinished" },
  { name: "31-learning-path-no-language-desktop", viewport: desktop, section: "Learning Path", noLanguage: true },
  { name: "32-learning-path-no-language-telegram", viewport: telegram, section: "Learning Path", noLanguage: true },
  { name: "33-knowledge-base-new-desktop", viewport: desktop, section: "Knowledge Base", state: "new" },
  { name: "34-knowledge-base-insufficient-desktop", viewport: desktop, section: "Knowledge Base", state: "insufficient" },
  { name: "35-practice-new-desktop", viewport: desktop, section: "Practice", state: "new" },
  { name: "36-practice-due-review-desktop", viewport: desktop, section: "Practice", state: "due" },
  { name: "37-practice-missing-ai-key-desktop", viewport: desktop, section: "Practice", state: "missing-ai" },
  { name: "38-practice-unavailable-service-desktop", viewport: desktop, section: "Practice", state: "unavailable" },
  { name: "39-assessments-unfinished-desktop", viewport: desktop, section: "Assessments", state: "unfinished" },
  { name: "40-assessments-missing-ai-key-desktop", viewport: desktop, section: "Assessments", state: "missing-ai" },
  { name: "41-assessments-unavailable-service-desktop", viewport: desktop, section: "Assessments", state: "unavailable" },
  { name: "42-progress-new-desktop", viewport: desktop, section: "Progress", state: "new" },
  { name: "43-progress-insufficient-desktop", viewport: desktop, section: "Progress", state: "insufficient" },
  { name: "44-progress-unavailable-service-desktop", viewport: desktop, section: "Progress", state: "unavailable" },
  { name: "45-ai-tutor-missing-ai-key-desktop", viewport: desktop, section: "AI Tutor", state: "missing-ai" },
  { name: "46-ai-tutor-unavailable-service-desktop", viewport: desktop, section: "AI Tutor", state: "unavailable" },
  { name: "47-settings-missing-ai-key-desktop", viewport: desktop, section: "Settings", state: "missing-ai" },
  { name: "48-practice-new-telegram", viewport: telegram, section: "Practice", state: "new" },
  { name: "49-ai-tutor-missing-ai-key-telegram", viewport: telegram, section: "AI Tutor", state: "missing-ai" },
  { name: "50-progress-insufficient-telegram", viewport: telegram, section: "Progress", state: "insufficient" },
  { name: "51-quick-question-desktop", viewport: desktop, section: "Assessments", state: "new", flow: "quick-question" },
  { name: "52-quick-question-telegram", viewport: telegram, section: "Assessments", state: "new", flow: "quick-question", fullPage: true },
  { name: "53-quick-paused-desktop", viewport: desktop, section: "Assessments", state: "new", flow: "quick-paused" },
  { name: "54-quick-paused-telegram", viewport: telegram, section: "Assessments", state: "new", flow: "quick-paused", fullPage: true },
  { name: "55-quick-result-desktop", viewport: desktop, section: "Assessments", state: "new", flow: "quick-result" },
  { name: "56-quick-result-telegram", viewport: telegram, section: "Assessments", state: "new", flow: "quick-result", fullPage: true },
  { name: "57-vocabulary-choice-desktop", viewport: desktop, section: "Assessments", state: "vocabulary", flow: "vocabulary-choice" },
  { name: "58-vocabulary-choice-telegram", viewport: telegram, section: "Assessments", state: "vocabulary", flow: "vocabulary-choice", fullPage: true },
  { name: "59-vocabulary-typing-desktop", viewport: desktop, section: "Assessments", state: "vocabulary", flow: "vocabulary-typing" },
  { name: "60-vocabulary-typing-telegram", viewport: telegram, section: "Assessments", state: "vocabulary", flow: "vocabulary-typing", fullPage: true },
  { name: "61-vocabulary-paused-desktop", viewport: desktop, section: "Assessments", state: "vocabulary", flow: "vocabulary-paused" },
  { name: "62-vocabulary-paused-telegram", viewport: telegram, section: "Assessments", state: "vocabulary", flow: "vocabulary-paused", fullPage: true },
  { name: "63-vocabulary-result-desktop", viewport: desktop, section: "Assessments", state: "vocabulary", flow: "vocabulary-result" },
  { name: "64-vocabulary-result-telegram", viewport: telegram, section: "Assessments", state: "vocabulary", flow: "vocabulary-result", fullPage: true },
  { name: "65-vocabulary-insufficient-desktop", viewport: desktop, section: "Assessments", state: "vocabulary", flow: "vocabulary-insufficient" },
  { name: "66-vocabulary-insufficient-telegram", viewport: telegram, section: "Assessments", state: "vocabulary", flow: "vocabulary-insufficient", fullPage: true },
  { name: "67-path-ready-desktop", viewport: desktop, section: "Learning Path", state: "ready" },
  { name: "68-path-ready-telegram", viewport: telegram, section: "Learning Path", state: "ready", fullPage: true },
  { name: "69-path-generating-desktop", viewport: desktop, section: "Learning Path", state: "generating" },
  { name: "70-path-generating-telegram", viewport: telegram, section: "Learning Path", state: "generating", fullPage: true },
  { name: "71-path-failed-desktop", viewport: desktop, section: "Learning Path", state: "genfail" },
  { name: "72-path-failed-telegram", viewport: telegram, section: "Learning Path", state: "genfail", fullPage: true },
  { name: "73-assessment-current-app-desktop", viewport: desktop, section: "Assessments", state: "current" },
  { name: "74-assessment-current-app-telegram", viewport: telegram, section: "Assessments", state: "current", fullPage: true },
];

async function showFlow(page, flow) {
  if (!flow) return;
  if (flow.startsWith("quick-")) {
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: "Start assessment" }).click();
    if (flow === "quick-question") return;
    await page.getByRole("radio", { name: "is", exact: true }).check();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    if (flow === "quick-paused") {
      await page.getByRole("button", { name: "Save and exit" }).click();
      return;
    }
    await page.getByLabel("Your answer").fill("went");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    return;
  }
  await page.getByRole("button", { name: "Start sample assessment" }).click();
  if (flow === "vocabulary-choice") return;
  if (flow === "vocabulary-insufficient") {
    await page.getByRole("button", { name: "I don't know" }).click();
    await page.getByRole("button", { name: "I don't know" }).click();
    return;
  }
  await page.getByRole("radio", { name: "sister", exact: true }).check();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  if (flow === "vocabulary-typing") return;
  if (flow === "vocabulary-paused") {
    await page.getByRole("button", { name: "Save and exit" }).click();
    return;
  }
  await page.getByLabel("Your answer in English").fill("bread");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
}

await mkdir(output, { recursive: true });
try {
  for (const shot of shots) {
    const context = await browser.newContext({ viewport: shot.viewport, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(baseUrl);
    await page.getByRole("heading", { name: "Your learning overview" }).waitFor();

    if (shot.noLanguage) {
      if (shot.viewport.width < 768) {
        await page.getByRole("button", { name: "Open menu" }).click();
      }
      await page.locator("#language-select").selectOption("");
      await page.getByRole("heading", { name: "Add your first language" }).waitFor();
    } else if (shot.state) {
      await page.locator("#preview-state").selectOption(shot.state);
    }
    if (shot.section) {
      if (shot.viewport.width < 768) {
        await page.getByRole("button", { name: "Open menu" }).click();
      }
      await nav(page).getByRole("button", { name: shot.section, exact: true }).click();
    }
    if (shot.menu) {
      await page.getByRole("button", { name: "Open menu" }).click();
      await nav(page).waitFor();
    }
    await showFlow(page, shot.flow);
    await page.evaluate(() => document.fonts.ready);
    // Let the navigation hover/selection transition settle before capture.
    await page.waitForTimeout(200);
    if (errors.length) throw new Error(`${shot.name}: ${errors.join("; ")}`);
    await page.screenshot({ path: path.join(output, `${shot.name}.png`), fullPage: Boolean(shot.fullPage) });
    console.log(`${shot.name}.png — ${shot.viewport.width}×${shot.viewport.height}`);
    await context.close();
  }
} finally {
  await browser.close();
}
