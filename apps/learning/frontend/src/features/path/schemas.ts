import { z } from "zod"
import { assessmentProgressSchema, assessmentQuestionTypeSchema, knownAssessmentValue, legacyTestStatusSchema } from "@/features/assessment/schemas"

/** One placement-test question as the test-taker sees it — never the answer. */
export const pathQuestionSchema = z.object({
  key: z.string(),
  skill: z.string(),
  text: z.string(),
  prompt: z.string(),
  options: z.array(z.string()).nullable().transform((value) => value ?? []),
  type: assessmentQuestionTypeSchema.optional(),
})
export type PathQuestion = z.infer<typeof pathQuestionSchema>

/** A language the learner studies, with a line about its running program. */
export const pathTeacherSchema = z.object({
  id: z.string(),
  language: z.string(),
  translationLanguage: z.string(),
  /** The learner chose to be explained to in the language they learn. */
  explainInTarget: z.boolean(),
  /** The language everything is explained in: their own, or the learned one. */
  explainLanguage: z.string(),
  createdAt: z.string(),
  path: z
    .object({
      id: z.string(),
      level: z.string(),
      topicsDone: z.number(),
      topicsTotal: z.number(),
    })
    .nullable(),
})
export type PathTeacher = z.infer<typeof pathTeacherSchema>

export const pathTestSchema = z.object({
  id: z.string(),
  kind: knownAssessmentValue(["placement", "final"] as const),
  language: z.string(),
  translationLanguage: z.string(),
  level: z.string(),
  levelReached: z.string(),
  passed: z.boolean(),
  status: legacyTestStatusSchema,
  questions: z.array(pathQuestionSchema),
  asked: z.number(),
  correct: z.number(),
  needed: z.number(),
  startLevel: z.string().optional(),
  createdAt: z.string(),
  completedAt: z.string().nullable(),
  assessment: assessmentProgressSchema.optional(),
})
export type PathTest = z.infer<typeof pathTestSchema>

/** One step of the program: 3 statuses, not started → in progress → completed. */
export const pathTopicSchema = z.object({
  id: z.string(),
  position: z.number(),
  skill: z.string(),
  title: z.string(),
  goal: z.string(),
  unit: z.string(),
  theory: z.string(),
  vocabulary: z.array(z.object({ word: z.string(), translation: z.string() })),
  status: z.enum(["not_started", "in_progress", "completed"]),
  completedAt: z.string().nullable(),
  /**
   * What the topic's current exercise set holds and how much of it is answered
   * right. A set that is not written yet is 0 of 0, and so is a topic read
   * where counts are not asked for.
   */
  exercises: z
    .object({ total: z.number(), done: z.number() })
    .default({ total: 0, done: 0 }),
})
export type PathTopic = z.infer<typeof pathTopicSchema>

export const pathSchema = z.object({
  id: z.string(),
  language: z.string(),
  translationLanguage: z.string(),
  explainLanguage: z.string(),
  level: z.string(),
  summary: z.string(),
  status: z.enum(["active", "finished", "abandoned"]),
  source: z.string(),
  preferences: z
    .object({
      interests: z.string().optional(),
      variant: z.string().optional(),
      goal: z.string().optional(),
      hoursPerWeek: z.number().optional(),
    })
    .default({}),
  /** The time the learner means to study each week, in minutes; 0 when they gave none. */
  weeklyGoalMinutes: z.number().default(0),
  topics: z.array(pathTopicSchema),
  createdAt: z.string(),
  archivedAt: z.string().nullable(),
})
export type Path = z.infer<typeof pathSchema>

/** The building of a program: it runs in the background on the learner's agent. */
export const pathJobSchema = z.object({
  id: z.string(),
  testId: z.string(),
  status: z.enum(["queued", "running", "done", "failed"]),
  error: z.string(),
  path: pathSchema.nullable(),
})
export type PathJob = z.infer<typeof pathJobSchema>

/** One guided exercise, including the rule and answer available before trying. */
export const pathExerciseSchema = z.object({
  id: z.string(),
  position: z.number(),
  kind: z.enum(["choice", "fill", "translate", "write", "listen", "speak", "order", "cloze", "read"]),
  text: z.string(),
  prompt: z.string(),
  options: z.array(z.string()),
  answer: z.string(),
  rule: z.string(),
})
export type PathExercise = z.infer<typeof pathExerciseSchema>

export const pathAttemptSchema = z.object({
  id: z.string(),
  exerciseId: z.string(),
  answer: z.string(),
  correct: z.boolean(),
  /** What a native speaker would find wrong in a text of the learner's own; 0 for any other answer. */
  mistakes: z.number().default(0),
  feedback: z.string(),
  createdAt: z.string(),
})
export type PathAttempt = z.infer<typeof pathAttemptSchema>

/** A rule of the rule book in a list or as a reference. */
export const pathRuleRefSchema = z.object({
  id: z.string(),
  level: z.string(),
  title: z.string(),
  unit: z.string(),
})
export type PathRuleRef = z.infer<typeof pathRuleRefSchema>

/** One rule: how it is built, examples, typical mistakes and references. */
export const pathRuleSchema = pathRuleRefSchema.extend({
  goal: z.string(),
  theory: z.string(),
  forms: z.array(z.string()),
  examples: z.array(z.object({ text: z.string(), translation: z.string() })),
  mistakes: z.array(z.object({ wrong: z.string(), right: z.string(), note: z.string() })),
  related: z.array(pathRuleRefSchema),
})
export type PathRule = z.infer<typeof pathRuleSchema>

/** A sentence the learner's agent wrote to show a rule. */
export const practiceExampleSchema = z.object({
  id: z.string(),
  text: z.string(),
  translation: z.string(),
})
export type PracticeExample = z.infer<typeof practiceExampleSchema>

/** The kinds of drill, after English Grammar in Use. */
export const practiceKinds = ["form", "choose", "correct", "make"] as const
export type PracticeKind = (typeof practiceKinds)[number]

/** One line of a drill, without its key: the key comes with a check. */
export const practiceItemSchema = z.object({
  id: z.string(),
  text: z.string(),
  hint: z.string(),
  options: z.array(z.string()),
})
export type PracticeItem = z.infer<typeof practiceItemSchema>

export const practiceBlockSchema = z.object({
  id: z.string(),
  kind: z.enum(practiceKinds),
  instruction: z.string(),
  items: z.array(practiceItemSchema),
})
export type PracticeBlock = z.infer<typeof practiceBlockSchema>

/** What the learner has on a rule right now: it goes when they leave its page. */
export const practiceSchema = z.object({
  examples: z.array(practiceExampleSchema),
  blocks: z.array(practiceBlockSchema),
})
export type Practice = z.infer<typeof practiceSchema>

/** The verdict on a line: whether the answer was right, and the key with its reason. */
export const practiceCheckSchema = z.object({
  correct: z.boolean(),
  key: z.string(),
  note: z.string(),
})
export type PracticeCheck = z.infer<typeof practiceCheckSchema>

export const pathTopicDetailSchema = z.object({
  path: pathSchema,
  topic: pathTopicSchema,
  exercises: z.array(pathExerciseSchema),
  attempts: z.array(pathAttemptSchema),
  rule: pathRuleSchema.nullish(),
})
export type PathTopicDetail = z.infer<typeof pathTopicDetailSchema>

/**
 * A timed lesson of the learner: one sitting across the topics of the program.
 * The clock is the server's: count down to endsAt.
 */
export const pathLessonSchema = z.object({
  id: z.string(),
  status: z.enum(["active", "finished"]),
  startedAt: z.string(),
  endsAt: z.string(),
  finishedAt: z.string().nullable(),
  pausedAt: z.string().nullable(),
  pausedSeconds: z.number(),
  pauseCount: z.number(),
  attempts: z.number(),
  correct: z.number(),
})
export type PathLesson = z.infer<typeof pathLessonSchema>

/** The time studied in lessons, in seconds: today, this week (from Monday), this month. */
export const lessonTotalsSchema = z.object({
  today: z.number(),
  week: z.number(),
  month: z.number(),
})
export type LessonTotals = z.infer<typeof lessonTotalsSchema>

/**
 * One thing to do now, from the learning loop: the review of an item that is
 * due, or the practice of the topic being worked on. A review's exercise comes
 * without its key and its rule.
 */
export const loopActivitySchema = z.object({
  id: z.string(),
  type: z.enum(["review", "practice", "learn", "apply", "assess"]),
  status: z.enum(["open", "completed", "skipped"]),
  reason: z.string(),
  title: z.string(),
  goal: z.string(),
  item: z
    .object({ id: z.string(), key: z.string(), level: z.string(), skill: z.string() })
    .nullable(),
  topic: z.object({ id: z.string(), title: z.string() }).nullable(),
  /** The item's knowledge state: learning, practiced or mastered; empty when it has none. */
  state: z.string(),
  /** Learnt once and then forgotten: it is back in learning. */
  lapsed: z.boolean(),
  dueAt: z.string().nullable(),
  exercise: z
    .object({
      id: z.string(),
      kind: z.string(),
      text: z.string(),
      prompt: z.string(),
      options: z.array(z.string()),
    })
    .nullable(),
  createdAt: z.string(),
})
export type LoopActivity = z.infer<typeof loopActivitySchema>

/** The learning loop in numbers: what is known, what is due, how much evidence there is. */
export const loopDashboardSchema = z.object({
  language: z.string(),
  teacherId: z.string(),
  items: z.object({
    tracked: z.number(),
    learning: z.number(),
    practiced: z.number(),
    mastered: z.number(),
    lapsed: z.number(),
  }),
  reviews: z.object({
    due: z.number(),
    overdue: z.number(),
    upcoming: z.number(),
    nextDueAt: z.string().nullable(),
  }),
  evidence: z.object({ total: z.number(), last7Days: z.number() }),
  activities: z.array(loopActivitySchema),
})
export type LoopDashboard = z.infer<typeof loopDashboardSchema>

/** The survey answered before the program is built; every part is optional. */
export interface Preferences {
  interests?: string
  variant?: string
  goal?: string
  /** The hours a week the learner can study; the week's scale counts towards it. */
  hoursPerWeek?: number
}
