package learningpath

import (
	"context"
	"encoding/json"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"learning_app/backend/internal/clock"
	"learning_app/backend/internal/learningkb"
	"learning_app/backend/internal/learningpath/assessment"
	"learning_app/backend/internal/learningpath/commands"
	"learning_app/backend/internal/learningpath/placement"
	"learning_app/backend/internal/testdb"
)

func vocabularyDTOFixture(status, suff string, usable int) commands.VocabularyProgress {
	created := time.Date(2026, 1, 1, 10, 0, 0, 0, time.UTC)
	completed := created.Add(5 * time.Minute)
	id := uuid.MustParse("10000000-0000-4000-8000-000000000001")
	profile := uuid.MustParse("30000000-0000-4000-8000-000000000001")
	p := commands.VocabularyProgress{ID: id, SectionID: uuid.MustParse("20000000-0000-4000-8000-000000000001"),
		LearnerProfileID: profile, Language: "en", TranslationLanguage: "ru", CurrentBand: "A1", StartBand: "A1",
		BlueprintVersion: assessment.VocabularyBlueprintVersion, Batch: 1, Answered: 2, Skipped: 0, Issued: 6, MaxQuestions: 30,
		Needed: 6, CreatedAt: created, Status: status}
	if status == assessment.Completed || status == assessment.Partial || status == assessment.Failed || status == assessment.Cancelled {
		p.CompletedAt = &completed
		reason := "learner_stopped"
		if status == assessment.Completed {
			reason = "difficulty_boundary"
		}
		r := assessment.Result{AssessmentID: id.String(), LearnerProfileID: profile.String(), AssessmentType: assessment.SkillAssessment,
			BlueprintVersion: assessment.VocabularyBlueprintVersion, StopReason: reason, EvidenceSufficiency: suff,
			Sections: []assessment.SectionResult{{Skill: "vocabulary", Status: status, StopReason: reason, EvidenceSufficiency: suff, UsableEvidence: usable}}}
		if usable > 0 {
			r.SkillEstimates = []assessment.SkillEstimate{{Skill: "vocabulary", UsableEvidence: usable}}
		}
		p.Result = &commands.VocabularyResult{Result: r, Answered: p.Answered, Skipped: p.Skipped, Issued: p.Issued}
	}
	return p
}

func vocabularyDTOQuestion() *commands.VocabularyQuestion {
	return &commands.VocabularyQuestion{ID: "40000000-0000-4000-8000-000000000001", Version: "50000000-0000-4000-8000-000000000001",
		Format: assessment.MultipleChoice, Prompt: "Choose the matching word", Options: []string{"alpha", "beta", "gamma", "delta"}}
}

func TestVocabularyDTOProgressActionsAndTerminalPartial(t *testing.T) {
	p := vocabularyDTOFixture(assessment.InProgress, "", 0)
	p.Skipped = 1
	p.Question = vocabularyDTOQuestion()
	got, err := vocabularyAssessmentDTO(p)
	if err != nil {
		t.Fatal(err)
	}
	if got.Status != "in_progress" || got.Assessment.Status != assessment.InProgress || got.Assessment.Answered != 2 || got.Assessment.Skipped != 1 || got.Assessment.Issued != 6 || got.Assessment.MaxQuestions != 30 || got.Asked != 2 || got.Needed != 6 {
		t.Fatalf("wrong progress: %+v", got)
	}
	if len(got.Questions) != 1 || got.Questions[0].Key != p.Question.ID || got.Questions[0].Version != p.Question.Version || !reflect.DeepEqual(got.Questions[0].Options, p.Question.Options) {
		t.Fatalf("wrong issued question: %+v", got.Questions)
	}
	if !slices.Equal(got.Assessment.AvailableActions, []string{"view_progress", "pause", "answer", "skip"}) {
		t.Fatalf("active actions: %v", got.Assessment.AvailableActions)
	}
	p.Question.Options[0] = "mutated"
	if got.Questions[0].Options[0] != "alpha" {
		t.Fatal("response aliases mutable question options")
	}

	p.Status = assessment.Paused
	// Even an inconsistent internal value must not expose a question or result on pause.
	fake := vocabularyDTOFixture(assessment.Partial, "insufficient", 0)
	p.Result = fake.Result
	paused, err := vocabularyAssessmentDTO(p)
	if err != nil {
		t.Fatal(err)
	}
	if paused.Status != "in_progress" || paused.Assessment.Result != nil || len(paused.Questions) != 0 || !slices.Equal(paused.Assessment.AvailableActions, []string{"view_progress", "resume"}) {
		t.Fatalf("pause: %+v", paused)
	}
	p.Status, p.Question, p.Result = assessment.InProgress, nil, nil
	pending, err := vocabularyAssessmentDTO(p)
	if err != nil || !slices.Equal(pending.Assessment.AvailableActions, []string{"view_progress", "pause"}) {
		t.Fatalf("pending: %+v %v", pending, err)
	}

	partial := vocabularyDTOFixture(assessment.Partial, "insufficient", 0)
	partial.Skipped = 2
	partial.Result.Skipped = 2
	ended, err := vocabularyAssessmentDTO(partial)
	if err != nil {
		t.Fatal(err)
	}
	if ended.Status != "done" || ended.Assessment.Status != assessment.Partial || len(ended.Questions) != 0 || ended.LevelReached != "" || ended.Passed || ended.Correct != 0 ||
		ended.Assessment.Result == nil || ended.Assessment.Result.DifficultyRange != nil || !slices.Equal(ended.Assessment.AvailableActions, []string{"view_result"}) {
		t.Fatalf("partial: %+v", ended)
	}
	if !slices.Contains(ended.Assessment.Result.UnassessedSkills, "vocabulary") || ended.Assessment.Result.Sections[0].UsableEvidence != 0 {
		t.Fatal("skipped vocabulary was treated as assessed")
	}
}

func TestVocabularyDTODifficultyRangeAtEveryLevel(t *testing.T) {
	supported := &assessment.DifficultyRange{Lower: placement.A1, Upper: placement.A2, Boundary: "bracketed"}
	tests := []struct {
		name, status, suff                   string
		conflict, mismatch, invalid, missing bool
		usable                               int
		wantRange                            bool
	}{
		{"supported", assessment.Completed, "sufficient_for_screening", false, false, false, false, 12, true},
		{"preliminary candidate", assessment.Partial, "preliminary", false, false, false, false, 2, false},
		{"conflicting", assessment.Completed, "sufficient_for_screening", true, false, false, false, 12, false},
		{"different nested range", assessment.Completed, "sufficient_for_screening", false, true, false, false, 12, false},
		{"invalid bounds", assessment.Completed, "sufficient_for_screening", false, false, true, false, 12, false},
		{"missing nested range", assessment.Completed, "sufficient_for_screening", false, false, false, true, 12, false},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			p := vocabularyDTOFixture(tc.status, tc.suff, tc.usable)
			if tc.usable == 12 {
				p.Answered, p.Issued, p.Result.Answered, p.Result.Issued = 12, 12, 12, 12
			}
			r := *supported
			if tc.invalid {
				r.Lower, r.Upper = placement.B2, placement.A1
			}
			p.Result.DifficultyRange = &r
			p.Result.Sections[0].DifficultyRange = &r
			p.Result.SkillEstimates[0].DifficultyRange = &r
			p.Result.ConflictingEvidence = tc.conflict
			if tc.mismatch {
				p.Result.SkillEstimates[0].DifficultyRange = &assessment.DifficultyRange{Lower: placement.A1, Upper: placement.A1, Boundary: "floor"}
			}
			if tc.missing {
				p.Result.Sections[0].DifficultyRange = nil
			}
			dto, err := vocabularyAssessmentDTO(p)
			if err != nil {
				t.Fatal(err)
			}
			if dto.LevelReached != "" || dto.Passed || dto.Correct != 0 {
				t.Fatal("legacy planning fields were exposed as vocabulary results")
			}
			result := dto.Assessment.Result
			if result == nil || len(result.SkillEstimates) != 1 || len(result.Sections) != 1 || dto.Assessment.Sections[0].Result == nil {
				t.Fatal("missing mapped result")
			}
			ranges := []*vocabularyRangeResponse{result.DifficultyRange, result.Sections[0].DifficultyRange, result.SkillEstimates[0].DifficultyRange, dto.Assessment.Sections[0].Result.DifficultyRange}
			for _, got := range ranges {
				if (got != nil) != tc.wantRange {
					t.Fatalf("range not consistently sanitized: %+v", ranges)
				}
				if got != nil && (got.Lower != "A1" || got.Upper != "A2" || got.Boundary != "bracketed") {
					t.Fatalf("wrong range: %+v", got)
				}
			}
			if slices.Contains(result.UnassessedSkills, "vocabulary") {
				t.Fatal("usable evidence was marked unassessed")
			}
		})
	}
}

func TestVocabularyDTORangeBoundaryValidation(t *testing.T) {
	for _, tc := range []struct {
		name     string
		rangeVal assessment.DifficultyRange
		valid    bool
	}{
		{"floor", assessment.DifficultyRange{Lower: placement.A1, Upper: placement.A1, Boundary: "floor"}, true},
		{"ceiling", assessment.DifficultyRange{Lower: placement.B2, Upper: placement.B2, Boundary: "ceiling"}, true},
		{"nonadjacent bracket", assessment.DifficultyRange{Lower: placement.A1, Upper: placement.B1, Boundary: "bracketed"}, false},
		{"incorrect floor", assessment.DifficultyRange{Lower: placement.A2, Upper: placement.A2, Boundary: "floor"}, false},
		{"unsupported band", assessment.DifficultyRange{Lower: placement.B2, Upper: placement.C1, Boundary: "bracketed"}, false},
		{"unknown boundary", assessment.DifficultyRange{Lower: placement.A1, Upper: placement.A2, Boundary: "private-marker"}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := vocabularyPublicRange(&tc.rangeVal); (got != nil) != tc.valid {
				t.Fatalf("range = %+v, want valid=%v", got, tc.valid)
			}
		})
	}
}

func TestVocabularyDTOWhitelistsNestedFields(t *testing.T) {
	p := vocabularyDTOFixture(assessment.Partial, "preliminary", 2)
	private := "PRIVATE_LEXEME_MARKER"
	p.Result.AssessmentID = private
	p.Result.LearnerProfileID = private
	p.Result.BlueprintVersion = private
	p.Result.StopReason = private
	p.Result.Sections[0].StopReason = private
	p.Result.EvidenceIDs = []string{private}
	p.Result.KnowledgeOutcomes = []assessment.KnowledgeOutcome{{ItemKey: private, Category: private, Objective: private, Status: private, EvidenceIDs: []string{private}}}
	p.Result.DemonstratedStrengths = p.Result.KnowledgeOutcomes
	p.Result.KnowledgeGaps = p.Result.KnowledgeOutcomes
	p.Result.RecommendedKnowledgeChecks = p.Result.KnowledgeOutcomes
	p.Result.RecommendedLearningObjectives = p.Result.KnowledgeOutcomes
	p.Result.Sections[0].EvidenceIDs = []string{private}
	p.Result.Sections[0].ProbeResults = []assessment.ProbeResult{{Mode: private, Usable: 2, Correct: 2}}
	p.Result.UnassessedSkills = []string{private}
	p.Result.SkillEstimates = append(p.Result.SkillEstimates, assessment.SkillEstimate{Skill: private, UsableEvidence: 2})
	dto, err := vocabularyAssessmentDTO(p)
	if err != nil {
		t.Fatal(err)
	}
	encoded, err := json.Marshal(dto)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(encoded), private) {
		t.Fatalf("private nested value escaped: %s", encoded)
	}
	if dto.Assessment.StopReason != "unknown" || dto.Assessment.Result.StopReason != "unknown" || dto.Assessment.Sections[0].Result.StopReason != "unknown" {
		t.Fatal("an unrecognized stop reason was not safely mapped at every level")
	}
	var tree map[string]any
	if err := json.Unmarshal(encoded, &tree); err != nil {
		t.Fatal(err)
	}
	if tree["correct"] != float64(0) || tree["levelReached"] != "" {
		t.Fatalf("legacy fields became scores: %s", encoded)
	}
	delete(tree, "correct") // the only allowed correctness field is the constant legacy placeholder
	forbidden := map[string]bool{"correct": true, "answer": true, "answers": true, "partialAnswers": true, "gradingKey": true,
		"knowledgeItemKey": true, "learningObjective": true, "category": true, "evidenceIds": true, "knowledgeOutcomes": true,
		"demonstratedStrengths": true, "knowledgeGaps": true, "recommendedKnowledgeChecks": true, "recommendedLearningObjectives": true,
		"probeResults": true, "bank": true, "snapshot": true, "items": true}
	var walk func(any)
	walk = func(v any) {
		switch v := v.(type) {
		case map[string]any:
			for k, item := range v {
				if forbidden[k] {
					t.Errorf("private field %s in %s", k, encoded)
				}
				walk(item)
			}
		case []any:
			for _, item := range v {
				walk(item)
			}
		}
	}
	walk(tree)
	// Raw progress is an internal object and must not accidentally serialize its result either.
	raw, err := json.Marshal(p)
	if err != nil || strings.Contains(string(raw), private) || strings.Contains(string(raw), `"result"`) {
		t.Fatalf("raw progress leaked result: %s %v", raw, err)
	}
}

func assertVocabularyJSONFields(t *testing.T, value any, expected ...string) map[string]any {
	t.Helper()
	object, ok := value.(map[string]any)
	if !ok {
		t.Fatalf("expected an object, got %T", value)
	}
	keys := make([]string, 0, len(object))
	for key := range object {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	slices.Sort(expected)
	if !slices.Equal(keys, expected) {
		t.Fatalf("JSON fields = %v, want %v", keys, expected)
	}
	return object
}

func TestVocabularyDTOJSONContract(t *testing.T) {
	p := vocabularyDTOFixture(assessment.Partial, "preliminary", 2)
	dto, err := vocabularyAssessmentDTO(p)
	if err != nil {
		t.Fatal(err)
	}
	encoded, err := json.Marshal(dto)
	if err != nil {
		t.Fatal(err)
	}
	var tree any
	if err := json.Unmarshal(encoded, &tree); err != nil {
		t.Fatal(err)
	}
	top := assertVocabularyJSONFields(t, tree, "id", "kind", "language", "translationLanguage", "level", "startLevel",
		"levelReached", "passed", "status", "questions", "asked", "correct", "needed", "createdAt", "completedAt", "assessment")
	progress := assertVocabularyJSONFields(t, top["assessment"], "type", "status", "learnerProfileId", "batch", "answered",
		"skipped", "issued", "maxQuestions", "availableActions", "stopReason", "sections", "result")
	section := assertVocabularyJSONFields(t, progress["sections"].([]any)[0], "id", "skill", "position", "status", "currentBand",
		"batch", "answered", "skipped", "issued", "maxQuestions", "stopReason", "result")
	sectionFields := []string{"skill", "status", "stopReason", "evidenceSufficiency", "difficultyRange", "usableEvidence", "answered", "skipped", "issued"}
	assertVocabularyJSONFields(t, section["result"], sectionFields...)
	result := assertVocabularyJSONFields(t, progress["result"], "assessmentId", "learnerProfileId", "assessmentType", "blueprintVersion",
		"stopReason", "difficultyRange", "evidenceSufficiency", "conflictingEvidence", "skillEstimates", "sections", "unassessedSkills", "answered", "skipped", "issued")
	assertVocabularyJSONFields(t, result["sections"].([]any)[0], sectionFields...)
	assertVocabularyJSONFields(t, result["skillEstimates"].([]any)[0], "skill", "difficultyRange", "usableEvidence")

	p = vocabularyDTOFixture(assessment.InProgress, "", 0)
	p.Question = vocabularyDTOQuestion()
	active, err := vocabularyAssessmentDTO(p)
	if err != nil {
		t.Fatal(err)
	}
	encoded, err = json.Marshal(active)
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(encoded, &tree); err != nil {
		t.Fatal(err)
	}
	question := tree.(map[string]any)["questions"].([]any)[0]
	assertVocabularyJSONFields(t, question, "key", "version", "skill", "type", "text", "prompt", "options")
}

func TestVocabularyDTOActionsCoverOtherStates(t *testing.T) {
	for _, tc := range []struct {
		status       string
		hasResult    bool
		wantTerminal bool
		wantActions  []string
	}{
		{assessment.Created, false, false, []string{"view_progress"}},
		{assessment.Evaluating, false, false, []string{"view_progress"}},
		{assessment.Failed, false, true, []string{"view_progress"}},
		{assessment.Cancelled, true, true, []string{"view_progress", "view_result"}},
	} {
		t.Run(tc.status, func(t *testing.T) {
			terminal, actions, err := vocabularyActions(tc.status, true, tc.hasResult)
			if err != nil || terminal != tc.wantTerminal || !slices.Equal(actions, tc.wantActions) {
				t.Fatalf("actions = %v, terminal = %v, error = %v", actions, terminal, err)
			}
		})
	}
	if _, _, err := vocabularyActions("lexeme-family-mother", true, true); err == nil {
		t.Fatal("accepted an unknown assessment state")
	}
}

func TestVocabularyDTORejectsNonOpaqueQuestionIDs(t *testing.T) {
	for _, tc := range []struct{ name, id, version string }{
		{"lexical question key", "lexeme-family-mother", "50000000-0000-4000-8000-000000000001"},
		{"lexical version", "40000000-0000-4000-8000-000000000001", "mother"},
		{"nil UUID", "00000000-0000-0000-0000-000000000000", "50000000-0000-4000-8000-000000000001"},
		{"deterministic UUID", uuid.NewSHA1(uuid.NameSpaceURL, []byte("lexeme-family-mother")).String(), "50000000-0000-4000-8000-000000000001"},
		{"same ID and version", "40000000-0000-4000-8000-000000000001", "40000000-0000-4000-8000-000000000001"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			p := vocabularyDTOFixture(assessment.InProgress, "", 0)
			p.Question = vocabularyDTOQuestion()
			p.Question.ID, p.Question.Version = tc.id, tc.version
			if _, err := vocabularyAssessmentDTO(p); err == nil {
				t.Fatal("accepted non-opaque identifier")
			}
		})
	}
}

func TestVocabularyDTOPersistedPauseAndPartial(t *testing.T) {
	ctx := context.Background()
	pool, q := testdb.Pool(t)
	if _, err := learningkb.NewImporter(pool, clock.New()).ImportLexicon(ctx, "en", "ru"); err != nil {
		t.Fatal(err)
	}
	user := testdb.NewUser(t, pool, q, time.Now().UTC(), 1)
	store := commands.NewVocabularyAttemptStore(pool, clock.New())
	p, err := store.Start(ctx, user, "en", "ru")
	if err != nil {
		t.Fatal(err)
	}
	before, err := vocabularyAssessmentDTO(p)
	if err != nil || len(before.Questions) != 1 || before.Assessment.LearnerProfileID == "" {
		t.Fatalf("start DTO: %+v %v", before, err)
	}
	key, oldPrompt := p.Question.ID, p.Question.Prompt
	if _, err := pool.Exec(ctx, `UPDATE learning_path_test_questions SET prompt='PRIVATE_ANSWER_MARKER' WHERE test_id=$1 AND question_key=$2`, p.ID, key); err != nil {
		t.Fatal(err)
	}
	if _, err := store.Progress(ctx, user, p.ID); err == nil {
		t.Fatal("exposed a question modified outside its bank snapshot")
	}
	if _, err := pool.Exec(ctx, `UPDATE learning_path_test_questions SET prompt=$3 WHERE test_id=$1 AND question_key=$2`, p.ID, key, oldPrompt); err != nil {
		t.Fatal(err)
	}
	p, err = store.Submit(ctx, user, p.ID, key, "", true)
	if err != nil {
		t.Fatal(err)
	}
	next := p.Question.ID
	p, err = store.Action(ctx, user, p.ID, "pause")
	if err != nil {
		t.Fatal(err)
	}
	paused, err := vocabularyAssessmentDTO(p)
	if err != nil || paused.Assessment.Skipped != 1 || paused.Assessment.Answered != 1 || len(paused.Questions) != 0 || !slices.Contains(paused.Assessment.AvailableActions, "resume") {
		t.Fatalf("pause DTO: %+v %v", paused, err)
	}
	p, err = store.Action(ctx, user, p.ID, "resume")
	if err != nil {
		t.Fatal(err)
	}
	resumed, err := vocabularyAssessmentDTO(p)
	if err != nil || len(resumed.Questions) != 1 || resumed.Questions[0].Key != next ||
		resumed.Questions[0].Type != assessment.OpenGapFill || resumed.Questions[0].Options == nil || len(resumed.Questions[0].Options) != 0 {
		t.Fatalf("resume DTO: %+v %v", resumed, err)
	}
	p, err = store.Action(ctx, user, p.ID, "complete")
	if err != nil {
		t.Fatal(err)
	}
	final, err := vocabularyAssessmentDTO(p)
	if err != nil || final.LevelReached != "" || final.Assessment.Status != assessment.Partial || final.Assessment.Result == nil ||
		final.Assessment.Result.EvidenceSufficiency != "insufficient" || final.Assessment.Result.DifficultyRange != nil || slices.Contains(final.Assessment.AvailableActions, "resume") {
		t.Fatalf("partial DTO: %+v %v", final, err)
	}
	payload, err := json.Marshal(final)
	if err != nil || strings.Contains(string(payload), "lexeme-") || strings.Contains(string(payload), `"evidenceIds"`) {
		t.Fatalf("private data in final DTO: %s %v", payload, err)
	}
}
