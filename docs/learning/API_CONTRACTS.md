# API contracts

Sections 1-4 describe the API **as it is** (facts, verified in `routes.go` files and
`httpx`). The full request/response reference of every existing endpoint stays in
[`apps/learning/backend/docs/learning-api.md`](../../apps/learning/backend/docs/learning-api.md)
— **that file is canonical for existing endpoints; do not copy it here**, update it when
behaviour changes. Sections 5-7 are the compatibility rules and the **planned** additions
per phase (`PROPOSED`; shapes are drafts that each phase confirms before coding).

## 1. Conventions

| Topic | Rule |
| --- | --- |
| Base | `/api/v1`; learning routes under `/api/v1/learning` |
| Envelope | `{"code":0,"message":"success","data":...}`; errors `{"code":N,"message":"...","data":null,"details":[...]}` |
| JSON | camelCase fields; ids are UUID strings; timestamps RFC 3339 UTC |
| Auth | `Authorization: Bearer <token>`. **Session token** (`v1.…`, 30 days) or, on notebook routes only, an **extension token** (`bml_…`, scope `capture` / `read_write`, optionally bound to one notebook topic) |
| Ownership | a resource of another user is **404**, never 403 |
| Language | `Accept-Language: ru|en|es` localises error messages |
| Caching | user-specific reads send `Cache-Control: no-store`; secrets/tokens too |
| Idempotency | `Idempotency-Key` on `POST /captures`; heavy POSTs are idempotent by state (one open test per kind/language, one job per test) |
| Limits | per-route body limits (16K/64K/192K/…); list endpoints `limit` 1-200 default 100 + `offset` |
| Streaming | chat answers are `text/event-stream` (`delta`, `done`, `error`) |

### 1.1 Error codes (`httpx/errors.go`, `learningai/errors.go`)

| HTTP | Code | Meaning |
| --- | --- | --- |
| 400 | 10001 | invalid input (also: no AI agent set up where one is required) |
| 404 | 10002 | not found / not yours |
| 401 | 20001 | missing/expired session, or extension token on a session-only route |
| 403 | 20002 | extension token with insufficient scope |
| 409 | 40001 | conflict (program already running, busy chat, unreadable stored key, test already done) |
| 422 | 30001 | the provider rejected the learner's API key |
| 503 | 30002 | AI provider outage / rate limit / timeout |
| 502 | 30003 | the agent refused or returned nothing usable |
| 502 | 50201 | chat provider down |
| 429 | 42901 | rate limit (`Retry-After`) |
| 429 | 42902 | per-chat token budget (`details: [window end]`) |
| 429 | 42903 | daily token limit (`details: [next UTC midnight]`) |
| 500 | 10000 | server error |

New business errors take a new code in the matching range; **codes are never reused or renumbered**.

## 2. Endpoint index (existing)

`S` = session token only; `S/E` = session or extension token (scope rules in `learning-api.md`).

### 2.1 Notebook, capture queue, review (S/E for the first block)

`GET|POST /learning/topics`, `PUT|DELETE /learning/topics/:id` · `GET|POST /learning/entries`,
`GET|PUT|DELETE /learning/entries/:id`, `GET /learning/entries/:id/audio` · `POST /learning/captures`,
`GET /learning/captures/:id`.
**S:** `POST /learning/entries/:id/fill` · `POST /learning/topics/:id/pack` ·
`GET /learning/topics/:id/review` · `POST /learning/entries/:id/review` ·
`GET /learning/topics/:id/sets`, `GET /learning/topics/:id/sets/:period`,
`PUT /learning/topics/:id/plan`, `POST /learning/entries/:id/set-grade` ·
`GET|PUT /learning/reminder`.

### 2.2 AI, tokens, marks (S)

`GET|PUT|DELETE /learning/ai/settings` · `POST /learning/ai/complete` · `POST /learning/ai/scan` ·
`GET|POST /learning/tokens`, `GET /learning/tokens/:id/secret`, `DELETE /learning/tokens/:id` ·
`GET|PUT|DELETE /learning/chat/marks`.

### 2.3 Chats (S)

`GET|POST|DELETE /learning/entries/:id/chat` · `GET|POST /learning/topics/:id/chat`,
`POST /learning/topics/:id/chat/archive`, `GET /learning/topics/:id/chat/history` ·
`GET|POST|DELETE /learning/path/topics/:id/chat` ·
`GET|POST /learning/path/rules/:id/examples/:example/chat` ·
`GET|DELETE /learning/chat-dialogs/:id`.

### 2.4 Teacher, tests, program, lessons (S) — all under `/learning/path`

| Group | Endpoints |
| --- | --- |
| Teachers | `GET /teachers`, `POST /teachers`, `PATCH /teachers/:id`, `DELETE /teachers/:id` |
| Tests | `POST /tests`, `POST /final-tests`, `POST /levels`, `GET /tests/:id`, `POST /tests/:id/answers`, `POST /tests/:id/analyze`, `GET /jobs/:id` |
| Program | `GET /?language=`, `GET /history`, `DELETE /history?language=`, `POST /reset`, `PUT /goal` |
| Topics / exercises | `GET /topics/:id`, `POST /topics/:id/exercises` (`?regenerate=1`), `POST /topics/:id/complete`, `POST /exercises/:id/attempt` (optional `activityId` since V1), `GET /exercises/:id/audio`, `GET /topics/:id/words/:index/audio` |
| Learning loop (V1) | `GET /activities?language=`, `GET /dashboard?language=` (both session-only, under `/learning/path`; shapes in `apps/learning/backend/docs/learning-api.md`) |
| Lessons | `POST /lessons`, `GET /lessons`, `GET /lessons/active`, `GET /lessons/totals`, `POST /lessons/:id/pause|resume|finish` |
| Rule book & practice | `GET /rules`, `GET /rules/:id`, `GET /rules/:id/practice`, `POST /rules/:id/practice/{examples,exercises,check,key,leave}` |

### 2.5 Auth / account

`POST /auth/telegram`, `POST /auth/login`, `GET /me`, `POST /auth/link/email`,
`POST /account/deletion`, `DELETE /account/deletion`, `GET /healthz`.

## 3. Compatibility rules (binding for every phase)

1. **Additive only within a release.** New fields on responses, new optional request fields, new endpoints. Never remove, rename, retype or change the meaning of a field, status code or error code that a shipped client reads.
2. **Two-release contraction.** To remove something: release N stops using it and documents it as deprecated here; release N+1 (after the frontend no longer reads it, verified by search) removes it. Production runs two app versions during a blue-green deploy, so N and N+1 are never the same deploy.
3. **Unknown fields are ignored** by our clients (no zod schema uses `.strict()`); keep it that way. The frontend in this revision recognizes unknown, non-empty assessment/test kinds, lifecycle statuses and question formats as unsupported and offers a read-only retry and a way back. It still rejects missing required fields, wrong types and empty values. It cannot run an unfamiliar assessment or a vocabulary/multi-section Quick. Previously deployed clients still have closed assessment enums, and other current frontend enums remain closed (including topic, path, job and exercise states/kinds and assessment result sufficiency/outcome values). A new value in one of those fields can break that screen (R-07). Do not use a broad `z.enum(...).catch(...)` that also accepts missing fields or wrong types. Ship and verify safe client behavior for each domain first, then use an explicit server-side capability or client-version gate so older clients are not sent values they cannot handle. A frontend deployment alone does not update clients already open or cached; plan adoption, expiry and rollback. Add the rollout to each phase's migration plan.
4. **Extension/capture API is frozen**: `/learning/captures`, `/learning/entries`, `/learning/topics` (S/E routes) keep their shapes — real tokens live in users' browsers. Any change goes through D-018.
5. **Session-only by default**: every new endpoint is `S` unless this file says otherwise.
6. **No version prefix.** `/api/v1` stays. A genuinely breaking redesign would need `/api/v2` and its own decision record.
7. **Documentation in the same commit**: a change to an existing endpoint updates `learning-api.md`; a new endpoint is added there and to the planned/implemented tables below.
8. **Server-owned meaning**: clients never send levels, mastery, scores, weights or evidence outcomes; they send answers and observations (hints used, elapsed time) that the server validates and clamps.

## 4. Authorization checklist (per new endpoint)

- [ ] resource lookup joins on `user_id` (or proves ownership through a parent)
- [ ] another user's id returns 404 (test with two users)
- [ ] extension token returns 401 (session-only) — test
- [ ] profile/teacher scoping: a profile id of language X cannot read language Y's data
- [ ] AI-spending endpoints are rate-limited like existing ones
- [ ] responses of user-specific data send `Cache-Control: no-store`

## 5. Planned additions by phase (`PROPOSED`, all `S`)

Status of each row lives in `IMPLEMENTATION_STATUS.md`.

| Phase | Endpoint / change | Shape (draft) |
| --- | --- | --- |
| 1 KB | `GET /learning/kb/items?language&level&skill&kind&category&q&limit&offset` | `[{id,key,kind,skill,cefrLevel,unit,title}]` (title in the learner's explanation language) |
| 1 | `GET /learning/kb/items/:id?explainIn=` | item + current version content + `prerequisites[]`, `related[]`, `sources[]` |
| 1 | `GET /learning/kb/categories?language` | tree |
| 1 | Rule book endpoints | **unchanged shape**; served from DB after the parity test |
| 2 Profile | `GET /learning/profiles` ; `GET /learning/profiles/:language` | profile + goals + preferences + `skills:[{skill,level,confidence,basis,updatedAt}]` |
| 2 | `PUT /learning/profiles/:language` | `{goals:{interests,variant,goal,domain}, weeklyMinutes, sessionMinutes}` |
| 2 | teacher responses | gain `profile` summary; existing fields untouched |
| 3 Assessment | `POST /path/tests` | accepts optional `purpose`, `skills[]`, `startPoint`; response adds `progress.skills[{skill,level,confidence,answers}]`, `stopReason` when done |
| 3 | `POST /path/tests/:id/stop` | marks `incomplete`, returns the partial result |
| 3 | `GET /learning/profiles/:language/assessments`, `GET .../assessments/:id` | per-skill results, `gaps[]` ranked |
| 4 Path | `GET /path` | topics gain `reason`, `priority`, `kbItemId`, and **boolean** `blocked` / `skipped` (not new `status` values — closed frontend enum, R-07); path gains `revision` |
| 4 | `GET /path/revisions?language` | `[{revision,trigger,createdAt,changes:[{op,topicId,reason}]}]` |
| 4 | `POST /path/refresh` | runs `AdjustPath` on demand (idempotent) |
| 5 Exercises | exercise payload | adds `kbItemId`, `difficulty`, `mode`; **`answer` omitted when the client sends `X-Hide-Keys: 1`** (default unchanged until the frontend migrates, then flipped via rule 2) |
| 5 | `POST /exercises/:id/reveal` | records a hint/give-up, returns the key; affects evidence weight |
| 5 | `POST /exercises/:id/attempt` | request adds optional `hintsUsed`, `elapsedMs`; response adds `evidence:{outcome,score}`, `mistake:{category,itemId}|null` |
| 6 Adaptive | `GET /learning/profiles/:language/review-queue?limit` | due items with the exercise to run |
| 6 | `GET /learning/mistakes?resolved&limit` | the mistake journal; recurring flagged |
| 7 Sessions | `POST /path/lessons` | accepts `{language, minutes?}`; response gains `plan[]`; `GET /lessons/active` returns plan + cursor |
| 7 | `POST /path/lessons/:id/heartbeat`, `POST /path/lessons/:id/items/:itemId/skip` | active time and skipping |
| 8 Dashboard | `GET /learning/dashboard?language&tz` (V1 ships a minimal `GET /learning/path/dashboard?language=`; this row is the full version, it extends rather than replaces it) | `{nextActions[], reviewQueue{count,dueSoon}, week{activeSeconds,sessions,attempts}, skills[], mastery{perLevel}, insights[{text,evidence[]}], states{}}` — every numeric field nullable with `notEnoughData` reason |
| 8 | `GET /learning/stats/weekly?language&tz&weeks` | per-week series |
| 9 Tutor | chat `done` event | adds optional `evidence` summary (what was logged) — additive |
| 10 Advanced | speech/pronunciation upload, audio assessment | designed when started (multipart; size limits; storage decision) |

### Implemented Quick Screening

This contract is additive to `/api/v1/learning/path/tests`. The legacy test fields keep
their current enum values. The optional `assessment` object carries the lifecycle,
result and an additive `sections[]` for the persisted grammar section, including its
ID, progress, status and recorded result if present. Legacy attempts without a recorded
section result leave it absent. See [Quick Screening](QUICK_SCREENING.md) and the
[endpoint reference](../../apps/learning/backend/docs/learning-api.md#quick-screening-session-only).

### Revised assessment API target (D-035..D-037; PROPOSED)

**Implemented first capability read:** session-only
`GET /learning/path/assessments/capabilities?language=` returns
`{language,available:[{type,blueprintVersion,skills[]}]}` (canonical details in
`learning-api.md`). Currently only grammar Quick for English/Spanish appears.
The remaining routes and mode capability expansion in this subsection are proposed.

The `purpose` input and `/tests/:id/assessment/:action` and `/tests/:id/results`
routes already serve **grammar-only Quick Screening**. The table in section 5 predates
that delivery; its `/stop` and profile-history routes are not implemented. The next
contract must extend the existing `assessment` object rather than create a parallel
test API. It will require a mode (`quick_screening|full_assessment|skill_assessment`),
and `skill` only for individual skill mode, plus language and optional start point.
Quick now returns its one ordered section with skill, status, answered/budget counts,
stop reason and result when recorded. Future mode responses need independent required
coverage and additional section descriptors. A section result should
be read as soon as that section completes, regardless of whether the overall Full
Assessment is done. List/history responses must retain distinct run IDs and prior
results for comparison. Exact route names and schemas remain to be finalized in the
canonical API reference before code is shipped. Authorization remains session-only
and user/profile-scoped; a foreign assessment ID returns 404. The capability response
must explicitly list mode/skill availability per language so onboarding does not
enable a backend-incomplete option. See [ASSESSMENT_MODES.md](ASSESSMENT_MODES.md).

### Proposed vocabulary assessment public contract (P3-17)

**PROPOSED public contract, not released.** This section records the backend/design
contract discussed with DESIGNER against the [assessment handoff](frontend/NAVIGATION_HANDOFF.md#assessment-design-handoff-for-p3-17).
The internal `VocabularyAttemptStore` is only a disposable-database experiment. A
[sanitized DTO mapper](../../apps/learning/backend/internal/learningpath/vocabulary_dto.go)
implements the single-section projection and is tested internally, but neither it nor
the store is registered on an HTTP route. Internal store structures are not public
responses; in particular, raw result JSON is withheld. The examples below are
synthetic illustrations, not learner results or evidence that the draft bank can
produce a calibrated range.

The proposal extends `/api/v1/learning/path/tests` for a **single vocabulary skill**.
It does not add vocabulary to Quick or enable Full Assessment. Candidate operations
are `POST /tests` with `purpose: "skill_assessment"` and `skill: "vocabulary"`,
`GET /tests/:id`, `POST /tests/:id/answers`,
`POST /tests/:id/assessment/:action`, and `GET /tests/:id/results`.
Exact enablement, creation/repeat and history behavior need the decisions below.
These routes do not currently implement vocabulary. Until the full feature is
released, capabilities must continue to advertise only the implemented grammar Quick.

#### Lifecycle and actions

The legacy top-level `status` remains `in_progress | done`; clients use
`assessment.status` and the vocabulary section status for the detailed state. For
new vocabulary attempts, propose a server-computed `assessment.availableActions`
array. It is an allow-list for the current snapshot, not an instruction to perform
an action automatically. `view_progress` means `GET /tests/:id`, `view_result` means
`GET /tests/:id/results`, `answer` and `skip` mean submitting an answer, and
`pause`, `resume`, `complete` and `cancel` name existing assessment-action routes.
The actual list is authoritative; clients ignore unknown action names and must not
infer an action merely from a status or a missing optional field.

| `assessment.status` | Proposed actions and presentation for vocabulary |
| --- | --- |
| `created` | `view_progress`; preparing an attempt is not a result. Public retry or cancellation while preparing remains to be decided. |
| `in_progress` | `view_progress`, `pause`, and, only when a current question is present, `answer` and `skip`. Confirm a saved answer only after server success. An absent question alone does not mean the attempt ended. |
| `paused` | `view_progress`, `resume`. No question or result is returned for the paused section. Resume returns the first unanswered question; an unsubmitted client draft was not saved. Viewing progress never completes the attempt. |
| `evaluating` | `view_progress`; show processing rather than a question or result. Automatic retry and other actions are not specified here. |
| `completed` | `view_result`; the result is terminal for this attempt. It is a screening result, not mastery or certification. |
| `partial` | `view_result`; this is **terminal**, even when data are insufficient. Show the stop reason and sufficiency; never offer `resume` for this attempt. |
| `failed` / `cancelled` | Terminal: `view_progress` and `view_result` only if a result exists. No resume. Recovery/repeat behavior needs a product decision. |

`complete` as an early, terminal finish and `cancel` are supported by the existing
grammar API, but whether either is offered for vocabulary, and from which states, is
an open product decision. If approved, the server includes it in `availableActions`;
the UI must explain the terminal effect before submission. A new attempt, if later
allowed, gets a new ID and never changes the terminal result of the previous one.
`GET .../results` while a result is not ready remains `409`; a foreign ID returns
`404`, and authenticated responses must not be cached. An identical accepted answer
retry returns current progress without another answer/evidence row; a changed retry,
stale version or answer to an inactive question returns `409`.

#### Progress, current question and privacy

`assessment.answered` counts all accepted responses **including skips**;
`assessment.skipped` is the subset explicitly skipped. `assessment.issued` counts
questions stored for this attempt, including questions prepared ahead in a batch,
so it must not be labelled as the number actually seen. `maxQuestions` is the policy
workload cap, not a promised total or the denominator of a percentage. `batch`
identifies the active batch. The same counts on `assessment.sections[]` are scoped to
that section; global counts cover the entire attempt. All are server-owned and update
only after a successful transaction. For this single-section slice they obey
`0 <= skipped <= answered <= issued <= maxQuestions`. `currentBand`, if included,
is the selection band's internal progress, not the learner's assessed level. The
first proposed slice has one section; a future multi-section mode must define
aggregation rather than assume the counts match.

For compatibility, the current vocabulary question is the first element of the
existing `questions[]` array when `in_progress` and an unanswered question is ready.
For the first vocabulary slice return **at most one**; `[]` is valid for pause,
processing and terminal states. The attempt ID is the top-level `id`; the section ID
is `assessment.sections[].id`. The question has opaque `key` and opaque `version`,
`skill: "vocabulary"`, `type: "multiple_choice" | "open_gap_fill"`, `text`, `prompt`
and `options` in their saved order (`[]` for free input). Version must not be a
guessable hash of the hidden answer. Submit `key`, `version`, and either a nonempty
`answer` or explicit `skip: true`; the server validates ownership, current question
and version before writing. A retry of a skip remains a skip; different content is a
conflict. This explicit-skip rule is **only proposed for vocabulary**: grammar Quick's
existing blank-answer behavior stays unchanged.

For example, after resume the `questions` fragment might be:

```json
[{"key":"40000000-0000-4000-8000-000000000001","version":"50000000-0000-4000-8000-000000000001","skill":"vocabulary","type":"multiple_choice","text":"","prompt":"Выберите английское слово для «сестра».","options":["brother","mother","sister","father"]}]
```

Never send answer keys, accepted alternatives, option correctness, per-answer outcome,
per-answer score or any equivalent derived signal while the attempt is active or
paused. In particular, do **not** copy grammar's `knowledgeItemKey` into an active
vocabulary question: draft keys such as `lexeme-family-mother` contain the answer.
Do not expose a bank snapshot, source lexeme, answer-derived question version or
any other field that reveals the target. Lexical UUIDs and mappings stay server-side.
Per-item feedback after a terminal result is not approved; a future public vocabulary
DTO must withhold it until a separate product decision. The proposed vocabulary
result therefore omits `evidenceIds`, `knowledgeOutcomes`, `demonstratedStrengths`,
`knowledgeGaps`, `recommendedKnowledgeChecks` and `recommendedLearningObjectives`,
including item-level fields in section results. This is unavailable feedback, not
an assertion that the learner has no gaps. The new vocabulary client needs a schema
that accepts this shape; current grammar fields and historical grammar results are
unchanged. Aggregate `usableEvidence` and the skill-level result remain available.

#### Sufficiency, ranges, coverage and stop reasons

Before a terminal result exists, omit `assessment.result` and section `result`; a
paused attempt has no result merely because progress can be viewed. For a terminal
result, retain the established `evidenceSufficiency` strings:

| Value | Meaning for the proposed vocabulary slice |
| --- | --- |
| `insufficient` | No usable independent evidence under the present internal policy. Skips and unusable observations do not count; no vocabulary estimate is produced. |
| `preliminary` | Some usable evidence exists, but the reviewed policy does not support a screening conclusion. It is not a low score or a level. |
| `sufficient_for_screening` | The approved, versioned policy's coverage and stopping conditions support a preliminary screening conclusion. It is not a certificate or mastery. |

For the new vocabulary result, `difficultyRange` is **required and nullable** at
the result and vocabulary-section result levels. Return `null` for `insufficient`,
`preliminary`, conflicting evidence, or whenever a reviewed policy cannot support a
range. A non-null `{lower, upper, boundary}` may be displayed only for
`sufficient_for_screening`, with a validated supported range and no conflicting
evidence. The server decides it; the client must not calculate a range, infer one from
`currentBand`, or substitute the legacy `levelReached` planning label. A sufficient
result is not a promise that every future policy can produce a range. The current
internal heuristic is uncalibrated and can retain an interim candidate range before
its evidence is sufficient, so the future vocabulary serializer must enforce this
public rule; do not silently change existing grammar Quick results.

`result.unassessedSkills` lists skill codes for which **this attempt** produced no
usable independent evidence; it does not erase any earlier profile data. Skills
outside this single-skill assessment belong there; if the learner only skips,
`vocabulary` belongs there too. A vocabulary section with some
usable evidence may be `preliminary` without being unassessed. Missing skills are
unknown, not zero scores or gaps. Never derive another skill's level from vocabulary.
In a future multi-section assessment, use each section's own sufficiency and result;
no cross-skill aggregate range is implied by this proposal.

`stopReason` is absent during active/paused progress, and recorded on a new terminal
section and result. Existing reason codes include `difficulty_boundary`,
`item_bank_exhausted`, `max_questions`, `learner_stopped`,
`question_generation_unavailable` and `cancelled`; they describe why execution ended,
not whether the learner passed. The internal vocabulary mapper emits `unknown` for
unrecognized codes instead of copying an untrusted string. Unknown reasons get a
generic explanation rather than being treated as success. Historical grammar attempts can lack a recorded reason or
section result: keep it unknown and do not reconstruct it. Localized UI copy must
distinguish a learner's stop from an exhausted bank and an unavailable service.

#### Illustrative complete responses

The examples below show the proposed complete `GET /tests/:id` (or action response)
payload, including the usual success envelope and legacy fields. `GET /tests/:id/results`
would return the same `assessment.result` object directly under `data`. All IDs, counts,
responses and timestamps are synthetic. Vocabulary DTOs would omit the per-item fields
listed above; grammar's existing result schema and historical responses are unchanged.
The proposed vocabulary `levelReached` is an empty compatibility placeholder and
`correct: 0` is constant, not an actual answer score.

Paused; there is no result and the question is retrieved after `resume`:

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "10000000-0000-4000-8000-000000000001",
    "kind": "placement",
    "language": "en",
    "translationLanguage": "ru",
    "level": "A1",
    "startLevel": "A1",
    "levelReached": "",
    "passed": false,
    "status": "in_progress",
    "questions": [],
    "asked": 2,
    "correct": 0,
    "needed": 6,
    "createdAt": "2026-01-01T10:00:00Z",
    "completedAt": null,
    "assessment": {
      "type": "skill_assessment",
      "status": "paused",
      "learnerProfileId": "30000000-0000-4000-8000-000000000001",
      "batch": 1,
      "answered": 2,
      "skipped": 1,
      "issued": 6,
      "maxQuestions": 30,
      "availableActions": [
        "view_progress",
        "resume"
      ],
      "sections": [
        {
          "id": "20000000-0000-4000-8000-000000000001",
          "skill": "vocabulary",
          "position": 0,
          "status": "paused",
          "currentBand": "A1",
          "batch": 1,
          "answered": 2,
          "skipped": 1,
          "issued": 6,
          "maxQuestions": 30
        }
      ]
    }
  }
}
```

Terminal partial after all issued questions were skipped and the bank ran out:

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "10000000-0000-4000-8000-000000000002",
    "kind": "placement",
    "language": "en",
    "translationLanguage": "ru",
    "level": "A1",
    "startLevel": "A1",
    "levelReached": "",
    "passed": false,
    "status": "done",
    "questions": [],
    "asked": 12,
    "correct": 0,
    "needed": 6,
    "createdAt": "2026-01-01T10:00:00Z",
    "completedAt": "2026-01-01T10:05:00Z",
    "assessment": {
      "type": "skill_assessment",
      "status": "partial",
      "learnerProfileId": "30000000-0000-4000-8000-000000000001",
      "batch": 2,
      "answered": 12,
      "skipped": 12,
      "issued": 12,
      "maxQuestions": 30,
      "availableActions": [
        "view_result"
      ],
      "sections": [
        {
          "id": "20000000-0000-4000-8000-000000000002",
          "skill": "vocabulary",
          "position": 0,
          "status": "partial",
          "currentBand": "A1",
          "batch": 2,
          "answered": 12,
          "skipped": 12,
          "issued": 12,
          "maxQuestions": 30,
          "stopReason": "item_bank_exhausted",
          "result": {
            "skill": "vocabulary",
            "status": "partial",
            "stopReason": "item_bank_exhausted",
            "evidenceSufficiency": "insufficient",
            "difficultyRange": null,
            "usableEvidence": 0,
            "answered": 12,
            "skipped": 12,
            "issued": 12
          }
        }
      ],
      "stopReason": "item_bank_exhausted",
      "result": {
        "assessmentId": "10000000-0000-4000-8000-000000000002",
        "learnerProfileId": "30000000-0000-4000-8000-000000000001",
        "assessmentType": "skill_assessment",
        "blueprintVersion": "vocabulary-example-v1",
        "stopReason": "item_bank_exhausted",
        "difficultyRange": null,
        "evidenceSufficiency": "insufficient",
        "conflictingEvidence": false,
        "skillEstimates": [],
        "sections": [
          {
            "skill": "vocabulary",
            "status": "partial",
            "stopReason": "item_bank_exhausted",
            "evidenceSufficiency": "insufficient",
            "difficultyRange": null,
            "usableEvidence": 0,
            "answered": 12,
            "skipped": 12,
            "issued": 12
          }
        ],
        "unassessedSkills": [
          "vocabulary",
          "grammar",
          "reading",
          "writing",
          "listening",
          "speaking",
          "pronunciation"
        ],
        "answered": 12,
        "skipped": 12,
        "issued": 12
      }
    }
  }
}
```

Hypothetical terminal result with enough reviewed evidence and a supported range. The current 12-item A1 draft cannot establish this A1–A2 boundary:

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "id": "10000000-0000-4000-8000-000000000003",
    "kind": "placement",
    "language": "en",
    "translationLanguage": "ru",
    "level": "A2",
    "startLevel": "A1",
    "levelReached": "",
    "passed": false,
    "status": "done",
    "questions": [],
    "asked": 12,
    "correct": 0,
    "needed": 6,
    "createdAt": "2026-01-01T10:00:00Z",
    "completedAt": "2026-01-01T10:05:00Z",
    "assessment": {
      "type": "skill_assessment",
      "status": "completed",
      "learnerProfileId": "30000000-0000-4000-8000-000000000001",
      "batch": 2,
      "answered": 12,
      "skipped": 0,
      "issued": 12,
      "maxQuestions": 30,
      "availableActions": [
        "view_result"
      ],
      "sections": [
        {
          "id": "20000000-0000-4000-8000-000000000003",
          "skill": "vocabulary",
          "position": 0,
          "status": "completed",
          "currentBand": "A2",
          "batch": 2,
          "answered": 12,
          "skipped": 0,
          "issued": 12,
          "maxQuestions": 30,
          "stopReason": "difficulty_boundary",
          "result": {
            "skill": "vocabulary",
            "status": "completed",
            "stopReason": "difficulty_boundary",
            "evidenceSufficiency": "sufficient_for_screening",
            "difficultyRange": {
              "lower": "A1",
              "upper": "A2",
              "boundary": "bracketed"
            },
            "usableEvidence": 12,
            "answered": 12,
            "skipped": 0,
            "issued": 12
          }
        }
      ],
      "stopReason": "difficulty_boundary",
      "result": {
        "assessmentId": "10000000-0000-4000-8000-000000000003",
        "learnerProfileId": "30000000-0000-4000-8000-000000000001",
        "assessmentType": "skill_assessment",
        "blueprintVersion": "vocabulary-example-v1",
        "stopReason": "difficulty_boundary",
        "difficultyRange": {
          "lower": "A1",
          "upper": "A2",
          "boundary": "bracketed"
        },
        "evidenceSufficiency": "sufficient_for_screening",
        "conflictingEvidence": false,
        "skillEstimates": [
          {
            "skill": "vocabulary",
            "difficultyRange": {
              "lower": "A1",
              "upper": "A2",
              "boundary": "bracketed"
            },
            "usableEvidence": 12
          }
        ],
        "sections": [
          {
            "skill": "vocabulary",
            "status": "completed",
            "stopReason": "difficulty_boundary",
            "evidenceSufficiency": "sufficient_for_screening",
            "difficultyRange": {
              "lower": "A1",
              "upper": "A2",
              "boundary": "bracketed"
            },
            "usableEvidence": 12,
            "answered": 12,
            "skipped": 0,
            "issued": 12
          }
        ],
        "unassessedSkills": [
          "grammar",
          "reading",
          "writing",
          "listening",
          "speaking",
          "pronunciation"
        ],
        "answered": 12,
        "skipped": 0,
        "issued": 12
      }
    }
  }
}
```

#### Compatibility and release gates

Keep grammar's `purpose`, question array, batch and legacy fields, status values,
empty-answer handling, result schema and existing attempts intact. In particular,
legacy `asked`, `correct`, `needed`, `levelReached` and `passed` must not become
vocabulary scores or inferred levels. When the legacy envelope requires `correct`
for vocabulary, it must be a constant compatibility placeholder independent of the
answers, not an actual count. The vocabulary UI must not display that placeholder,
`levelReached` or `passed` as an assessment result. Optional new properties must
not be required when reading old grammar responses. Older deployed frontend versions
accept **only** `type: "quick_screening"`. The frontend in this revision maps a
valid unknown type to a non-operable fallback; it does **not** implement the vocabulary
workflow. Before any new type can appear, release and verify the vocabulary-specific
UI and sanitized DTO, then enforce a negotiated capability or client-version gate on
the server for creation, discovery, history, reads by ID and responses to actions.
The gate must also protect clients that are already open or cached, including throughout
blue-green deployment and rollback. Decide the negotiation mechanism, client adoption
and expiry policy before rollout; neither the gate nor a vocabulary public route exists
today. Existing grammar requests, responses and UI remain usable throughout.

The internal DTO strips private vocabulary keys, item mappings and interim per-answer
information and applies the range rule at the overall, section and skill-estimate
levels. It currently accepts only the draft `en`/`ru` pair and the known vocabulary
policy version; malformed states, counters and non-opaque question identifiers fail
closed. The store verifies issued content against its saved bank before projecting
the question. A future route must use this mapper without bypassing it, and still
implement request/version validation and negotiated rollout. Internal tests cover
paused/terminal DTOs, range masking, nested leakage, opaque IDs and grammar blank
answers. Before release add HTTP contract tests for both client versions, capability
gating, paused/restarted questions, idempotency/conflicts and owner isolation, damaged
keys and no answer leakage. A reviewed content bank, calibrated policy, accessibility
and end-to-end browser checks remain mandatory before advertising vocabulary.

**Product decisions still open:** reviewed content breadth and sufficiency thresholds;
range/level copy and whether a level can be suggested; early finish/cancel and repeat
policy; whether a partial result can create a learning plan; coexistence of a paused
attempt and a new plan; what per-item or aggregated feedback is allowed after a
terminal result; error/retry states; and the mandatory sections/aggregation of the
future multi-skill Quick. The response examples do not decide these questions.

## 6. Shape rules for new payloads

- Percentages and scores are **fractions 0..1** with `null` when not enough data (never `0` as "unknown").
- Every aggregate that depends on a sample size returns the sample size beside it (`n`).
- Level fields are `A1..C2` strings; per-skill objects always carry `confidence` and `basis`.
- Lists are explicit-ordered and paginated; no unbounded arrays except program topics (<= 14 today).
- Timezone: `tz` (IANA) is passed for day/week bucketing, as the notebook sets API already does (`LocalDate`).

## 7. Contract tests (required per phase)

For each new/changed endpoint: a handler-level HTTP test (like the existing `server.New`-based
tests) covering success, validation errors, **ownership 404 with a second user**, extension-token
401, and — for AI-using endpoints — the failure matrix (no agent, rejected key, outage,
unreadable output). A golden-JSON test pins the response shape of every endpoint that the
frontend consumes so accidental breaking changes fail CI.
