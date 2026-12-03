import { chromium } from "@playwright/test";

const baseUrl = process.env.DESIGN_PREVIEW_URL ?? "http://127.0.0.1:5187/";
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH || undefined,
  args: ["--no-sandbox"],
});

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function section(page, name, mobile) {
  if (mobile) await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("navigation", { name: "Learning navigation" }).getByRole("button", { name, exact: true }).click();
}

async function focused(page, heading) {
  const element = page.getByRole("heading", { name: heading });
  await element.waitFor();
  await page.waitForFunction(text => document.activeElement?.textContent === text, heading);
}

async function noOverflow(page, label) {
  const details = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    width: document.documentElement.scrollWidth,
    clipped: [...document.querySelectorAll("main button")].filter(button => button.clientWidth && button.scrollWidth > button.clientWidth + 1).map(button => button.textContent),
  }));
  assert(details.width <= details.viewport && details.clipped.length === 0, `${label} overflows: ${JSON.stringify(details)}`);
}

try {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const mobile = viewport.width < 768;
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(baseUrl);

    // A synthetic paused example must not create a real attempt in the app snapshot.
    await page.locator("#preview-state").selectOption("unfinished");
    await section(page, "Assessments", mobile);
    await page.getByRole("heading", { name: "Assessment paused" }).waitFor();
    await page.locator("#preview-state").selectOption("current");
    await page.getByRole("button", { name: "Open learning path" }).waitFor();
    await page.getByRole("button", { name: "Open learning path" }).click();
    await page.getByRole("heading", { name: "Your modules" }).waitFor();

    // Quick grammar: pause before answering, resume, answer both formats and build.
    await page.locator("#preview-state").selectOption("new");
    await section(page, "Assessments", mobile);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: "Start assessment" }).click();
    await focused(page, "She ___ a student.");
    await page.getByRole("button", { name: "Save and exit" }).click();
    await focused(page, "Assessment paused");
    await page.getByText("No answers submitted yet.", { exact: false }).waitFor();
    await page.getByRole("button", { name: "Resume assessment" }).click();
    await page.getByRole("radio", { name: "is", exact: true }).check();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByLabel("Your answer").fill("went");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await focused(page, "Grammar screening complete");
    await page.getByText("Vocabulary, reading, listening, speaking, writing and pronunciation").waitFor();
    await noOverflow(page, `grammar result ${viewport.width}`);
    await page.getByRole("button", { name: "Continue to learning path" }).click();
    await page.getByRole("button", { name: "Create learning path" }).click();
    await focused(page, "Building your learning path");
    await page.locator("#preview-state").selectOption("genfail");
    await focused(page, "The learning path could not be created");

    // Stress long translated text on the error and retry actions.
    await page.evaluate(() => {
      const heading = [...document.querySelectorAll("h2")].find(el => el.textContent === "The learning path could not be created");
      if (heading) heading.textContent = "Не удалось создать персональный учебный план для выбранного языка";
      for (const button of document.querySelectorAll("main button")) {
        if (button.textContent === "Retry") button.textContent = "Повторить создание учебного плана";
        if (button.textContent === "Change starting point") button.textContent = "Изменить первоначальный уровень подготовки";
      }
    });
    await noOverflow(page, `long translated path error ${viewport.width}`);
    await page.screenshot({ path: `/private/tmp/learning-long-copy-${viewport.width}.png`, fullPage: true });
    await page.getByRole("button", { name: "Повторить создание учебного плана" }).click();
    await focused(page, "Building your learning path");
    await page.getByRole("button", { name: "Preview created plan" }).click();
    await page.getByRole("heading", { name: "Your modules" }).waitFor();

    await page.evaluate(() => localStorage.removeItem("magicpath.learning.assessment.English"));
    await page.locator("#preview-state").selectOption("new");
    await section(page, "Assessments", mobile);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: "Start assessment" }).click();
    await page.getByRole("button", { name: "I don't know" }).click();
    await page.getByRole("button", { name: "Save and exit" }).click();
    await page.getByRole("button", { name: "View progress so far" }).click();
    await focused(page, "Assessment in progress");
    await page.getByRole("button", { name: "Resume assessment" }).click();
    await page.getByRole("button", { name: "I don't know" }).click();
    await focused(page, "Not enough information yet");
    assert(await page.getByRole("button", { name: "Resume assessment" }).count() === 0, "An ended insufficient grammar attempt can be resumed");

    // The vocabulary preview is isolated and does not grade or infer a CEFR level.
    await page.locator("#preview-state").selectOption("vocabulary");
    await section(page, "Assessments", mobile);
    await page.getByRole("button", { name: "Start sample assessment" }).click();
    await focused(page, "Выберите английское слово: «сестра» (член семьи).");
    await page.keyboard.press("Tab");
    assert(await page.getByRole("radio", { name: "mother" }).evaluate(el => el === document.activeElement), "Keyboard did not reach the first vocabulary answer");
    await page.keyboard.press("Space");
    assert(await page.getByRole("radio", { name: "mother" }).isChecked(), "Space did not select the vocabulary answer");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await focused(page, "Напишите по-английски: «хлеб» (продукт питания).");
    await page.getByLabel("Your answer in English").fill("draft");
    await page.getByRole("button", { name: "Save and exit" }).click();
    await focused(page, "Assessment paused");
    await section(page, "Overview", mobile);
    await section(page, "Assessments", mobile);
    await page.getByRole("button", { name: "View progress so far" }).click();
    await focused(page, "Assessment in progress");
    await page.getByRole("button", { name: "Resume assessment" }).click();
    assert(await page.getByLabel("Your answer in English").inputValue() === "", "An unsubmitted vocabulary draft survived pause");
    await page.getByLabel("Your answer in English").fill("bread");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await focused(page, "Vocabulary sample completed");
    await page.getByText("Grammar, reading, listening, speaking, writing and pronunciation").waitFor();
    await noOverflow(page, `vocabulary result ${viewport.width}`);
    await section(page, "Overview", mobile);
    await section(page, "Assessments", mobile);
    await page.getByRole("heading", { name: "Vocabulary sample completed" }).waitFor();
    await page.getByRole("button", { name: "Reset sample" }).click();
    await page.getByRole("button", { name: "Start sample assessment" }).click();
    await page.getByRole("button", { name: "I don't know" }).click();
    await page.getByRole("button", { name: "I don't know" }).click();
    await focused(page, "Not enough information yet");
    assert(await page.getByRole("button", { name: "Resume assessment" }).count() === 0, "An ended insufficient attempt can be resumed");
    await noOverflow(page, `insufficient vocabulary result ${viewport.width}`);

    if (mobile) await page.getByRole("button", { name: "Open menu" }).click();
    await page.locator("#language-select").selectOption("Spanish");
    await page.locator("#preview-state").selectOption("new");
    await section(page, "Assessments", mobile);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: "Start assessment" }).click();
    await focused(page, "Choose the correct introduction.");
    await page.getByRole("radio", { name: "Yo soy estudiante." }).check();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await focused(page, "Ayer yo ___ al mercado.");
    if (mobile) await page.getByRole("button", { name: "Open menu" }).click();
    await page.locator("#language-select").selectOption("German");
    await section(page, "Assessments", mobile);
    assert(await page.getByRole("button", { name: /Quick assessment/ }).isDisabled(), "German Quick assessment unexpectedly available");
    assert(errors.length === 0, errors.join("; "));
    console.log(`${viewport.width}×${viewport.height}: English/Spanish Quick, path retry, vocabulary, focus and long-copy checks OK`);
    await context.close();
  }
} finally {
  await browser.close();
}
