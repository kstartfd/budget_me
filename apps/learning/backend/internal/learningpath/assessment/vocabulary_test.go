package assessment

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"

	"learning_app/backend/internal/learningpath/curriculum"
	"learning_app/backend/internal/learningpath/placement"
)

func vocabularyEngine(t *testing.T) SectionEngine {
	t.Helper()
	policy := VocabularyPolicy()
	mode, ok := VocabularyFoundationMode(policy)
	if !ok {
		t.Fatal("invalid internal vocabulary blueprint")
	}
	engine, err := NewVocabularySectionEngine(policy, mode, "en", "ru")
	if err != nil {
		t.Fatal(err)
	}
	return engine
}

func TestVocabularyEngineRejectsInvalidBlueprints(t *testing.T) {
	policy := VocabularyPolicy()
	mode, _ := VocabularyFoundationMode(policy)
	for _, tc := range []struct {
		name                  string
		policy                Policy
		mode                  ModeBlueprint
		language, explanation string
	}{
		{"wrong policy", QuickPolicy(), mode, "en", "ru"},
		{"wrong pair", policy, mode, "en", "en"},
		{"wrong mode", policy, ModeBlueprint{Type: QuickScreening, Version: mode.Version, Sections: mode.Sections}, "en", "ru"},
		{"recognition only", policy, ModeBlueprint{Type: SkillAssessment, Version: mode.Version, Sections: []SectionBlueprint{{Skill: VocabularySkill, Formats: []Format{MultipleChoice}, Evaluator: KeyedEvaluator, MinQuestions: policy.MinQuestions, MaxQuestions: policy.MaxQuestions}}}, "en", "ru"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := NewVocabularySectionEngine(tc.policy, tc.mode, tc.language, tc.explanation); err == nil {
				t.Fatal("accepted an invalid vocabulary configuration")
			}
		})
	}
}

func TestVocabularyBankReferencesLexicalSourcesAndKeys(t *testing.T) {
	engine := vocabularyEngine(t)
	lexemes, err := curriculum.Lexicon("en", "ru")
	if err != nil {
		t.Fatal(err)
	}
	if len(engine.bank) != 2*len(lexemes) || len(lexemes) != 12 {
		t.Fatalf("unexpected bank coverage: %d questions, %d senses", len(engine.bank), len(lexemes))
	}
	byKey := make(map[string]curriculum.Lexeme)
	for _, lexeme := range lexemes {
		byKey[lexeme.Key] = lexeme
	}
	formats := make(map[string]map[Format]bool)
	for _, question := range engine.bank {
		lexeme, found := byKey[question.ItemKey]
		if !found || question.Skill != placement.SkillVocabulary || question.Band != lexeme.Band ||
			question.Category != lexeme.Category || !strings.Contains(question.Objective, lexeme.Translation) {
			t.Fatalf("question has a wrong lexical objective: %+v", question.Target)
		}
		if err := engine.validateVocabularyQuestion(question); err != nil {
			t.Fatal(err)
		}
		if formats[question.ItemKey] == nil {
			formats[question.ItemKey] = map[Format]bool{}
		}
		if formats[question.ItemKey][question.Format] {
			t.Fatalf("duplicate format for %s", question.ItemKey)
		}
		formats[question.ItemKey][question.Format] = true
		if question.Format == MultipleChoice {
			if len(question.Options) != 4 || !slices.Equal(question.Answers, []string{lexeme.Word}) {
				t.Fatalf("invalid choice key: %+v", question)
			}
			for _, option := range question.Options {
				if option != lexeme.Word && slices.Contains(lexeme.Accepted, option) {
					t.Fatalf("a valid form was used as distractor: %s", option)
				}
			}
		} else if question.Format != OpenGapFill || !slices.Equal(question.Answers, lexeme.Accepted) {
			t.Fatalf("invalid recall key: %+v", question)
		}
	}
	for key, kinds := range formats {
		if len(kinds) != 2 || !kinds[MultipleChoice] || !kinds[OpenGapFill] {
			t.Fatalf("missing probe family for %s: %v", key, kinds)
		}
	}
	if _, err := VocabularyBank("es", "ru"); err == nil {
		t.Fatal("unsupported pair accepted")
	}
}

func TestVocabularyEvaluatorRejectsSemanticAndKeyChanges(t *testing.T) {
	engine := vocabularyEngine(t)
	choice, recall := engine.bank[0], engine.bank[1]
	for _, tc := range []struct {
		name    string
		q       Question
		answer  string
		skip    bool
		want    Outcome
		wantErr bool
	}{
		{"correct choice", choice, "mother", false, Correct, false},
		{"incorrect choice", choice, "father", false, Incorrect, false},
		{"invalid option", choice, "invented", false, "", true},
		{"recall canonical", recall, " MOTHER ", false, Correct, false},
		{"recall accepted variant", recall, "Mom", false, Correct, false},
		{"recall wrong", recall, "father", false, Incorrect, false},
		{"explicit skip", recall, "", true, Skipped, false},
		{"empty answer", recall, "  ", false, Skipped, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got, err := engine.Evaluate(tc.q, tc.answer, tc.skip)
			if (err != nil) != tc.wantErr || got != tc.want {
				t.Fatalf("got %s, %v; want %s, error=%v", got, err, tc.want, tc.wantErr)
			}
		})
	}
	for _, tc := range []struct {
		name string
		edit func(*Question)
	}{
		{"changed sense", func(q *Question) { q.ItemKey = "lexeme-family-father" }},
		{"grammar skill", func(q *Question) { q.Skill = placement.SkillGrammar }},
		{"changed band", func(q *Question) { q.Band = placement.B1 }},
		{"changed clue", func(q *Question) { q.Prompt = strings.Replace(q.Prompt, "мама", "папа", 1) }},
		{"wrong key in options", func(q *Question) { q.Answers = []string{"father"} }},
		{"changed distractor", func(q *Question) { q.Options[1] = "milk" }},
		{"invented alternative", func(q *Question) { q.Answers = append(q.Answers, "mama") }},
		{"unreviewed origin", func(q *Question) { q.Origin = "ai" }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			q := cloneQuestion(choice)
			if tc.name == "invented alternative" {
				q = cloneQuestion(recall)
			}
			tc.edit(&q)
			if got, err := engine.Evaluate(q, "mother", false); err == nil || got != EvaluationUnavailable {
				t.Fatalf("accepted modified lexical question: %s, %v", got, err)
			}
		})
	}
	reordered := cloneQuestion(choice)
	slices.Reverse(reordered.Options)
	if got, err := engine.Evaluate(reordered, "mother", false); got != Correct || err != nil {
		t.Fatalf("option reordering should be allowed: %s %v", got, err)
	}
}

func TestVocabularyIssueBalancesFormatsAndAvoidsExposure(t *testing.T) {
	engine := vocabularyEngine(t)
	seen, counts := map[string]bool{}, map[string]int{}
	writer := testWriter(func(context.Context, GenerationRequest) ([]Question, error) {
		t.Fatal("vocabulary foundation must not generate unreviewed content")
		return nil, nil
	})
	first, err := engine.Issue(context.Background(), "en", placement.A1, 0, seen, counts, nil, writer)
	if err != nil || len(first) != 6 {
		t.Fatalf("first batch: %d, %v", len(first), err)
	}
	categories, formats, keys := map[string]int{}, map[Format]int{}, map[string]bool{}
	for _, q := range first {
		if keys[q.ItemKey] || !seen[q.Fingerprint()] {
			t.Fatalf("duplicate or unrecorded exposure: %+v", q.Target)
		}
		if _, err := engine.Evaluate(q, q.Answers[0], false); err != nil {
			t.Fatalf("shuffled question no longer valid: %v", err)
		}
		keys[q.ItemKey] = true
		counts[q.ItemKey]++
		categories[q.Category]++
		formats[q.Format]++
	}
	if len(categories) != 3 || formats[MultipleChoice] != 3 || formats[OpenGapFill] != 3 {
		t.Fatalf("unbalanced batch: categories=%v formats=%v", categories, formats)
	}
	second, err := engine.Issue(context.Background(), "en", placement.A1, 6, seen, counts, nil, nil)
	if err != nil || len(second) != 6 {
		t.Fatalf("second batch: %d %v", len(second), err)
	}
	for _, q := range second {
		if keys[q.ItemKey] {
			t.Fatalf("reissued a previously exposed sense: %s", q.ItemKey)
		}
		keys[q.ItemKey] = true
	}
	before := len(seen)
	if _, err := engine.Issue(context.Background(), "en", placement.A1, 12, seen, counts, nil, nil); !errors.Is(err, ErrQuestionAllocation) || len(seen) != before {
		t.Fatalf("exhaustion mutated state or failed incorrectly: %v", err)
	}
	if _, err := engine.Issue(context.Background(), "en", placement.A2, 0, map[string]bool{}, nil, nil, nil); !errors.Is(err, ErrQuestionAllocation) {
		t.Fatalf("A2 has no reviewed bank: %v", err)
	}
	if _, err := engine.Issue(context.Background(), "es", placement.A1, 0, map[string]bool{}, nil, nil, nil); err == nil {
		t.Fatal("wrong language accepted")
	}
	// Prior exposure of either format excludes the same sense in both formats.
	prior := map[string]bool{engine.bank[0].Fingerprint(): true}
	if selected := vocabularySelect(engine.bank, placement.A1, 6, prior, nil); slices.ContainsFunc(selected, func(q Question) bool { return q.ItemKey == engine.bank[0].ItemKey }) {
		t.Fatal("recall reused a previously seen choice target")
	}
	// The caller cannot mutate the canonical bank through a returned question.
	first[0].Answers[0] = "changed"
	if err := engine.validateVocabularyQuestion(engine.bank[0]); err != nil {
		t.Fatalf("issued question mutated bank: %v", err)
	}
}

// Synthetic observations are fixtures for the policy only; no fixture is
// registered as content or persisted as a learner's assessment result.
func syntheticVocabularyEngine(t *testing.T) SectionEngine {
	t.Helper()
	e := vocabularyEngine(t)
	original := e.bank
	e.bank = nil
	for _, band := range []placement.Level{placement.A1, placement.A2, placement.B1, placement.B2} {
		for _, q := range original {
			q = cloneQuestion(q)
			q.ItemKey = string(band) + "-fixture-" + q.ItemKey
			q.Band = band
			e.bank = append(e.bank, q)
		}
	}
	return e
}

func vocabularyBatch(t *testing.T, e SectionEngine, band placement.Level, counts map[string]int, outcome Outcome) Batch {
	t.Helper()
	questions := vocabularySelect(e.bank, band, 6, nil, counts)
	if len(questions) != 6 {
		t.Fatalf("fixture has only %d questions at %s", len(questions), band)
	}
	batch := Batch{Band: band, Issued: 6}
	for _, q := range questions {
		counts[q.ItemKey]++
		batch.Observations = append(batch.Observations, Observation{Target: q.Target, Outcome: outcome, Origin: "curated", EvidenceID: fmt.Sprintf("fixture-%s-%d", band, len(counts))})
	}
	return batch
}

func TestVocabularyAdaptationBoundariesAndUncertainty(t *testing.T) {
	for _, tc := range []struct {
		name             string
		bands            []placement.Level
		outcomes         []Outcome
		boundary         string
		lower, upper     placement.Level
		enough, conflict bool
	}{
		{"bracket", []placement.Level{placement.A2, placement.B1}, []Outcome{Correct, Incorrect}, "bracketed", placement.A2, placement.B1, true, false},
		{"floor", []placement.Level{placement.A1, placement.A1}, []Outcome{Incorrect, Incorrect}, "floor", placement.A1, placement.A1, true, false},
		{"ceiling", []placement.Level{placement.B2, placement.B2}, []Outcome{Correct, Correct}, "ceiling", placement.B2, placement.B2, true, false},
		{"conflict", []placement.Level{placement.A2, placement.A1}, []Outcome{Correct, Incorrect}, "", "", "", false, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := syntheticVocabularyEngine(t)
			counts := map[string]int{}
			var batches []Batch
			for i, band := range tc.bands {
				batches = append(batches, vocabularyBatch(t, e, band, counts, tc.outcomes[i]))
			}
			d := e.Decide(tc.bands[len(tc.bands)-1], batches)
			if d.Enough != tc.enough || d.Conflict != tc.conflict {
				t.Fatalf("unexpected decision: %+v", d)
			}
			if tc.boundary == "" {
				if d.Range != nil {
					t.Fatalf("unexpected range: %+v", d.Range)
				}
			} else if d.Range == nil || d.Range.Boundary != tc.boundary || d.Range.Lower != tc.lower || d.Range.Upper != tc.upper {
				t.Fatalf("wrong range: %+v", d.Range)
			}
			if tc.enough {
				result, status, err := e.Result("en", batches, d)
				if err != nil || status != Completed || len(result.SkillEstimates) != 1 || result.SkillEstimates[0].Skill != "vocabulary" ||
					len(result.Sections) != 1 || result.Sections[0].UsableEvidence != 12 || len(result.Sections[0].ProbeResults) != 2 ||
					result.Sections[0].ProbeResults[0].Usable != 6 || result.Sections[0].ProbeResults[1].Usable != 6 ||
					!slices.Contains(result.UnassessedSkills, "grammar") || slices.Contains(result.UnassessedSkills, "vocabulary") {
					t.Fatalf("incorrect section result: %s %+v %v", status, result, err)
				}
			}
			if tc.conflict {
				result, status, err := e.Result("en", batches, d)
				if err != nil || status != Partial || !result.ConflictingEvidence || result.DifficultyRange != nil {
					t.Fatalf("conflicting evidence was hidden: %s %+v %v", status, result, err)
				}
				forged := d
				forged.Conflict = false
				if _, _, err := e.Result("en", batches, forged); err == nil {
					t.Fatal("result accepted a false absence of conflict")
				}
			}
		})
	}
}

func TestVocabularyAdaptationRequiresIndependentRecall(t *testing.T) {
	e := syntheticVocabularyEngine(t)
	batch := vocabularyBatch(t, e, placement.A2, map[string]int{}, Correct)
	if d := e.Decide(placement.A2, []Batch{batch}); d.Next != placement.B1 || d.Enough {
		t.Fatalf("one strong batch should advance but never complete: %+v", d)
	}
	for i := range batch.Observations {
		if batch.Observations[i].Format == OpenGapFill {
			batch.Observations[i].Assisted = true
		}
	}
	if d := e.Decide(placement.A2, []Batch{batch}); d.Next != placement.A2 || d.Enough || d.Range != nil {
		t.Fatalf("assisted recall must not move difficulty: %+v", d)
	}
	batch = vocabularyBatch(t, e, placement.A2, map[string]int{}, Correct)
	for i := range batch.Observations {
		if batch.Observations[i].Format == OpenGapFill {
			batch.Observations[i].Outcome = Incorrect
			break
		}
	}
	if d := e.Decide(placement.A2, []Batch{batch}); d.Next != placement.A2 {
		t.Fatalf("recognition must not outweigh an incorrect recall: %+v", d)
	}
	batch = vocabularyBatch(t, e, placement.A2, map[string]int{}, Correct)
	batch.Observations[1].Outcome = Skipped
	batch.Observations[3].Outcome = EvaluationUnavailable
	if d := e.Decide(placement.A2, []Batch{batch}); d.Next != placement.A2 {
		t.Fatalf("skips and unavailable outcomes moved difficulty: %+v", d)
	}
	batch = vocabularyBatch(t, e, placement.A2, map[string]int{}, Correct)
	batch.Observations = batch.Observations[:5]
	if d := e.Decide(placement.A2, []Batch{batch}); d.Next != placement.A2 || d.StopReason != "" {
		t.Fatalf("an unfinished batch moved or stopped assessment: %+v", d)
	}
}

func TestVocabularyWorkloadCapIsPartialWithoutBoundary(t *testing.T) {
	e := syntheticVocabularyEngine(t)
	e.policy.MaxQuestions = 12
	e.mode.Sections[0].MaxQuestions = 12
	counts := map[string]int{}
	batches := []Batch{
		vocabularyBatch(t, e, placement.A2, counts, Correct),
		vocabularyBatch(t, e, placement.A2, counts, Correct),
	}
	for i := range batches {
		for j := range batches[i].Observations {
			if j%2 == 0 {
				batches[i].Observations[j].Outcome = Incorrect
			}
		}
	}
	d := e.Decide(placement.A2, batches)
	result, status, err := e.Result("en", batches, d)
	if err != nil || d.StopReason != "max_questions" || d.Enough || d.Range != nil || status != Partial || result.Sections[0].DifficultyRange != nil {
		t.Fatalf("workload cap claimed a boundary: %+v %s %+v %v", d, status, result.Sections, err)
	}
}

func TestVocabularyEvidenceWeights(t *testing.T) {
	e := vocabularyEngine(t)
	choice := Observation{Target: e.bank[0].Target, Outcome: Correct, Origin: "curated"}
	recall := Observation{Target: e.bank[1].Target, Outcome: Correct, Origin: "curated"}
	if _, weight := choice.ScoreWeight(); choice.EvidenceMode() != "recognition" || weight != 0.4 {
		t.Fatalf("wrong recognition weight: %s %v", choice.EvidenceMode(), weight)
	}
	if _, weight := recall.ScoreWeight(); recall.EvidenceMode() != "recall" || weight != 1 {
		t.Fatalf("wrong independent recall weight: %s %v", recall.EvidenceMode(), weight)
	}
	for _, unusable := range []Observation{
		{Target: recall.Target, Outcome: Correct, Origin: "curated", Assisted: true},
		{Target: recall.Target, Outcome: Correct, Origin: "curated", Repeated: true},
		{Target: recall.Target, Outcome: Skipped, Origin: "curated"},
		{Target: recall.Target, Outcome: EvaluationUnavailable, Origin: "curated"},
	} {
		if _, weight := unusable.ScoreWeight(); weight != 0 {
			t.Fatalf("unusable observation has weight %v: %+v", weight, unusable)
		}
	}
}

func TestVocabularyResultsExcludeRepeatedAndUnknownEvidence(t *testing.T) {
	e := vocabularyEngine(t)
	batch := vocabularyBatch(t, e, placement.A1, map[string]int{}, Correct)
	repeated := batch.Observations[0]
	repeated.EvidenceID = "repeated"
	foreign := batch.Observations[1]
	foreign.ItemKey = "not-a-lexeme"
	foreign.EvidenceID = "foreign"
	batches := []Batch{batch, {Band: placement.A1, Issued: 2, Observations: []Observation{repeated, foreign}}}
	d := e.Decide(placement.A1, batches)
	result, status, err := e.Result("en", batches, d)
	if err != nil || status != Partial || result.Sections[0].UsableEvidence != 6 || result.DifficultyRange != nil ||
		result.Sections[0].ProbeResults[0].Usable != 3 || result.Sections[0].ProbeResults[1].Usable != 3 {
		t.Fatalf("repeated/foreign observations affected result: %s %+v %v", status, result, err)
	}
	if _, _, err := e.Result("en", batches, Decision{Enough: true, StopReason: "difficulty_boundary", Range: &DifficultyRange{placement.A1, placement.A1, "floor"}}); err == nil {
		t.Fatal("fabricated sufficient result was accepted")
	}
	if _, _, err := e.Result("es", batches, d); err == nil {
		t.Fatal("result accepted a different language")
	}
	emptyDecision := e.Decide(placement.A1, nil)
	emptyDecision.StopReason = "learner_stopped"
	empty, status, err := e.Result("en", nil, emptyDecision)
	if err != nil || status != Partial || len(empty.SkillEstimates) != 0 || !slices.Contains(empty.UnassessedSkills, "vocabulary") {
		t.Fatalf("empty evidence fabricated an estimate: %s %+v %v", status, empty, err)
	}
}

func TestVocabularyResultsRequireDistinctEvidenceIDs(t *testing.T) {
	e := vocabularyEngine(t)
	batch := vocabularyBatch(t, e, placement.A1, map[string]int{}, Correct)
	batch.Observations[1].EvidenceID = batch.Observations[0].EvidenceID
	batch.Observations[2].EvidenceID = ""
	d := e.Decide(placement.A1, []Batch{batch})
	result, status, err := e.Result("en", []Batch{batch}, d)
	if err != nil || status != Partial || result.Sections[0].UsableEvidence != 4 {
		t.Fatalf("missing or duplicated evidence counted: %s %+v %v", status, result, err)
	}
	if len(result.EvidenceIDs) != 4 || slices.Contains(result.EvidenceIDs, "") {
		t.Fatalf("invalid IDs appeared in result: %v", result.EvidenceIDs)
	}
	for i := range batch.Observations {
		batch.Observations[i].EvidenceID = ""
	}
	d = e.Decide(placement.A1, []Batch{batch})
	d.StopReason = "question_generation_unavailable"
	result, status, err = e.Result("en", []Batch{batch}, d)
	if err != nil || status != Failed || len(result.EvidenceIDs) != 0 || len(result.SkillEstimates) != 0 {
		t.Fatalf("missing evidence created a result: %s %+v %v", status, result, err)
	}
}

func TestVocabularyExhaustionAndGrammarCapabilityRegression(t *testing.T) {
	e := vocabularyEngine(t)
	batch := vocabularyBatch(t, e, placement.A1, map[string]int{}, Correct)
	d := e.Decide(placement.A1, []Batch{batch})
	if d.Next != placement.A2 || d.StopReason != "item_bank_exhausted" || d.Enough || d.Range != nil {
		t.Fatalf("unavailable A2 must produce a partial result: %+v", d)
	}
	result, status, err := e.Result("en", []Batch{batch}, d)
	if err != nil || status != Partial || result.Sections[0].StopReason != "item_bank_exhausted" {
		t.Fatalf("incorrect exhaustion result: %s %+v %v", status, result, err)
	}
	if _, ok := RuntimeMode(SkillAssessment, VocabularyPolicy()); ok {
		t.Fatal("internal vocabulary mode became available")
	}
	if _, ok := RuntimeMode(QuickScreening, VocabularyPolicy()); ok {
		t.Fatal("vocabulary policy became a grammar Quick policy")
	}
	for _, language := range []string{"en", "es"} {
		available := AvailableModes(language, QuickPolicy())
		if len(available) != 1 || !slices.Equal(available[0].Skills, []string{"grammar"}) {
			t.Fatalf("changed public capabilities: %+v", available)
		}
	}
	grammar := Summarize(QuickPolicy(), "en", nil, nil, Decision{StopReason: "learner_stopped"})
	encoded, err := json.Marshal(grammar)
	if err != nil || strings.Contains(string(encoded), "probeResults") || grammar.Sections[0].Skill != "grammar" {
		t.Fatalf("changed grammar result shape: %s %v", encoded, err)
	}
}
