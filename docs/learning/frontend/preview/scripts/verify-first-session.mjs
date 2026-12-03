import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const baseUrl = process.env.DESIGN_PREVIEW_URL ?? "http://127.0.0.1:5187/";
const capture = process.argv.includes("--capture");
const output = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../screenshots");
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox"] });
const assert = (condition, message) => { if (!condition) throw new Error(message); };

async function navigate(page, label, mobile) {
  if (mobile) await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("navigation", { name: "Learning navigation" }).getByRole("button", { name: label, exact: true }).click();
}
async function shot(page, number, name, mobile) {
  if (capture) {
    const viewport = page.viewportSize();
    await page.mouse.move(viewport.width - 2, viewport.height - 2);
    await page.screenshot({ path: path.join(output, `${number}-${name}-${mobile ? "telegram" : "desktop"}.png`), fullPage: mobile });
  }
}
async function noOverflow(page, state) {
  const { width, viewport } = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: document.documentElement.clientWidth }));
  assert(width <= viewport, `${state}: horizontal overflow ${width} > ${viewport}`);
}

try {
  if (capture) await mkdir(output, { recursive: true });
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const mobile = viewport.width < 768;
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(baseUrl);

    if (mobile) {
      const opener = page.getByRole("button", { name: "Open menu" });
      await opener.click();
      await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Close menu");
      await page.keyboard.press("Escape");
      assert(await opener.evaluate(el => el === document.activeElement), "Escape did not return focus to the menu opener");
      assert(await opener.getAttribute("aria-expanded") === "false", "Escape did not close the menu");
      await opener.click();
    }
    await page.locator("#language-select").selectOption("");
    await page.getByRole("heading", { name: "Add your first language" }).waitFor();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: "English", exact: false }).last().click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByLabel("Preferred explanation language").selectOption("Russian");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByLabel("Travel", { exact: true }).check();
    await page.getByRole("button", { name: "Vocabulary", exact: true }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByLabel("Weekly study target").selectOption("1 hour");
    await page.getByLabel("Preferred session duration").selectOption("15 minutes");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: "Continue to learning path" }).click();
    await page.getByRole("heading", { name: "Create your English learning path" }).waitFor();
    await page.getByText("Start at A1 without an assessment.").waitFor();
    const profile = page.getByRole("heading", { name: "English profile" }).locator("..");
    await profile.getByText("Russian", { exact: true }).waitFor();
    await profile.getByText("1 hour", { exact: true }).waitFor();
    await profile.getByText("15 minutes", { exact: true }).waitFor();
    await profile.getByText("Vocabulary", { exact: true }).waitFor();
    assert(await page.getByRole("heading", { name: "Find your starting point" }).count() === 0, "Starting method was requested again");
    await noOverflow(page, "path confirmation");
    await shot(page, mobile ? "76" : "75", "first-path-confirmation", mobile);
    await page.getByRole("button", { name: "Create learning path" }).click();
    await page.getByRole("button", { name: "Preview failed build" }).click();
    await page.getByRole("heading", { name: "The learning path could not be created" }).waitFor();
    await profile.getByText("Russian", { exact: true }).waitFor();
    await profile.getByText("1 hour", { exact: true }).waitFor();
    await profile.getByText("A1 · from scratch", { exact: true }).waitFor();
    await profile.getByText("Vocabulary", { exact: true }).waitFor();
    await shot(page, mobile ? "78" : "77", "first-path-failure", mobile);
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await page.getByRole("button", { name: "Preview created plan" }).click();
    await page.getByRole("heading", { name: "The verb to be: am, is, are" }).waitFor();
    await page.waitForFunction(() => document.activeElement?.textContent === "The verb to be: am, is, are");
    await page.getByText("Explanations: Russian", { exact: true }).waitFor();
    await page.getByText("Priority skills: Vocabulary", { exact: true }).waitFor();
    await page.getByText("1 hour", { exact: true }).waitFor();
    await shot(page, mobile ? "80" : "79", "first-created-plan", mobile);
    await page.getByRole("button", { name: "Continue learning", exact: true }).click();
    await page.getByRole("heading", { name: "The verb to be: am, is, are" }).waitFor();
    await page.getByText("Program activity · English").waitFor();
    await page.getByRole("heading", { name: "Choose the correct introduction." }).waitFor();
    assert(await page.getByRole("heading", { name: "Choose an activity" }).count() === 0, "Selected program exercise opened a generic chooser");
    await shot(page, mobile ? "82" : "81", "first-program-exercise", mobile);
    await page.getByRole("radio", { name: "I am Anna." }).check();
    await page.getByRole("button", { name: "Check sample answer" }).click();
    await page.getByRole("heading", { name: "Exercise completed" }).waitFor();
    assert(await page.getByRole("button", { name: "Check sample answer" }).count() === 0, "Completed exercise still offers Check answer");
    await page.getByText("This sample attempt is recorded in this preview's progress.").waitFor();
    await shot(page, mobile ? "84" : "83", "first-program-result", mobile);
    await page.getByRole("button", { name: "Continue to Introduce yourself" }).click();
    await page.getByRole("heading", { name: "Introduce yourself", exact: true }).waitFor();
    await page.getByRole("heading", { name: "How would you answer: What is your name?" }).waitFor();
    await navigate(page, "Progress", mobile);
    await page.waitForFunction(() => document.activeElement?.textContent === "Your English learning progress");
    await page.getByText("1 total · 1 in the last 7 days").waitFor();
    await page.getByText("Tracked items", { exact: true }).locator("..").getByText("1", { exact: true }).waitFor();
    await page.getByRole("heading", { name: "Preliminary skill estimates" }).waitFor();
    await page.getByText(/Not available yet\. Estimates appear separately/).waitFor();
    assert(await page.getByText(/Sample [ABC][12]/).count() === 0, "One exercise fabricated a skill estimate");
    await shot(page, mobile ? "86" : "85", "first-progress", mobile);
    await page.reload();
    await page.getByRole("heading", { name: "Your learning overview" }).waitFor();
    await navigate(page, "Learning Path", mobile);
    await page.getByText("Explanations: Russian", { exact: true }).waitFor();
    await page.getByText("Current focus", { exact: true }).locator("..").getByText("Introduce yourself", { exact: true }).waitFor();
    await page.getByText("Completed", { exact: true }).first().waitFor();
    const activityRow = page.getByText("Ask simple questions", { exact: true }).locator("../..");
    await activityRow.getByRole("button", { name: "Details" }).click();
    await page.getByRole("dialog", { name: "Activity details" }).getByRole("button", { name: "Open activity" }).click();
    await page.getByRole("heading", { name: "Ask simple questions" }).waitFor();
    await page.getByText("Program activity · English").waitFor();
    await page.getByRole("heading", { name: "Choose the question." }).waitFor();

    await navigate(page, "Knowledge Base", mobile);
    await page.getByRole("searchbox", { name: "Search the knowledge base" }).fill("Present Perfect vs Past Simple");
    const rule = page.getByRole("button", { name: "Present Perfect vs Past Simple", exact: true });
    await rule.click();
    await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Close preview");
    await page.keyboard.press("Escape");
    assert(await rule.evaluate(el => el === document.activeElement), "Closing the rule preview did not restore focus");
    await rule.click();
    await page.getByRole("dialog", { name: "Knowledge item preview" }).getByRole("button", { name: "Practise this item" }).click();
    await page.getByRole("heading", { name: "Present Perfect vs Past Simple" }).waitFor();
    await page.getByText("Free rule practice · English").waitFor();
    await page.getByRole("heading", { name: "Which sentence uses the correct tense with ‘yesterday’?" }).waitFor();
    await shot(page, mobile ? "88" : "87", "selected-free-practice", mobile);
    await page.getByRole("radio", { name: "I visited London yesterday." }).check();
    await page.getByRole("button", { name: "Check sample answer" }).click();
    await page.getByText("Free practice is not added to tracked progress.").waitFor();
    await page.getByRole("button", { name: "Back to Knowledge Base" }).click();
    await page.getByRole("searchbox", { name: "Search the knowledge base" }).fill("Word order in statements");
    await page.getByRole("button", { name: "Word order in statements", exact: true }).click();
    await page.getByRole("dialog", { name: "Knowledge item preview" }).getByRole("button", { name: "Practise this item" }).click();
    await page.getByRole("heading", { name: "Word order in statements", exact: true }).waitFor();
    await page.getByRole("heading", { name: "Choose the description of Word order in statements." }).waitFor();
    await navigate(page, "Progress", mobile);
    await page.getByText("1 total · 1 in the last 7 days").waitFor();

    await page.locator("#preview-state").selectOption("due");
    await navigate(page, "Learning Path", mobile);
    await page.getByRole("button", { name: "Start review", exact: true }).first().click();
    await page.getByRole("heading", { name: "Past Simple: irregular verbs" }).waitFor();
    await page.getByText("Review · English").waitFor();
    await page.getByLabel("Your answer").fill("went");
    await page.getByRole("button", { name: "Check sample answer" }).click();
    await page.getByRole("button", { name: "View progress" }).click();
    await page.getByText("2 total · 2 in the last 7 days").waitFor();
    await noOverflow(page, "progress");
    if (mobile) await page.getByRole("button", { name: "Open menu" }).click();
    await page.locator("#language-select").selectOption("Spanish");
    await navigate(page, "Progress", mobile);
    assert(await page.getByText("2 total · 2 in the last 7 days").count() === 0, "English progress leaked into Spanish");
    if (mobile) await page.getByRole("button", { name: "Open menu" }).click();
    await page.locator("#language-select").selectOption("English");
    await navigate(page, "Progress", mobile);
    await page.getByText("2 total · 2 in the last 7 days").waitFor();
    await navigate(page, "Settings", mobile);
    await page.getByRole("button", { name: "Start over in this preview" }).click();
    await page.getByRole("dialog", { name: "Reset demo learner" }).getByRole("button", { name: "Reset demo" }).click();
    await page.getByRole("heading", { name: "Add your first language" }).waitFor();
    await page.waitForFunction(() => localStorage.getItem("learning.preview.profiles.v1") === "{}" && localStorage.getItem("learning.preview.progress.v1") === "{}");
    assert(errors.length === 0, errors.join("; "));
    await context.close();

    const aiContext = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    const aiPage = await aiContext.newPage();
    await aiPage.goto(baseUrl);
    await aiPage.locator("#preview-state").selectOption("missing-ai");
    await navigate(aiPage, "Assessments", mobile);
    assert(await aiPage.getByRole("heading", { name: "AI key required for assessment" }).count() === 0, "Quick is blocked solely by missing AI key");
    await aiPage.getByRole("button", { name: "Continue", exact: true }).click();
    await aiPage.getByRole("button", { name: "Start assessment" }).click();
    await aiPage.getByRole("radio", { name: "is", exact: true }).check();
    await aiPage.getByRole("button", { name: "Continue", exact: true }).click();
    await aiPage.getByRole("heading", { name: "Additional questions need an AI provider" }).waitFor();
    await aiPage.getByText(/Your submitted response is saved/).waitFor();
    await shot(aiPage, mobile ? "90" : "89", "quick-provider-needed", mobile);
    await aiPage.getByRole("button", { name: "Open Settings" }).click();
    await aiPage.getByText("Not connected", { exact: true }).waitFor();
    await aiPage.getByRole("button", { name: "Preview connected state" }).click();
    await aiPage.getByRole("button", { name: "Return to assessment" }).waitFor();
    await shot(aiPage, mobile ? "92" : "91", "settings-return-to-assessment", mobile);
    await aiPage.getByRole("button", { name: "Return to assessment" }).click();
    await aiPage.getByRole("heading", { name: "Complete the sentence: Yesterday I ___ to school." }).waitFor();
    await aiPage.getByLabel("Your answer").fill("went");
    await aiPage.getByRole("button", { name: "Continue", exact: true }).click();
    await aiPage.getByRole("heading", { name: "Grammar screening complete" }).waitFor();
    await noOverflow(aiPage, "assessment recovery");
    if (!mobile) {
      for (const mode of ["manual", "quick"]) {
        const modeContext = await browser.newContext({ viewport, deviceScaleFactor: 1 });
        const modePage = await modeContext.newPage();
        await modePage.goto(baseUrl);
        await modePage.locator("#language-select").selectOption("");
        for (let step = 0; step < 5; step++) await modePage.getByRole("button", { name: "Continue", exact: true }).click();
        if (mode === "manual") {
          await modePage.getByRole("button", { name: /Select a starting point/ }).click();
          await modePage.getByLabel("Approximate level").selectOption("B2");
          await modePage.getByRole("button", { name: "Continue to learning path" }).click();
          await modePage.getByText("Use B2 as your self-reported starting point.").waitFor();
        } else {
          await modePage.getByRole("button", { name: /Take adaptive assessment/ }).click();
          await modePage.getByRole("button", { name: "Continue to assessment" }).click();
          await modePage.getByRole("heading", { name: "Quick grammar assessment" }).waitFor();
        }
        assert(await modePage.getByRole("heading", { name: "Find your starting point" }).count() === 0, `${mode} start was requested again`);
        await modeContext.close();
      }
    }
    console.log(`${viewport.width}×${viewport.height}: onboarding → retry → selected exercise → progress; rule, review, AI recovery and menu OK`);
    await aiContext.close();
  }
} finally {
  await browser.close();
}
