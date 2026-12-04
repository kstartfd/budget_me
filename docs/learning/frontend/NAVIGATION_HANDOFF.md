# Learning screen and interaction map

The [local design handoff](README.md) is authoritative for visual intent. This map links its controls to the existing application. For actual implementation status, read [Implementation Status](../IMPLEMENTATION_STATUS.md) and the cited code; the prototype itself uses sample data.

## Eight connected sections

| Section | Application destination | What it connects |
| --- | --- | --- |
| **Overview** | `/learning/overview` | Selected language's setup or plan state. **Continue learning** opens its current program topic; due review opens the tracked exercise; starting choices lead to assessment, claimed level, or A1. See [Overview UI](../../../apps/learning/frontend/src/features/home/components/overview-screen.tsx). |
| **Learning Path** | `/learning/path?language=…` | Active program → topics → exercises, plus plan history. **Start a new plan** archives the active program and returns to starting-method selection while keeping previous learning results. See [Path page](../../../apps/learning/frontend/src/app/learning/path/page.tsx). |
| **Knowledge Base** | `/learning/knowledge?language=…` | Published Rule Book → rule detail → free practice. The **personal notebook** is a separate collection at `/learning`; Rule Book reading does not establish mastery. See [Knowledge page](../../../apps/learning/frontend/src/app/learning/knowledge/page.tsx). |
| **Practice** | `/learning/practice?language=…` | Entry to due reviews, program activities, and free Rule Book/notebook practice. The preview carries the selected item and its program/review/free mode into the exercise; only tracked answers feed sample progress. See [Practice page](../../../apps/learning/frontend/src/app/learning/practice/page.tsx). |
| **Assessments** | `/learning/assessment` | English/Spanish Quick **grammar** screening → preliminary result → program start; an unfinished Quick attempt can resume. Manual claimed level and A1 starts are alternatives. Full and Skill modes are unavailable. See [assessment screen](../../../apps/learning/frontend/src/features/assessment/screen.tsx). |
| **Progress** | `/learning/progress?language=…` | Stored topic, evidence, item and review totals for the selected language, with honest unknown/insufficient states. No fabricated all-skill CEFR estimates. See [Progress page](../../../apps/learning/frontend/src/app/learning/progress/page.tsx). |
| **AI Tutor** | `/learning/chat` | Existing topic chat for the selected language; a missing AI key leads to Settings. **Return to current activity** opens the program when one exists. Chat messages do not currently update mastery. |
| **Settings** | `/learning/settings` | Existing account and AI-provider controls; language management is at `/learning/languages`. |

[App shell](../../../apps/learning/frontend/src/components/app-shell.tsx) owns the sidebar and mobile menu. The language selector stores the active teacher/language and keys Path, Knowledge Base, Practice and Progress requests to it. Switching a language on those pages updates the route and data; no stale cross-language program or progress should remain. The interface locale is a separate Settings choice.

The prototype language selector changes the visible language context across all eight sections. Practice prompts and AI Tutor sample copy use the selected language; Progress and Knowledge Base do not carry an English learner estimate into another language. The catalogue itself remains sample reference content. The application must use language-keyed server data rather than copy any prototype values.

## Preview state matrix

The canonical `docs/learning/frontend/preview` source has fourteen `Preview state`
choices in every section. It incorporates the newer Quick flow and the three
Path creation states from the separate `learning-product-design` prototype, plus
a distinct vocabulary-only design sample and an unsupported-assessment fallback. The [newer Quick handoff](../../../learning-product-design/quick-assessment-handoff.md)
is useful for interaction and decision details; the canonical source is the
editable design authority.

Overview, Learning Path, Practice, Assessments, Progress, AI Tutor and Settings use the header selector; Knowledge Base places the same selector in its catalogue toolbar. The selection carries across navigation. **No language** is a separate global onboarding gate selected through the language switcher. The local [state check](preview/scripts/verify-states.mjs) opens all fourteen canonical states in all eight sections; representative [screenshots](screenshots/README.md) show the layout at desktop and Telegram width.

| State | Connected screen behavior in the local design |
| --- | --- |
| Active learning path | Overview and Path show a sample current program; Practice offers program, free and review entry points; Progress and Tutor use clearly labelled sample content. |
| New learner / no program | Overview offers Quick grammar, claimed level and A1; Path and Practice show no-program actions; Progress has unknown values; Rule Book stays browsable. |
| Plan completed | Overview and Path keep the completed program visible and offer extra practice or a new plan; history is retained in the design flow. |
| Current app snapshot | Shows an early sample program with limited metrics; no all-skill proficiency claim. |
| Unfinished assessment | Overview, Path and Practice route back to Assessments; its paused Quick grammar screen offers resume; no completed assessment result appears in Progress. |
| Review due | Overview, Path and Practice expose the due review entry; the queue and dates are sample. |
| Insufficient progress data | Program navigation remains available; Knowledge Base and Progress show unknown learner status and estimates. |
| Missing AI key | Quick can use available sample questions; if the next question needs generation, a contextual prompt opens Settings and returns to the interrupted assessment. AI-dependent tutor actions require a provider; existing plan/history and static Rule Book remain visible. |
| Service unavailable | Live assessment, practice, progress and tutor actions show unavailable states; Path shows only a labelled last-known sample. |
| Ready to create path | The sample starting point is ready; Path offers creation or a change of starting point, without showing modules. |
| Creating learning path | Path shows a sample build in progress; the explicit preview action simulates success. |
| Path creation failed | Path keeps the sample starting point and offers Retry or a change of starting point. |
| Vocabulary assessment · design only | Assessments shows an isolated English vocabulary sample with Russian prompts; other skills stay unassessed. |
| Unsupported assessment · design only | Assessments shows a compatibility message with read-only Retry and Back; Overview provides a neutral return to the message. |

Settings reflects the selected missing-key or unavailable condition. The no-language gate appears over every section until a language is selected. All numbers, levels, questions, answers, review dates, and chat messages in these states are illustrative; selecting a preview state does not simulate a backend response.

## Starting, returning, and restarting

- **No language:** onboarding collects explanation language, goals, priorities and routine, then routes the selected Quick grammar, claimed-level or A1 action directly to its next step. Goals/routine in the current UI are stored in browser localStorage; this is not yet a server-owned learner profile.
- **Language without a program:** Overview repeats the three starting methods. Quick can pause and resume; completing it produces preliminary evidence, not mastery or certification.
- **Assessment question:** the application retains desktop navigation and the Telegram menu while an answer is open. Submitted answers persist; navigating away or pausing resumes at the next unanswered question. The result does not offer **Complete another section**, because grammar is the only available Quick section.
- **Active program:** Overview's continue action and Path return to the current topic. Due reviews open an existing tracked exercise; free practice is visibly separate.
- **Completed program:** Overview offers review/extra practice. Path retains completed topics and offers **Start a new plan**. The action archives the active program; prior programs and results remain in history. Deleting history/progress is a separate product action, not part of restart.

## Four study languages and existing profiles

The onboarding prototype offers **English, Spanish, Irish and Polish** for a new
study profile, with four cards on desktop and two columns at 390 px. The selected
card has a check mark and `aria-pressed`. The language of explanations is a
separate choice: its broader list remains available and does not include the
chosen study language as the native translation language. Existing profiles for
other languages remain accessible; the preview keeps German as an example of an
existing profile rather than offering it as a new study language.

English and Spanish have the existing Quick grammar screening. Irish and Polish
do not have a curated Quick bank or reviewed library in this design: the start
card describes a separate **AI-generated placement test**, requiring a connected
AI provider, and does not call it Quick. Manual/self-reported and A1 starting
choices remain available. No generated question, assessment result, progress,
curriculum or language proficiency is fabricated for Irish or Polish: after the
starting screen the design preview shows an explicit placeholder. The application
must use its actual provider and server responses, not the placeholder or sample
content. In the application, if the provider is absent during setup the profile
can be saved and the learner can configure a provider before starting the test;
the prototype does not simulate that connection gate for the new choices. See the
status ledger for implemented capabilities.

The [language check](preview/scripts/verify-language-focus.mjs) exercises all
four choices, both start modes, retained German and explanation options, focus,
reload and no horizontal overflow. Captures: selection [desktop](screenshots/101-language-choice-desktop.png)
and [390 px](screenshots/102-language-choice-telegram.png); Irish start
[desktop](screenshots/103-irish-start-desktop.png) and
[390 px](screenshots/104-irish-start-telegram.png); Polish start
[desktop](screenshots/109-polish-start-desktop.png) and
[390 px](screenshots/110-polish-start-telegram.png). These are prototype screenshots,
not evidence of an authenticated learner journey or an actual Telegram client.

## State coverage and implementation boundary

| State | Current application | Prototype-only or incomplete design |
| --- | --- | --- |
| No language, language without program, active/completed program | Existing Overview/Path flows use application data. | Screenshots display sample names, program content and status. |
| Unfinished Quick assessment | English/Spanish grammar attempt can persist, pause and resume. | Prototype questions and answers are simulated in-browser. |
| Due review | Existing dashboard returns due activities; tracked attempts submit an `activityId`. | The example review queue and dates are sample content. |
| Insufficient progress data | Progress uses empty/unknown states and stored totals. | Seven-skill confidence bars and CEFR labels are design illustrations, not computed learner estimates. |
| Missing AI key / unavailable service | Existing pages can lead to Settings or show an error/retry state. Quick grammar uses its bank first and calls a writer only for missing questions. | The preview simulates a missing generated question after a saved answer and return from Settings; exact error mapping and recovery must follow real backend responses. |
| Full/Skill Assessment; vocabulary/reading/listening/writing/speaking/pronunciation assessment | Not implemented end to end. | Display unavailable; do not unlock based on the prototype. |
| Daily plan, personalized insight, AI Tutor evidence | No complete persisted contracts. | Example metrics, insights, recommendations and chat content are sample only. |

The current app supports English, Russian and Spanish interface text. The prototype is English-language design copy; production copy belongs in the locale message files. See [Visual Specification](VISUAL_SPEC.md) for layout, responsive and accessibility rules.

## Unsupported assessment fallback (P0-11 / R-07)

Select **Unsupported assessment · design only** in `Preview state`, then open
**Assessments**. The state models an unknown assessment type, lifecycle status or
question format. It shows a compatibility message without a question, result,
completion claim, answer input, or action to submit, skip, restart or finish.
The selected language stays visible. **Retry** simulates a read-only refresh and
returns the same message; **Back to Overview** leaves the attempt untouched and
opens a neutral Overview with a way back to the message. A recently submitted
answer can have an unknown status; the screen does not claim that a draft or an
uncertain submission was saved. No vocabulary assessment is enabled by this
design state.

In an application implementation, Retry should re-read the same attempt and
language; render a supported response normally if it becomes available, and do
not resubmit an answer or start another attempt. Do not expose raw unknown values.
Missing optional fields accepted by the existing Quick contract are not unknown
values; malformed required data should follow its own error path. Known Quick
question formats remain supported. Localize real application copy independently.
The fallback heading receives focus, Retry reports its outcome through a live
region, and Back moves focus to Overview. Controls are at least 44 CSS pixels and
wrap at mobile width.

The local [verification and capture script](preview/scripts/verify-unsupported-assessment.mjs)
checks both actions, retained sample attempt and language, keyboard focus, action
sizes and overflow at 1440 × 900 and 390 × 844. Initial state:
[desktop](screenshots/93-assessment-unsupported-desktop.png) and
[390 px](screenshots/94-assessment-unsupported-telegram.png); after Retry:
[desktop](screenshots/95-assessment-unsupported-retry-desktop.png) and
[390 px](screenshots/96-assessment-unsupported-retry-telegram.png). This is a
prototype-only design; it does not verify application behavior or a screen reader.

The application in this revision has this guarded fallback. Its [initial desktop](screenshots/97-app-assessment-unsupported-desktop.png),
[initial 390 px](screenshots/98-app-assessment-unsupported-telegram.png),
[retry desktop](screenshots/99-app-assessment-unsupported-retry-desktop.png) and
[retry 390 px](screenshots/100-app-assessment-unsupported-retry-telegram.png)
captures use synthetic intercepted API responses. The application retains its
existing mobile bottom navigation and omits the prototype-only preview controls;
its retry outcome is announced in a status region. This is a compatibility state,
not an implementation or release of the vocabulary workflow. See the [application
comparison and verification](../../../apps/learning/frontend/design-qa.md#assessment-compatibility-fallback--2026-12-03).

## First session: setup through an exercise

The canonical preview keeps the chosen language, explanation language, goals,
priority skills, weekly target, session duration and starting method together.
Choosing A1 in onboarding opens the path confirmation directly; it does not ask
for the starting method again. Ready/building/failed and created-plan views show
the same sample preferences. The **Preview failed build** and **Preview created
plan** controls simulate job outcomes; Retry retains the selected settings.

**Continue learning** and an activity's **Open activity** carry the selected
program item into Practice. A due-review entry carries review mode; practising
a rule from the catalogue or its detail carries the selected rule in free mode.
The selected exercise opens immediately. Where the preview has no sample question
for a selected item it says so, rather than displaying a different exercise.

After a checked answer the preview replaces the check action with a result,
explains whether the sample was added to tracked progress and offers the next
available action. A completed starter activity is marked in the path and the
next concrete starter activity becomes its continuation. Free rule practice
does not add tracked evidence. The preview stores its sample profile and counters
in the browser, separately per language; it does not write application data.
Progress reflects the counters used by the current application: completed/total
program topics, tracked items, mastered items, due reviews, and total/recent
evidence. Preliminary skill estimates are a separate unavailable state unless
supported evidence exists. The active-path concept also includes an explicitly
labelled sample grammar range to show the populated state; the first exercise
alone does not create one. See [Progress implementation](../../../apps/learning/frontend/src/features/home/components/workspace-pages.tsx).

For Quick, a missing provider is shown only when the simulated next question
requires generation. The submitted sample answer remains saved; Settings offers
a return to that assessment. In the application, availability, accepted answers,
the failed generation and retry must come from the server; the preview does not
predict when the actual bank will run out. The mobile menu and Rule Book detail
move focus inside, close with Escape and restore focus to the opener.

The [first-session browser check](preview/scripts/verify-first-session.mjs)
covers English with Russian explanations, 1 hour, A1, failed build and retry,
the first program answer and Progress at 1440 × 900 and 390 × 844. It also checks
manual/Quick entry, item and mode routing, free versus tracked counters, a due
review, recovery from missing AI, focus, reload and language isolation. See
the path confirmation ([desktop](screenshots/75-first-path-confirmation-desktop.png),
[390 px](screenshots/76-first-path-confirmation-telegram.png)), exercise result
([desktop](screenshots/83-first-program-result-desktop.png),
[390 px](screenshots/84-first-program-result-telegram.png)) and Progress
([desktop](screenshots/85-first-progress-desktop.png),
[390 px](screenshots/86-first-progress-telegram.png)); the full
[screenshot index](screenshots/README.md) and [frontend QA](../../../apps/learning/frontend/design-qa.md)
cover the other states.

## Assessment design handoff for P3-17

The canonical preview now includes the newer Quick grammar flow, with Spanish
sample questions, pause/resume, a resumable partial view, a completed result and
an ended attempt with insufficient information. **Current app snapshot** with
an active path and no saved attempt offers **Open learning path**, matching the
[application](../../../apps/learning/frontend/src/features/assessment/screen.tsx).
The separate **Active learning path** concept still demonstrates a fresh Quick
check; whether repeating it is allowed remains an open product decision. The
current application offers Quick grammar for English and Spanish when eligible;
its internal vocabulary foundation is not learner-accessible. See
[implementation status](../IMPLEMENTATION_STATUS.md#p3--assessment-engine).

Select **Vocabulary assessment · design only**, then **Assessments**, to explore
an English/Russian sample. It has a choice question, a typed question, skip,
pause/resume, a completed interaction and a terminal insufficient-evidence
result. It records only answered/skipped markers in browser storage and does not
grade or calculate a level. The coverage list labels vocabulary separately and
leaves the other six skills unassessed. Quick grammar and vocabulary results show
no suggested level in these two-question examples; a real suggestion requires
sufficient evidence from the real result.

Representative captures: Quick question [desktop](screenshots/51-quick-question-desktop.png)
and [390 px](screenshots/52-quick-question-telegram.png); vocabulary choice
[desktop](screenshots/57-vocabulary-choice-desktop.png) and
[390 px](screenshots/58-vocabulary-choice-telegram.png), typed answer
[desktop](screenshots/59-vocabulary-typing-desktop.png) and
[390 px](screenshots/60-vocabulary-typing-telegram.png), completed result
[desktop](screenshots/63-vocabulary-result-desktop.png) and
[390 px](screenshots/64-vocabulary-result-telegram.png), insufficient result
[desktop](screenshots/65-vocabulary-insufficient-desktop.png) and
[390 px](screenshots/66-vocabulary-insufficient-telegram.png); failed path
build [desktop](screenshots/71-path-failed-desktop.png) and
[390 px](screenshots/72-path-failed-telegram.png). The
[screenshot index](screenshots/README.md) includes pause and the other Path states.

In the preview, answers, pause/resume and the **Retry** / **Preview created
plan** controls are local simulations. Production grammar submission, saved
attempts and path build/retry depend on the existing assessment and background
job responses, not on this preview's timers or sample answers. The backend-only
[VocabularyAttemptStore](../../../apps/learning/backend/internal/learningpath/commands/vocabulary_internal.go)
now persists versioned questions, answers, skips, pause/resume and results in
disposable databases. Its internal progress includes attempt/section IDs, status,
answered/skipped/issued counts, maximum workload and an optional current question;
terminal results contain section status, stop reason, evidence sufficiency,
optional difficulty range and unassessed skills. Neither answer keys nor individual
correctness are returned with the active question. This is not a public API: it
needs reviewed content, a public lifecycle/result contract, release and rollback
plan, UI integration and an end-to-end gate before it can become available.
The vocabulary result's thresholds, supported starting-level wording, repeat and
partial-stop policy, and whether a paused assessment can coexist with a new path
remain product/contract decisions. Path retry must follow the actual job outcome
and preserve only data the application really stores; profile preferences are
currently partly browser-local. The full set of open Quick questions is in the
[newer Quick handoff](../../../learning-product-design/quick-assessment-handoff.md#decisions-needed-before-implementation).

On 2026-12-03 the local build, thirteen-state navigation matrix and
[assessment browser check](preview/scripts/verify-assessment.mjs) passed on
1440 × 900 and 390 × 844 Chromium viewports. The browser check covered focus,
keyboard choice, pause/resume, skip, both results, Spanish samples and path retry.
Long Russian copy was substituted for a layout stress check; it was not a review
of completed translations or a test inside Telegram. See
[frontend QA](../../../apps/learning/frontend/design-qa.md) for the comparison
boundary.

## Open product decisions

1. Define the exact scope and recovery behavior of a separate **delete history and progress** action. The existing history deletion endpoint does not reset every learner record.
2. Decide whether **Start a new plan** pre-fills or clears saved goals and routine, and when those preferences move from browser storage to a server-owned profile.
3. Decide whether a learner can repeat Quick screening while an active program exists; the current backend rejects a new placement with an active program.
4. Define if and when Rule Book items and personal notebook entries are linked. Their storage and review flows are separate today.
5. Define backend contracts and evidence thresholds before implementing skill estimates, daily sessions, learning insights, AI Tutor evidence or audio-based assessment.
