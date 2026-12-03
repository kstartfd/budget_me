import { z } from "zod"

// Only nonempty strings are eligible for forward compatibility. Missing values
// and values of the wrong type remain validation errors.
export const UNSUPPORTED_ASSESSMENT_VALUE = "__unsupported__" as const

export function knownAssessmentValue<const T extends readonly string[]>(values: T) {
  return z.string().refine((value) => value.trim().length > 0).transform((value) =>
    (values as readonly string[]).includes(value) ? (value as T[number]) : UNSUPPORTED_ASSESSMENT_VALUE,
  )
}

const lifecycleValues = [
  "created", "in_progress", "paused", "evaluating", "completed", "partial", "failed", "cancelled",
] as const

export const assessmentLifecycleSchema = knownAssessmentValue(lifecycleValues)
export const legacyTestStatusSchema = knownAssessmentValue(["in_progress", "done"] as const)

const rangeSchema = z.object({
  lower: z.string(),
  upper: z.string(),
  boundary: z.string(),
})

const knowledgeSchema = z.object({
  knowledgeItemKey: z.string(),
  category: z.string(),
  learningObjective: z.string(),
  status: z.enum([
    "demonstrated",
    "needs_practice",
    "needs_more_evidence",
    "not_assessed",
  ]),
  gapSupport: z.string().optional(),
  evidenceIds: z.array(z.string()),
})

const resultSchema = z.object({
  difficultyRange: rangeSchema.nullable(),
  evidenceSufficiency: z.enum([
    "insufficient",
    "preliminary",
    "sufficient_for_screening",
  ]),
  conflictingEvidence: z.boolean(),
  skillEstimates: z.array(
    z.object({
      skill: z.string(),
      difficultyRange: rangeSchema.nullable(),
      usableEvidence: z.number(),
    }),
  ),
  sections: z
    .array(
      z.object({
        skill: z.string(),
        status: knownAssessmentValue(["completed", "partial", "failed", "cancelled"] as const),
        stopReason: z.string(),
        evidenceSufficiency: z.string(),
        difficultyRange: rangeSchema.nullable(),
        usableEvidence: z.number(),
        evidenceIds: z.array(z.string()),
      }),
    )
    .optional(),
  unassessedSkills: z.array(z.string()),
  knowledgeOutcomes: z.array(knowledgeSchema),
  demonstratedStrengths: z.array(knowledgeSchema),
  knowledgeGaps: z.array(knowledgeSchema),
  recommendedKnowledgeChecks: z.array(knowledgeSchema),
  recommendedLearningObjectives: z.array(knowledgeSchema),
})

const progressFields = {
  status: assessmentLifecycleSchema,
  learnerProfileId: z.string(),
  answered: z.number(),
  maxQuestions: z.number(),
  stopReason: z.string().optional(),
  // Older servers do not return section storage; the legacy fields remain valid.
  sections: z.array(z.object({
    id: z.string(),
    skill: z.string(),
    position: z.number(),
    status: assessmentLifecycleSchema,
    currentBand: z.string(),
    batch: z.number(),
    answered: z.number(),
    maxQuestions: z.number(),
    stopReason: z.string().optional(),
    // Historical section results may omit this object or its status.
    result: z.object({
      status: knownAssessmentValue(["completed", "partial", "failed", "cancelled"] as const).optional(),
    }).nullish(),
  })).optional(),
}

const quickProgressSchema = z.object({
  ...progressFields,
  type: z.literal("quick_screening"),
  result: resultSchema.nullish(),
})

// Future modes can have a different result shape. Validate the shared fields
// and object type, then discard the result: this client must not act on it.
const unsupportedProgressSchema = z.object({
  ...progressFields,
  type: z.string().refine((value) => value.trim().length > 0 && value !== "quick_screening")
    .transform(() => UNSUPPORTED_ASSESSMENT_VALUE),
  result: z.record(z.unknown()).nullish().transform(() => undefined),
})

export const assessmentProgressSchema = z.union([quickProgressSchema, unsupportedProgressSchema])

export const assessmentQuestionTypeSchema = knownAssessmentValue([
  "multiple_choice",
  "open_gap_fill",
  "error_correction",
  "sentence_transformation",
  "vocabulary_in_context",
  "reading_comprehension",
] as const)

export type AssessmentResult = z.infer<typeof resultSchema>
export type AssessmentRange = z.infer<typeof rangeSchema>
export type KnowledgeOutcome = z.infer<typeof knowledgeSchema>
