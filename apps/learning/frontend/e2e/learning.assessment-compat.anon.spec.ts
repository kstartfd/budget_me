import { expect, test, type Page } from "@playwright/test"

import { isUnsupportedAssessment } from "../src/features/assessment/compatibility"
import { UNSUPPORTED_ASSESSMENT_VALUE } from "../src/features/assessment/schemas"
import { pathTestSchema } from "../src/features/path/schemas"

test.use({ video: "off" })

const createdAt = "2026-01-01T10:00:00Z"
const teacher = {
  id: "teacher-en", language: "en", translationLanguage: "ru", explainInTarget: false,
  explainLanguage: "ru", createdAt, path: null,
}
const question = {
  key: "q-1", skill: "grammar", text: "", prompt: "She ___ a student.",
  options: ["am", "is", "are", "be"], type: "multiple_choice",
}
const section = {
  id: "section-1", skill: "grammar", position: 0, status: "in_progress",
  currentBand: "A2", batch: 1, answered: 0, maxQuestions: 30,
}
const progress = {
  type: "quick_screening", status: "in_progress", learnerProfileId: teacher.id,
  batch: 1, answered: 0, maxQuestions: 30, sections: [section],
}
const grammar = {
  id: "assessment-1", kind: "placement", language: "en", translationLanguage: "ru",
  level: "A2", startLevel: "A2", levelReached: "", passed: false,
  status: "in_progress", questions: [question], asked: 0, correct: 0, needed: 6,
  createdAt, completedAt: null, assessment: progress,
}
const result = {
  difficultyRange: null, evidenceSufficiency: "insufficient", conflictingEvidence: false,
  skillEstimates: [], sections: [{ skill: "grammar", status: "partial", stopReason: "learner_stopped",
    evidenceSufficiency: "insufficient", difficultyRange: null, usableEvidence: 0, evidenceIds: [] }],
  unassessedSkills: ["vocabulary"], knowledgeOutcomes: [], demonstratedStrengths: [], knowledgeGaps: [],
  recommendedKnowledgeChecks: [], recommendedLearningObjectives: [],
}
const terminal = {
  ...grammar, status: "done", questions: [], completedAt: createdAt,
  assessment: { ...progress, status: "partial", sections: [{ ...section, status: "partial" }], result },
}
const without = (value: object, key: string) =>
  Object.fromEntries(Object.entries(value).filter(([name]) => name !== key))

// Contract checks use the same schema and compatibility guard as the app.
test("grammar and historical shapes parse without changing behavior", () => {
  for (const type of ["multiple_choice", "open_gap_fill", "error_correction", "sentence_transformation", "vocabulary_in_context", "reading_comprehension"]) {
    const parsed = pathTestSchema.parse({ ...grammar, questions: [{ ...question, type }] })
    expect(parsed.questions[0].type).toBe(type)
    expect(isUnsupportedAssessment(parsed)).toBe(false)
  }
  const historical = pathTestSchema.parse({
    ...grammar, questions: [without(question, "type")],
    assessment: without(progress, "sections"),
  })
  expect(historical.questions[0].type).toBeUndefined()
  expect(isUnsupportedAssessment(historical)).toBe(false)
  const legacy = pathTestSchema.parse(without({ ...grammar, questions: [without(question, "type")] }, "assessment"))
  expect(isUnsupportedAssessment(legacy)).toBe(false)
  expect(isUnsupportedAssessment(pathTestSchema.parse(terminal))).toBe(false)
})

test("unknown types, lifecycle states and formats parse as unsupported", () => {
  const cases = [
    { ...grammar, assessment: { ...progress, type: "skill_assessment", result: { evidenceSufficiency: "insufficient" } } },
    { ...grammar, kind: "future_test_kind" },
    { ...grammar, status: "future_test_state" },
    { ...grammar, assessment: { ...progress, status: "future_assessment_state" } },
    { ...grammar, assessment: { ...progress, sections: [{ ...section, status: "future_section_state" }] } },
    { ...grammar, assessment: { ...progress, sections: [{ ...section, result: { status: "future_result_state" } }] } },
    { ...terminal, assessment: { ...terminal.assessment, result: { ...result, sections: [{ ...result.sections[0], status: "future_result_state" }] } } },
    { ...grammar, questions: [{ ...question, type: "future_question_format" }] },
    { ...grammar, assessment: { ...progress, sections: [{ ...section, skill: "vocabulary" }] } },
  ]
  for (const value of cases) {
    const parsed = pathTestSchema.parse(value)
    expect(isUnsupportedAssessment(parsed)).toBe(true)
  }
  const future = pathTestSchema.parse(cases[0])
  expect(future.assessment?.type).toBe(UNSUPPORTED_ASSESSMENT_VALUE)
  expect(future.assessment?.result).toBeUndefined()
})

test("missing required fields and wrong types are not accepted as assessments", () => {
  const malformed = [
    without(grammar, "status"),
    without(grammar, "kind"),
    { ...grammar, kind: 12 },
    { ...grammar, status: null },
    { ...grammar, assessment: without(progress, "type") },
    { ...grammar, assessment: without(progress, "status") },
    { ...grammar, assessment: { ...progress, status: 12 } },
    { ...grammar, assessment: { ...progress, type: 12 } },
    { ...grammar, assessment: { ...progress, type: "" } },
    { ...grammar, assessment: { ...progress, answered: "2" } },
    { ...grammar, assessment: { ...progress, type: "skill_assessment", result: "invalid" } },
    { ...grammar, questions: [without(question, "prompt")] },
    { ...grammar, questions: [{ ...question, type: 42 }] },
    { ...grammar, questions: [{ ...question, options: "invalid" }] },
    { ...terminal, assessment: { ...terminal.assessment, result: { ...result, evidenceSufficiency: 42 } } },
  ]
  for (const value of malformed) expect(pathTestSchema.safeParse(value).success).toBe(false)
})

async function mockAssessment(page: Page, initial: unknown, afterAnswer?: unknown, rememberSetup = false, rememberAssessment = true) {
  let current = initial
  let reads = 0
  const writes: string[] = []
  const bodies: unknown[] = []
  await page.addInitScript(({ setup, remember }) => {
    localStorage.setItem("learning_app.token.v1", "test-token")
    if (remember) localStorage.setItem("learning_app.assessment.test-user.teacher-en", JSON.stringify("assessment-1"))
    if (setup) localStorage.setItem("learning_app.home.v1.setup.test-user.en", JSON.stringify({ testId: "assessment-1" }))
  }, { setup: rememberSetup, remember: rememberAssessment })
  await page.route("**/api/v1/**", (route) => {
    const { pathname } = new URL(route.request().url())
    const method = route.request().method()
    const reply = (data: unknown, status = 200) => route.fulfill({ status, json: { code: status < 400 ? 0 : status, message: "success", data } })
    if (pathname === "/api/v1/me") return reply({ id: "test-user", first_name: "Learner" })
    if (pathname === "/api/v1/learning/path/teachers") return reply([teacher])
    if (pathname === "/api/v1/learning/ai/settings") return reply(null, 404)
    if (pathname === "/api/v1/learning/path/tests" && method === "POST") {
      writes.push(pathname)
      bodies.push(route.request().postDataJSON())
      return reply(current, 201)
    }
    if (pathname === "/api/v1/learning/path/tests/assessment-1" && method === "GET") { reads++; return reply(current) }
    if (pathname.startsWith("/api/v1/learning/path/tests/assessment-1/") && method === "POST") {
      writes.push(pathname)
      bodies.push(route.request().postDataJSON())
      if (pathname.endsWith("/answers") && afterAnswer !== undefined) current = afterAnswer
      return reply(current)
    }
    return reply(null, 404)
  })
  return { writes, bodies, get reads() { return reads }, setCurrent(value: unknown) { current = value } }
}

const futureCases = [
  { name: "assessment type", payload: { ...grammar, assessment: { ...progress, type: "skill_assessment", result: { evidenceSufficiency: "insufficient" } } } },
  { name: "test kind", payload: { ...grammar, kind: "future_test_kind" } },
  { name: "test lifecycle", payload: { ...grammar, status: "future_test_state" } },
  { name: "assessment lifecycle", payload: { ...grammar, assessment: { ...progress, status: "future_assessment_state" } } },
  { name: "section lifecycle", payload: { ...grammar, assessment: { ...progress, sections: [{ ...section, status: "future_section_state" }] } } },
  { name: "nested section result", payload: { ...grammar, assessment: { ...progress, sections: [{ ...section, result: { status: "future_result_state" } }] } } },
  { name: "question format", payload: { ...grammar, questions: [{ ...question, type: "future_question_format" }] } },
  { name: "new skill in Quick", payload: { ...grammar, assessment: { ...progress, sections: [{ ...section, skill: "vocabulary" }] } } },
  { name: "terminal section result", payload: { ...terminal, assessment: { ...terminal.assessment, result: { ...result, sections: [{ ...result.sections[0], status: "future_result_state" }] } } } },
]

for (const viewport of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "telegram", width: 390, height: 844 },
]) {
  for (const example of futureCases) test(`${viewport.name}: unsupported ${example.name} cannot be acted on`, async ({ page, context, baseURL }) => {
    await page.setViewportSize(viewport)
    await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }])
    const calls = await mockAssessment(page, example.payload)
    await page.goto("/learning/assessment")
    const title = page.getByRole("heading", { name: "This assessment can’t be opened here" })
    await expect(title).toBeVisible()
    await expect(title).toBeFocused()
    await expect(page.getByText("This version of the app can’t use this assessment yet.", { exact: false })).toBeVisible()
    await expect(page.getByRole("form")).toHaveCount(0)
    await expect(page.getByRole("button", { name: /Resume assessment|Finish with saved answers|Restart assessment|I don’t know|Start assessment/ })).toHaveCount(0)
    await expect(page.getByRole("heading", { name: "Assessment results" })).toHaveCount(0)
    for (const control of [page.getByRole("button", { name: "Try again" }), page.getByRole("link", { name: "Back to overview" })]) {
      await expect(control).toBeVisible()
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await page.keyboard.press("Tab")
    await expect(page.getByRole("button", { name: "Try again" })).toBeFocused()
    await page.keyboard.press("Tab")
    await expect(page.getByRole("link", { name: "Back to overview" })).toBeFocused()
    if (example.name === "question format" && process.env.E2E_SCREENSHOT_DIR) {
      await page.screenshot({ path: `${process.env.E2E_SCREENSHOT_DIR}/p0-11-unsupported-initial-${viewport.name}.png`, animations: "disabled" })
    }
    const before = calls.reads
    await page.getByRole("button", { name: "Try again" }).click()
    await expect.poll(() => calls.reads).toBeGreaterThan(before)
    await expect(title).toBeVisible()
    await expect(page.getByRole("status").getByText("Still unable to open this assessment. You can try again later.")).toBeVisible()
    expect(calls.writes).toEqual([])
    if (example.name === "question format" && process.env.E2E_SCREENSHOT_DIR) {
      await page.screenshot({ path: `${process.env.E2E_SCREENSHOT_DIR}/p0-11-unsupported-${viewport.name}.png`, animations: "disabled" })
    }
    await page.getByRole("link", { name: "Back to overview" }).click()
    await expect(page).toHaveURL(/\/learning\/overview#overview-title$/)
    await expect(page.getByRole("heading", { name: "Your learning overview" })).toBeFocused()
    expect(await page.evaluate(() => localStorage.getItem("learning_app.assessment.test-user.teacher-en"))).toBe(JSON.stringify("assessment-1"))
    expect(calls.writes).toEqual([])
  })

  test(`${viewport.name}: historical Quick resumes and submits with no question type metadata`, async ({ page, context, baseURL }) => {
    await page.setViewportSize(viewport)
    await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }])
    const historic = { ...grammar, questions: [without(question, "type")], assessment: without(progress, "sections") }
    const calls = await mockAssessment(page, historic)
    await page.goto("/learning/assessment")
    await page.getByRole("button", { name: "Resume assessment" }).click()
    const form = page.getByRole("form")
    await expect(form.getByRole("heading", { name: question.prompt })).toBeVisible()
    await form.getByRole("radio", { name: "is" }).check()
    await form.getByRole("button", { name: "Continue" }).click()
    await expect.poll(() => calls.writes.filter((path) => path.endsWith("/answers")).length).toBe(1)
    await expect(page.getByRole("heading", { name: "This assessment can’t be opened here" })).toHaveCount(0)
  })

  test(`${viewport.name}: a partial grammar result remains a result`, async ({ page, context, baseURL }) => {
    await page.setViewportSize(viewport)
    await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }])
    const calls = await mockAssessment(page, terminal)
    await page.goto("/learning/assessment")
    await expect(page.getByRole("heading", { name: "Assessment results" })).toBeVisible()
    await expect(page.getByText("English · Partial results")).toBeVisible()
    await expect(page.getByText("Insufficient evidence").first()).toBeVisible()
    await expect(page.getByRole("heading", { name: "This assessment can’t be opened here" })).toHaveCount(0)
    expect(calls.writes).toEqual([])
  })

  test(`${viewport.name}: a paused grammar assessment remains resumable`, async ({ page, context, baseURL }) => {
    await page.setViewportSize(viewport)
    await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }])
    const paused = { ...grammar, assessment: { ...progress, status: "paused", sections: [{ ...section, status: "paused" }] } }
    const calls = await mockAssessment(page, paused)
    await page.goto("/learning/assessment")
    await expect(page.getByText("Assessment paused")).toBeVisible()
    await expect(page.getByRole("heading", { name: "Assessment results" })).toHaveCount(0)
    await page.getByRole("button", { name: "Resume assessment" }).click()
    await expect.poll(() => calls.writes.length).toBe(1)
    await expect(page.getByRole("heading", { name: "This assessment can’t be opened here" })).toHaveCount(0)
  })
}

for (const localized of [
  { locale: "ru", title: "Не удаётся открыть эту оценку", retry: "Повторить", back: "К обзору" },
  { locale: "es", title: "No se puede abrir esta evaluación aquí", retry: "Volver a intentar", back: "Volver al resumen" },
]) test(`telegram: ${localized.locale} unsupported state is localized and wraps`, async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await context.addCookies([{ name: "NEXT_LOCALE", value: localized.locale, url: baseURL! }])
  const calls = await mockAssessment(page, futureCases[0].payload)
  await page.goto("/learning/assessment")
  await expect(page.getByRole("heading", { name: localized.title })).toBeVisible()
  await expect(page.getByRole("button", { name: localized.retry })).toBeVisible()
  await expect(page.getByRole("link", { name: localized.back })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  expect(calls.writes).toEqual([])
})

test("grammar blank input stays disabled while an explicit skip sends an empty answer", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }])
  const openQuestion = { ...grammar, questions: [{ ...question, type: "open_gap_fill", options: [] }] }
  const calls = await mockAssessment(page, openQuestion)
  await page.goto("/learning/assessment")
  await page.getByRole("button", { name: "Resume assessment" }).click()
  const form = page.getByRole("form")
  await expect(form.getByRole("button", { name: "Continue" })).toBeDisabled()
  await form.getByLabel("Your answer").fill("   ")
  await expect(form.getByRole("button", { name: "Continue" })).toBeDisabled()
  await form.getByRole("button", { name: "I don’t know" }).click()
  await expect.poll(() => calls.writes.filter((path) => path.endsWith("/answers")).length).toBe(1)
  expect(calls.bodies.at(-1)).toMatchObject({ answers: [{ key: "q-1", answer: "", skip: true }] })
})

test("malformed assessment responses do not enter the unsupported or answer state", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }])
  const malformed = { ...grammar, assessment: without(progress, "status") }
  const calls = await mockAssessment(page, malformed)
  await page.goto("/learning/assessment")
  await expect(page.getByRole("alert")).toBeVisible()
  await expect(page.getByRole("heading", { name: "This assessment can’t be opened here" })).toHaveCount(0)
  await expect(page.getByRole("form")).toHaveCount(0)
  await expect(page.getByRole("heading", { name: "Assessment results" })).toHaveCount(0)
  expect(calls.writes).toEqual([])
})

test("an unsupported response after submitting an answer blocks every further action", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }])
  const unknownNext = { ...grammar, assessment: { ...progress, status: "new_server_state", answered: 1 } }
  const calls = await mockAssessment(page, grammar, unknownNext)
  await page.goto("/learning/assessment")
  await page.getByRole("button", { name: "Resume assessment" }).click()
  const form = page.getByRole("form")
  await form.getByRole("radio", { name: "is" }).check()
  await form.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByRole("heading", { name: "This assessment can’t be opened here" })).toBeVisible()
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(page.getByRole("heading", { name: "This assessment can’t be opened here" })).toBeVisible()
  expect(calls.writes.filter((path) => path.endsWith("/answers"))).toHaveLength(1)
  expect(calls.writes).toHaveLength(2) // the initial resume and the submitted answer only
})

test("a read-only retry displays the attempt normally once it becomes supported", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }])
  const calls = await mockAssessment(page, futureCases[0].payload)
  await page.goto("/learning/assessment")
  await expect(page.getByRole("heading", { name: "This assessment can’t be opened here" })).toBeVisible()
  calls.setCurrent(grammar)
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(page.getByRole("button", { name: "Resume assessment" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "This assessment can’t be opened here" })).toHaveCount(0)
  expect(calls.writes).toEqual([])
})

test("an unsupported start response is retained but never offered for answers", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }])
  const calls = await mockAssessment(page, futureCases[0].payload, undefined, false, false)
  await page.goto("/learning/assessment")
  await expect(page.getByRole("radio", { name: /Full assessment/ })).toBeDisabled()
  await expect(page.getByRole("radio", { name: /Individual skill assessment/ })).toBeDisabled()
  await page.getByRole("button", { name: "Continue" }).click()
  await page.getByRole("button", { name: "Start assessment" }).click()
  await expect(page.getByRole("heading", { name: "This assessment can’t be opened here" })).toBeVisible()
  await expect(page.getByRole("form")).toHaveCount(0)
  expect(calls.writes).toEqual(["/api/v1/learning/path/tests"])
  expect(await page.evaluate(() => localStorage.getItem("learning_app.assessment.test-user.teacher-en"))).toBe(JSON.stringify("assessment-1"))
})

test("an unknown test status in setup cannot become a completed assessment", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }])
  const future = { ...grammar, status: "future_terminal_status", questions: [], assessment: { ...progress, status: "future_status" } }
  const calls = await mockAssessment(page, future, undefined, true)
  await page.goto("/learning/overview")
  await expect(page.getByRole("heading", { name: "This assessment can’t be opened here" })).toBeVisible()
  await expect(page.getByText(/Self-reported|Assessment result|Create my learning path/)).toHaveCount(0)
  expect(calls.writes).toEqual([])
})

test("the legacy runner cannot turn an unfamiliar terminal state into a result or plan", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "NEXT_LOCALE", value: "en", url: baseURL! }])
  const future = { ...terminal, status: "future_terminal_status" }
  const calls = await mockAssessment(page, future, undefined, true)
  await page.goto("/learning/overview?resume=en")
  await expect(page.getByRole("heading", { name: "This assessment can’t be opened here" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Back", exact: true })).toBeVisible()
  await expect(page.getByRole("form")).toHaveCount(0)
  await expect(page.getByRole("heading", { name: "Assessment results" })).toHaveCount(0)
  await page.getByRole("button", { name: "Try again" }).click()
  expect(calls.writes).toEqual([])
  await page.getByRole("button", { name: "Back", exact: true }).click()
  await expect(page).toHaveURL(/\/learning\/overview$/)
  expect(calls.writes).toEqual([])
})
