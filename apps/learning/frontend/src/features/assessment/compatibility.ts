import type { PathTest } from "@/features/path/schemas"

import { UNSUPPORTED_ASSESSMENT_VALUE } from "./schemas"

/** A valid response can still describe a workflow this client cannot run. */
export function isUnsupportedAssessment(test: PathTest): boolean {
  if (
    test.kind === UNSUPPORTED_ASSESSMENT_VALUE ||
    test.status === UNSUPPORTED_ASSESSMENT_VALUE ||
    test.questions.some((question) => question.type === UNSUPPORTED_ASSESSMENT_VALUE)
  ) return true

  const assessment = test.assessment
  if (!assessment) return false // Historical, non-assessment placement/final tests.
  if (assessment.type !== "quick_screening" || assessment.status === UNSUPPORTED_ASSESSMENT_VALUE) return true

  // This client implements exactly one independent grammar section, including
  // historical Quick responses that predate sections and question type metadata.
  return (
    test.questions.some((question) => question.skill !== "grammar") ||
    (assessment.sections?.length ?? 0) > 1 ||
    !!assessment.sections?.some((section) =>
      section.skill !== "grammar" || section.status === UNSUPPORTED_ASSESSMENT_VALUE ||
      section.result?.status === UNSUPPORTED_ASSESSMENT_VALUE,
    ) ||
    (assessment.result?.sections?.length ?? 0) > 1 ||
    !!assessment.result?.sections?.some((section) => section.skill !== "grammar" || section.status === UNSUPPORTED_ASSESSMENT_VALUE)
  )
}
