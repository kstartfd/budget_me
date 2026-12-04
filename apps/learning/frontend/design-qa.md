# Learning sidebar design QA

Source of truth: the [canonical local design handoff](../../../docs/learning/frontend/README.md) and its [editable component](../../../docs/learning/frontend/MagicPath/LearningOverviewAssessmentCenter.tsx). The hosted MagicPath preview and the screenshot used in the earlier comparison are historical references, not acceptance authorities.

## Checked

- The live preview and local source use the same eight destinations in the same order, with the language selector above them. The application links these entries to real routes and keeps the selected language for language-specific pages.
- The sidebar is 232px wide, with 16px horizontal padding, 12px navigation labels, 15px icons, 36px navigation rows, 2px row separation and a bordered gray selected row. Logo, selector, navigation and footer use the vertical order in the MagicPath component.
- The desktop sidebar appears from the `md` breakpoint, matching the prototype. Below that width, the application uses a mobile menu and bottom navigation for the Telegram Mini App.
- The footer links to working account settings and displays the current learner's name instead of MagicPath's sample learner. Locale, theme and sign-out controls remain in Settings.

## Evidence and remaining visual difference

The local 1440 × 900 test capture is `/tmp/learning-sidebar-magicpath-alignment.png`. The sidebar structure, spacing, typography and selected state were compared with the local prototype. The app uses its installed Tabler icon set, while the prototype uses Lucide; some icon paths therefore differ. Main content also differs because the prototype contains sample content and the application reads actual learner data. The local prototype and its checked-in screenshots replace the stale hosted preview for future visual review.

## Verification

- `pnpm typecheck`: passed.
- Targeted ESLint for the shell and language selector: passed.
- Chromium navigation tests: passed, including desktop, Telegram width, language switching, starting a new plan and the 900px sidebar breakpoint.
- `git diff --check`: passed.

This QA covers the sidebar and navigation shell. It does not assert pixel identity for the full Overview content.

## P3-16 Assessment visual QA — 2026-11-27

Compared the running `learning-product-design` assessment question/result with the
real application at 1440 × 900 and 390 × 844 CSS pixels, device scale 1. Combined
captures are `/tmp/p316-compare-verified-{desktop,telegram}-{question,result}.png`;
the left side is sample prototype content, the right side is the isolated test user.
The questions and result states are comparable, but the text and data intentionally
differ: the prototype hard-codes two questions and A2, while the real adaptive test
returns its actual question and a partial, uncertain result.

- **Typography and colors:** both use compact sans-serif headings, muted copy, white
  bordered cards, a light neutral canvas and dark primary actions. The application
  uses the existing Geist stack and Tabler icons; the prototype uses Lucide.
- **Layout:** the first comparison found the application's desktop sidebar hidden
  during a question, unlike the prototype. Restored desktop navigation, mobile menu
  and the centered 720px question card, then recaptured both sizes. The app retains
  its existing mobile bottom navigation and omits the prototype-only state selector.
- **Content and actions:** the real result displays the stored grammar evidence,
  marks other skills unassessed and labels suspected gaps. It does not show the
  prototype's `Complete another section` action, which leads nowhere useful in Quick.
  A single-line input is used for the current bounded grammar answers instead of the
  prototype's sample textarea. There are no assessment content image assets.
- **Responsive and accessibility:** browser tests checked focus on the question,
  keyboard Tab to the labelled answer control, no horizontal overflow and working
  pause/resume at both widths. Captures include the full view; question controls and
  the result's skill rows were also inspected at readable scale.

No remaining blocking visual issue in this assessment slice. At that time, the
12-state prototype and nine-state canonical handoff still needed a Path design
sync; that design-only reconciliation is recorded below.

final result: passed

## P3-17 assessment design preview — 2026-12-03

The canonical preview now includes the newer Quick grammar interaction, the
ready/building/failed Path states and a separate vocabulary-only sample. The
design agent and the browser check inspected them at **1440 × 900** and
**390 × 844** CSS pixels. Representative screenshots and the backend/product
boundaries are linked from the [assessment handoff](../../../docs/learning/frontend/NAVIGATION_HANDOFF.md#assessment-design-handoff-for-p3-17).

- Choice, typed answer, skip, pause/resume, partial progress, completed and ended
  insufficient-evidence states were exercised. New headings received focus;
  Tab/Space operated a radio answer. No horizontal overflow was found.
- The failed Path build retained its sample context and Retry returned to the
  building state. Long Russian text was substituted into the heading and actions
  to check wrapping at both widths; this is not a review of translated strings.
- The current-app snapshot with an active plan and no attempt leads to **Open
  learning path**, consistent with the application branch in
  [assessment screen](src/features/assessment/screen.tsx). The application was
  not changed in this design-only pass. Its earlier Quick comparison at both
  viewports remains documented in the P3-16 section above; no new side-by-side
  capture of the running application was made. Vocabulary is not implemented
  as a learner-facing journey and cannot yet be compared end to end.
- The vocabulary result is a sample interaction, not a grade or CEFR estimate.
  Real content review, persistence, lifecycle, evidence and result contracts
  remain open. No Telegram client or screen-reader session was tested.

Verification: locked preview dependencies installed with `npm ci`; Vite build,
`verify:states` (13 states × 8 sections), `verify:assessment` (both viewports),
and `capture` passed with local Brave/Chromium. These checks cover the design
preview only and do not verify or release P3-17.

## First session and selected activity — 2026-12-03

Compared the updated canonical preview with the supplied review captures of the
previous prototype at **1440 × 900** and **390 × 844**. The design agent reviewed
the complete route; its findings about focus, repeated error copy, visible goals
and priorities, the next activity and the Rule Book dialog were fixed and
rechecked. The [first-session handoff](../../../docs/learning/frontend/NAVIGATION_HANDOFF.md#first-session-setup-through-an-exercise)
and [screenshot index](../../../docs/learning/frontend/screenshots/README.md) link
the resulting screens.

- English/Russian, 1 hour, a 15-minute session, A1, goals and priorities remained
  visible from setup through failed build, Retry and the created plan. Manual B2
  and Quick entered their selected next steps without another starting-method choice.
- The first program exercise opened directly. Its completed result replaced the
  check button, offered a specific next exercise and updated sample evidence and
  tracked-item counters. The path marked the completed exercise and selected the
  next one. Reload and language switching retained and isolated the sample data.
  One exercise produced no skill estimate; the active-path concept separately
  shows a labelled example of a supported grammar screening range.
- Path activity details, a due review and two selected rules opened their own
  sample exercises with the correct program/review/free mode. A completed free
  practice did not change tracked counters. For items without sample exercise
  content, the preview identifies the selected item and says content is unavailable.
- Quick remained usable without an AI key until a simulated missing question needed
  generation. The contextual prompt retained the submitted answer, Settings
  offered a return, and the sample continued at the next question. The mobile
  menu and Rule Book detail received focus, closed on Escape and returned focus;
  the created plan, exercise result and Progress heading also received focus.

Vite build, `verify:first-session`, `verify:states`, `verify:assessment` and the
92-image capture passed in local Brave/Chromium. No horizontal overflow or browser
errors were observed in the exercised flows. The preview uses local sample data;
it does not create backend attempts, jobs or evidence. The authenticated running
application was not visually compared in this pass because it requires sign-in;
the existing Progress counters, Quick generation boundary and internal vocabulary
store were compared against their source and DEV's completed report. Actual
Telegram, screen-reader use, localized production copy and public vocabulary
contracts remain outside this check.

## Unsupported assessment design preview — 2026-12-03

The design-only compatibility state and its Retry outcome were inspected at
**1440 × 900** and **390 × 844** in the local preview. The design agent supplied
the isolated fallback. The [handoff](../../../docs/learning/frontend/NAVIGATION_HANDOFF.md#unsupported-assessment-fallback-p0-11--r-07)
and [screenshot index](../../../docs/learning/frontend/screenshots/README.md)
record the selector and four captures. No application or backend behavior was
changed or compared in this pass; DEV is implementing that separately.

- The heading received focus, Tab reached the visibly focused Retry action, and
  Back focused Overview. Both controls measured at least 44 × 44 CSS pixels; no
  horizontal overflow or browser errors were observed at either width.
- A repeated simulated Retry, including leaving during a check, made no network
  request and did not alter a seeded sample attempt, pause reference or selected
  language. Spanish selection was also retained when reopening the fallback.
  The state offers no answer fields, submission, skip, finish or restart action.
- The preview build, 14-state × 8-section matrix, existing assessment and
  first-session browser checks, and new fallback check passed. The previous
  screenshots were preserved; only captures 93–96 were generated for this pass.
  This is not a screen-reader or Telegram-client test and does not enable public
  vocabulary assessment.

Reproduction from `docs/learning/frontend/preview`, using the bundled Node and
local Brave executable available for this run:

```bash
NODE=/Users/bist/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node
export CHROME_PATH='/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'
$NODE node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5187 --strictPort
# In another terminal, with the same NODE and CHROME_PATH:
$NODE node_modules/vite/bin/vite.js build
$NODE scripts/verify-states.mjs
$NODE scripts/verify-assessment.mjs
$NODE scripts/verify-first-session.mjs
$NODE scripts/verify-unsupported-assessment.mjs --capture
$NODE scripts/verify-unsupported-assessment.mjs
```

## Assessment compatibility fallback — 2026-12-03

Compared DESIGNER's fallback prototype ([desktop](../../../docs/learning/frontend/screenshots/93-assessment-unsupported-desktop.png),
[390 px](../../../docs/learning/frontend/screenshots/94-assessment-unsupported-telegram.png),
and the retry states) against the working-tree application with synthetic
intercepted responses at **1440 × 900** and **390 × 844** CSS pixels. Application
captures: initial [desktop](../../../docs/learning/frontend/screenshots/97-app-assessment-unsupported-desktop.png)
and [390 px](../../../docs/learning/frontend/screenshots/98-app-assessment-unsupported-telegram.png);
after retry [desktop](../../../docs/learning/frontend/screenshots/99-app-assessment-unsupported-retry-desktop.png)
and [390 px](../../../docs/learning/frontend/screenshots/100-app-assessment-unsupported-retry-telegram.png).

- The neutral bordered card, explanatory copy, read-only Retry and Back follow the
  handoff. The application retains its existing navigation and mobile bottom bar,
  uses its own localized copy, and omits the prototype's preview selector and
  sample-content header. The top-right Next.js badge is from the local dev server.
- The heading receives focus, Tab reaches the two 44 px controls, Retry announces
  its outcome without a write, and Back to overview focuses the Overview heading. No horizontal
  overflow was found. Russian and Spanish fallback copy and actions were also
  exercised at 390 px. The screen does not assert whether a recent answer was saved.
- The assessment compatibility suite passed **36 tests**, including Quick resume,
  paused versus partial results, blank answers/skips, invalid payloads and future
  values; the existing Overview/navigation suite passed **8 tests**. Full frontend
  `pnpm lint` and `pnpm typecheck` passed. The browser used mocked network data;
  no real learner data or actual Telegram client was used, and no screen-reader
  session was performed. Vocabulary remains unavailable.

The browser command was run from `apps/learning/frontend` against a local test
server with Node 22.15.0 and Brave/Chromium. The local app-bundled Node could not
load a macOS native dependency because of code signing, so the server used
`next dev --webpack` with the standalone Node executable:

```bash
PATH=/private/tmp/node-v22.15.0-darwin-arm64/bin:$PATH PORT=3311 BACKEND_URL=http://127.0.0.1:9 NEXT_TELEMETRY_DISABLED=1 /private/tmp/node-v22.15.0-darwin-arm64/bin/node node_modules/next/dist/bin/next dev --webpack
# In another terminal:
export E2E_FRONTEND_PORT=3311 E2E_BACKEND_URL=http://127.0.0.1:9
export E2E_CHROMIUM_PATH='/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'
E2E_SCREENSHOT_DIR=/private/tmp /private/tmp/node-v22.15.0-darwin-arm64/bin/node node_modules/@playwright/test/cli.js test e2e/learning.assessment-compat.anon.spec.ts --project=chromium-anon
/private/tmp/node-v22.15.0-darwin-arm64/bin/node node_modules/@playwright/test/cli.js test e2e/learning.overview.anon.spec.ts --project=chromium-anon
```

## Four study languages — 2026-12-04

DESIGNER updated the [language handoff](../../../docs/learning/frontend/NAVIGATION_HANDOFF.md#four-study-languages-and-existing-profiles)
and preview for English, Spanish, Irish and Polish. The running application was
compared with the prototype using intercepted synthetic API data at **1440 × 900**
and **390 × 844** CSS pixels. Captures show the prototype's
[language choice](../../../docs/learning/frontend/screenshots/101-language-choice-desktop.png)
and [mobile choice](../../../docs/learning/frontend/screenshots/102-language-choice-telegram.png),
and the application's [language choice](../../../docs/learning/frontend/screenshots/105-app-study-language-desktop.png),
[mobile choice](../../../docs/learning/frontend/screenshots/106-app-study-language-telegram.png),
[Irish starting point](../../../docs/learning/frontend/screenshots/107-app-ai-placement-desktop.png)
and [mobile starting point](../../../docs/learning/frontend/screenshots/108-app-ai-placement-telegram.png).

- Both show four choices in one desktop row and two mobile columns, with a
  check on the selected language. The application retains its existing five-step
  wizard, compact controls and fixed mobile navigation; the design preview uses
  its own six-step layout. Native/explanation language remains a separate choice.
- For Irish and Polish the starting point identifies the AI-generated placement
  separately from grammar Quick and explains that a provider is required. With
  no provider the application saves the profile and does not create an assessment.
  Existing French/German profiles remain accessible. No learner result or reviewed
  Irish/Polish content is fabricated.
- The mobile full-page capture shows the fixed navigation overlaying the long
  page while it is scrolled. A focused browser check scrolled the summary into
  view without obstruction and successfully clicked **Save profile** at both
  widths. No horizontal overflow was found. Russian and Spanish labels and copy,
  keyboard selection and the empty-options state were also exercised.

Verification: frontend `pnpm lint`, `pnpm typecheck`, `next build --webpack`;
Playwright `e2e/learning.onboarding.anon.spec.ts`, `e2e/learning.overview.anon.spec.ts`
and `e2e/learning.assessment-compat.anon.spec.ts` (**60 passed**) with the same
Node 22/local Brave setup as above on port 3320. The final scroll/save assertions
also passed in the two focused desktop/Telegram cases. DESIGNER's preview checks
are recorded in the handoff. No actual Telegram client, screen reader or live
AI provider was used; content quality and speech availability were not tested.
