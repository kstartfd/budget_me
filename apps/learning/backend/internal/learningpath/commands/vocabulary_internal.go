package commands

// This is an internal, unpublished persistence workflow. It is intentionally
// not registered in the HTTP server or advertised as an assessment capability.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"learning_app/backend/internal/apperr"
	"learning_app/backend/internal/clock"
	"learning_app/backend/internal/db"
	"learning_app/backend/internal/ids"
	"learning_app/backend/internal/learningpath/assessment"
	"learning_app/backend/internal/learningpath/curriculum"
	"learning_app/backend/internal/learningpath/placement"
)

// VocabularyAttemptStore is used only by backend tests and internal experiments.
// Callers must use an isolated database until the public lifecycle is designed.
type VocabularyAttemptStore struct {
	pool  *pgxpool.Pool
	clock clock.Clock
	bank  func(string, string) ([]assessment.Question, error)
}

// Frozen independently of the current embedded curriculum: changing the
// latter must not invalidate attempts already created with this source.
const vocabularySnapshotLexiconVersion = "lexicon-en-ru-v1"

func NewVocabularyAttemptStore(pool *pgxpool.Pool, clk clock.Clock) VocabularyAttemptStore {
	return VocabularyAttemptStore{pool: pool, clock: clk, bank: assessment.VocabularyBank}
}

type vocabularySnapshot struct {
	SchemaVersion    int                      `json:"schemaVersion"`
	BankVersion      string                   `json:"bankVersion"`
	EvaluatorVersion string                   `json:"evaluatorVersion"`
	LexiconVersion   string                   `json:"lexiconVersion"`
	Mode             assessment.ModeBlueprint `json:"mode"`
	Bank             []assessment.Question    `json:"bank"`
	Items            map[string]uuid.UUID     `json:"items"`
}

// VocabularyQuestion contains no answer key or correctness feedback.
type VocabularyQuestion struct {
	ID      string            `json:"id"`
	Version string            `json:"version"`
	Format  assessment.Format `json:"format"`
	Text    string            `json:"text"`
	Prompt  string            `json:"prompt"`
	Options []string          `json:"options"`
}

type VocabularyResult struct {
	assessment.Result
	Answered int `json:"answered"`
	Skipped  int `json:"skipped"`
	Issued   int `json:"issued"`
}

type VocabularyProgress struct {
	ID           uuid.UUID           `json:"id"`
	SectionID    uuid.UUID           `json:"sectionId"`
	Status       string              `json:"status"`
	Answered     int                 `json:"answered"`
	Skipped      int                 `json:"skipped"`
	Issued       int                 `json:"issued"`
	MaxQuestions int                 `json:"maxQuestions"`
	Question     *VocabularyQuestion `json:"question,omitempty"`
	// Result contains internal evidence and lexical mappings. It must only be
	// exposed through the explicit, sanitized transport DTO.
	Result              *VocabularyResult `json:"-"`
	LearnerProfileID    uuid.UUID         `json:"-"`
	Language            string            `json:"-"`
	TranslationLanguage string            `json:"-"`
	CurrentBand         string            `json:"-"`
	StartBand           string            `json:"-"`
	BlueprintVersion    string            `json:"-"`
	Batch               int32             `json:"-"`
	Needed              int               `json:"-"`
	CreatedAt           time.Time         `json:"-"`
	CompletedAt         *time.Time        `json:"-"`
}

// Start requires the 0040 import to exist and validates source provenance
// before recording an attempt. Repeated starts for a profile return its open
// attempt; they never replace the bank or policy captured by that attempt.
func (s VocabularyAttemptStore) Start(ctx context.Context, user uuid.UUID, language, explanation string) (VocabularyProgress, error) {
	policy := assessment.VocabularyPolicy()
	mode, ok := assessment.VocabularyFoundationMode(policy)
	if !ok {
		return VocabularyProgress{}, errors.New("invalid vocabulary policy")
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return VocabularyProgress{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := db.New(tx)
	profile, err := q.InsertLearningTeacher(ctx, db.InsertLearningTeacherParams{
		ID: ids.ToPg(ids.New()), UserID: ids.ToPg(user), Language: language,
		TranslationLanguage: explanation, CreatedAt: db.Time(s.clock.Now()),
	})
	if err != nil {
		return VocabularyProgress{}, err
	}
	if ExplainLanguage(profile) != explanation {
		return VocabularyProgress{}, errors.New("vocabulary explanation language does not match profile")
	}
	open, err := q.GetOpenAssessment(ctx, db.GetOpenAssessmentParams{
		UserID: ids.ToPg(user), AssessmentProfileID: profile.ID, AssessmentType: assessmentText(assessment.SkillAssessment),
	})
	if err == nil {
		state, err := s.load(ctx, tx, user, ids.FromPg(open.ID))
		if err != nil {
			return VocabularyProgress{}, err
		}
		progress, err := state.progress()
		if err != nil {
			return VocabularyProgress{}, err
		}
		if err = tx.Commit(ctx); err != nil {
			return VocabularyProgress{}, err
		}
		return progress, nil
	}
	if !db.IsNotFound(err) {
		return VocabularyProgress{}, err
	}
	if curriculum.LexiconVersion != vocabularySnapshotLexiconVersion {
		return VocabularyProgress{}, errors.New("unsupported vocabulary source version")
	}
	bank, err := s.bank(language, explanation)
	if err != nil {
		return VocabularyProgress{}, err
	}
	bankRevision := assessment.VocabularyBankRevision(bank)
	if _, err := assessment.NewVocabularySnapshotEngine(policy, mode, language, explanation,
		bankRevision, assessment.VocabularyEvaluatorVersion, bank); err != nil {
		return VocabularyProgress{}, err
	}
	lexemes, err := curriculum.Lexicon(language, explanation)
	if err != nil {
		return VocabularyProgress{}, err
	}
	itemIDs := make(map[string]uuid.UUID, len(lexemes))
	for _, lexeme := range lexemes {
		item, err := q.GetKBItemByKey(ctx, db.GetKBItemByKeyParams{Language: language, Key: lexeme.Key})
		if err != nil {
			return VocabularyProgress{}, fmt.Errorf("lexical identity %q is not imported: %w", lexeme.Key, err)
		}
		source, err := q.GetLexicalSource(ctx, db.GetLexicalSourceParams{ItemID: item.ID, ExplanationLanguage: explanation})
		if err != nil {
			return VocabularyProgress{}, fmt.Errorf("lexical source %q is not imported: %w", lexeme.Key, err)
		}
		if item.Kind != "lexeme" || item.Skill != "vocabulary" || item.CefrLevel != string(lexeme.Band) || item.Unit != lexeme.Category ||
			source.SourceTopicKey != lexeme.TopicID || source.SourceWord != lexeme.Word || source.SourceTranslation != lexeme.Translation ||
			source.SenseContext != lexeme.Context || source.LexiconVersion != curriculum.LexiconVersion {
			return VocabularyProgress{}, fmt.Errorf("lexical source %q does not match the bank", lexeme.Key)
		}
		itemIDs[lexeme.Key] = ids.FromPg(item.ID)
	}
	for _, question := range bank {
		if itemIDs[question.ItemKey] == uuid.Nil {
			return VocabularyProgress{}, fmt.Errorf("unimported vocabulary target %q", question.ItemKey)
		}
	}
	snapshot := vocabularySnapshot{SchemaVersion: 1, BankVersion: bankRevision,
		EvaluatorVersion: assessment.VocabularyEvaluatorVersion, LexiconVersion: vocabularySnapshotLexiconVersion,
		Mode: mode, Bank: bank, Items: itemIDs}
	policyJSON, err := json.Marshal(policy)
	if err != nil {
		return VocabularyProgress{}, err
	}
	snapshotJSON, err := json.Marshal(snapshot)
	if err != nil {
		return VocabularyProgress{}, err
	}
	now := db.Time(s.clock.Now())
	test, err := q.InsertAssessment(ctx, db.InsertAssessmentParams{
		ID: ids.ToPg(ids.New()), UserID: ids.ToPg(user), Language: language, TranslationLanguage: explanation,
		Level: policy.DefaultBand, CreatedAt: now, AssessmentProfileID: profile.ID,
		AssessmentType: assessmentText(assessment.SkillAssessment), AssessmentPolicy: policyJSON,
		AssessmentExplanationLanguage: assessmentText(explanation),
	})
	if err != nil {
		return VocabularyProgress{}, err
	}
	sectionID := ids.New()
	err = q.InsertVocabularyAssessmentSection(ctx, db.InsertVocabularyAssessmentSectionParams{
		ID: ids.ToPg(sectionID), TestID: test.ID, BlueprintVersion: assessmentText(policy.Version),
		PolicySnapshot: policyJSON, BlueprintSnapshot: snapshotJSON, CurrentBand: policy.DefaultBand, CreatedAt: now,
	})
	if err != nil {
		return VocabularyProgress{}, err
	}
	state, err := s.load(ctx, tx, user, ids.FromPg(test.ID))
	if err != nil {
		return VocabularyProgress{}, err
	}
	if err = state.issue(ctx, tx, placement.Level(policy.DefaultBand), 1); err != nil {
		return VocabularyProgress{}, err
	}
	progress, err := state.progress()
	if err != nil {
		return VocabularyProgress{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return VocabularyProgress{}, err
	}
	return progress, nil
}

type vocabularyState struct {
	test      db.LearningPathTest
	section   db.GetAssessmentSectionRow
	snapshot  vocabularySnapshot
	policy    assessment.Policy
	engine    assessment.SectionEngine
	questions []db.LearningPathTestQuestion
	answers   []db.LearningPathTestAnswer
}

// Locking the owner-scoped parent serializes answers, lifecycle and issuing.
func (s VocabularyAttemptStore) load(ctx context.Context, tx pgx.Tx, user, testID uuid.UUID) (*vocabularyState, error) {
	q := db.New(tx)
	test, err := lockAssessment(ctx, q, ids.ToPg(user), ids.ToPg(testID))
	if err != nil {
		return nil, err
	}
	if test.AssessmentType.String != assessment.SkillAssessment {
		return nil, apperr.NewNotFound("vocabulary assessment not found")
	}
	section, err := q.GetAssessmentSection(ctx, db.GetAssessmentSectionParams{TestID: test.ID, UserID: test.UserID, Skill: "vocabulary"})
	if db.IsNotFound(err) {
		return nil, apperr.NewNotFound("vocabulary assessment not found")
	}
	if err != nil {
		return nil, err
	}
	var snapshot vocabularySnapshot
	var policy assessment.Policy
	if json.Unmarshal(section.PolicySnapshot, &policy) != nil || json.Unmarshal(section.BlueprintSnapshot, &snapshot) != nil ||
		snapshot.SchemaVersion != 1 || snapshot.LexiconVersion != vocabularySnapshotLexiconVersion || section.Status != test.AssessmentStatus.String {
		return nil, errors.New("invalid vocabulary attempt snapshot")
	}
	engine, err := assessment.NewVocabularySnapshotEngine(policy, snapshot.Mode, test.Language, test.AssessmentExplanationLanguage.String,
		snapshot.BankVersion, snapshot.EvaluatorVersion, snapshot.Bank)
	if err != nil {
		return nil, err
	}
	for _, question := range snapshot.Bank {
		if snapshot.Items[question.ItemKey] == uuid.Nil {
			return nil, errors.New("missing lexical identity in vocabulary snapshot")
		}
	}
	questions, err := q.ListLearningPathTestQuestions(ctx, test.ID)
	if err != nil {
		return nil, err
	}
	answers, err := q.ListLearningPathTestAnswers(ctx, test.ID)
	if err != nil {
		return nil, err
	}
	sort.Slice(questions, func(i, j int) bool {
		if questions[i].AssessmentBatch.Int32 != questions[j].AssessmentBatch.Int32 {
			return questions[i].AssessmentBatch.Int32 < questions[j].AssessmentBatch.Int32
		}
		return questions[i].Position < questions[j].Position
	})
	return &vocabularyState{test: test, section: section, snapshot: snapshot, policy: policy, engine: engine, questions: questions, answers: answers}, nil
}

func (st *vocabularyState) setStatus(ctx context.Context, tx pgx.Tx, status string, band placement.Level, batch int32) error {
	if err := assessment.TransitionSection(st.test.AssessmentStatus.String, status); err != nil {
		return err
	}
	test, err := db.New(tx).UpdateAssessmentState(ctx, db.UpdateAssessmentStateParams{
		ID: st.test.ID, UserID: st.test.UserID, AssessmentStatus: assessmentText(status), Level: string(band), AssessmentBatch: batch,
	})
	if err != nil {
		return err
	}
	updated, err := db.New(tx).UpdateVocabularyAssessmentSection(ctx, db.UpdateVocabularyAssessmentSectionParams{
		ID: st.section.ID, TestID: st.test.ID, Status: status, CurrentBand: string(band), CurrentBatch: batch, Answered: int32(len(st.answers)),
	})
	if err != nil {
		return err
	}
	if updated != 1 {
		return errors.New("vocabulary section was not updated")
	}
	st.test = test
	st.section.Status, st.section.CurrentBand, st.section.CurrentBatch, st.section.Answered = status, string(band), batch, int32(len(st.answers))
	return nil
}

func (st *vocabularyState) issue(ctx context.Context, tx pgx.Tx, band placement.Level, batch int32) error {
	seen, counts := map[string]bool{}, map[string]int{}
	for _, row := range st.questions {
		seen[row.AssessmentFingerprint.String] = true
		counts[row.AssessmentItemKey.String]++
	}
	questions, err := st.engine.Issue(ctx, st.test.Language, band, len(st.questions), seen, counts, nil, nil)
	if err != nil {
		return err
	}
	q := db.New(tx)
	for i, question := range questions {
		itemID := st.snapshot.Items[question.ItemKey]
		if itemID == uuid.Nil {
			return errors.New("missing lexical identity")
		}
		options, err := json.Marshal(question.Options)
		if err != nil {
			return err
		}
		alternatives, err := json.Marshal(question.GradingKey)
		if err != nil {
			return err
		}
		key := ids.New().String()
		row := db.InsertAssessmentQuestionParams{
			TestID: st.test.ID, QuestionKey: key, Level: string(question.Band), Position: int32(i), Skill: "vocabulary",
			Text: question.Text, Prompt: question.Prompt, Options: options, Answer: question.Answers[0],
			AssessmentItemID: ids.ToPg(itemID), AssessmentItemKey: assessmentText(question.ItemKey),
			AssessmentCategory: assessmentText(question.Category), AssessmentObjective: assessmentText(question.Objective),
			AssessmentFormat: assessmentText(string(question.Format)), AssessmentVersion: assessmentText(ids.New().String()),
			AssessmentOrigin: assessmentText(question.Origin), AssessmentFingerprint: assessmentText(question.Fingerprint()),
			AssessmentBatch: pgtype.Int4{Int32: batch, Valid: true}, AssessmentAlternatives: alternatives,
		}
		if err := q.InsertAssessmentQuestion(ctx, row); err != nil {
			return err
		}
		if err := q.LinkVocabularyAssessmentQuestion(ctx, db.LinkVocabularyAssessmentQuestionParams{
			TestID: st.test.ID, QuestionKey: key, SectionID: st.section.ID,
		}); err != nil {
			return err
		}
	}
	st.questions, err = q.ListLearningPathTestQuestions(ctx, st.test.ID)
	if err != nil {
		return err
	}
	sort.Slice(st.questions, func(i, j int) bool {
		if st.questions[i].AssessmentBatch.Int32 != st.questions[j].AssessmentBatch.Int32 {
			return st.questions[i].AssessmentBatch.Int32 < st.questions[j].AssessmentBatch.Int32
		}
		return st.questions[i].Position < st.questions[j].Position
	})
	return st.setStatus(ctx, tx, assessment.InProgress, band, batch)
}

func (st *vocabularyState) progress() (VocabularyProgress, error) {
	result := VocabularyProgress{ID: ids.FromPg(st.test.ID), SectionID: ids.FromPg(st.section.ID), Status: st.section.Status,
		Answered: len(st.answers), Issued: len(st.questions), MaxQuestions: st.policy.MaxQuestions,
		LearnerProfileID: ids.FromPg(st.test.AssessmentProfileID), Language: st.test.Language,
		TranslationLanguage: st.test.TranslationLanguage, CurrentBand: st.section.CurrentBand,
		StartBand: st.test.StartBand.String, BlueprintVersion: st.policy.Version,
		Batch: st.section.CurrentBatch, CreatedAt: st.test.CreatedAt.Time}
	if st.test.CompletedAt.Valid {
		completed := st.test.CompletedAt.Time
		result.CompletedAt = &completed
	}
	for _, row := range st.questions {
		if row.AssessmentBatch.Valid && row.AssessmentBatch.Int32 == st.section.CurrentBatch {
			result.Needed++
		}
	}
	answered := make(map[string]bool, len(st.answers))
	for _, a := range st.answers {
		answered[a.QuestionKey] = true
		if a.AssessmentOutcome.String == string(assessment.Skipped) {
			result.Skipped++
		}
	}
	if st.section.Status == assessment.InProgress {
		for _, row := range st.questions {
			if answered[row.QuestionKey] || row.AssessmentBatch.Int32 != st.test.AssessmentBatch {
				continue
			}
			question, err := st.issuedQuestion(row)
			if err != nil {
				return VocabularyProgress{}, err
			}
			result.Question = &VocabularyQuestion{ID: row.QuestionKey, Version: row.AssessmentVersion.String,
				Format: question.Format, Text: question.Text, Prompt: question.Prompt, Options: question.Options}
			break
		}
	}
	if len(st.test.AssessmentResult) > 0 {
		var r VocabularyResult
		if err := json.Unmarshal(st.test.AssessmentResult, &r); err != nil {
			return VocabularyProgress{}, err
		}
		result.Result = &r
	}
	return result, nil
}

// Validate the full private snapshot before exposing its public text. This
// also rejects a damaged prompt or options that no longer belong to the saved
// bank; the private grading key never leaves this package.
func (st *vocabularyState) issuedQuestion(row db.LearningPathTestQuestion) (assessment.Question, error) {
	_, versionErr := uuid.Parse(row.AssessmentVersion.String)
	if !row.AssessmentItemID.Valid || ids.FromPg(row.AssessmentItemID) != st.snapshot.Items[row.AssessmentItemKey.String] ||
		!row.AssessmentVersion.Valid || versionErr != nil {
		return assessment.Question{}, errors.New("invalid issued vocabulary identity or version")
	}
	question := assessment.Question{Target: targetOf(row), Content: assessment.Content{Text: row.Text, Prompt: row.Prompt}, Origin: row.AssessmentOrigin.String}
	if err := json.Unmarshal(row.Options, &question.Options); err != nil {
		return assessment.Question{}, errors.New("invalid stored options")
	}
	if err := json.Unmarshal(row.AssessmentAlternatives, &question.GradingKey); err != nil {
		return assessment.Question{}, errors.New("invalid stored answer key")
	}
	if _, err := st.engine.Evaluate(question, "", true); err != nil {
		return assessment.Question{}, errors.New("invalid issued vocabulary snapshot")
	}
	return question, nil
}

func (s VocabularyAttemptStore) Progress(ctx context.Context, user, testID uuid.UUID) (VocabularyProgress, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return VocabularyProgress{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	st, err := s.load(ctx, tx, user, testID)
	if err != nil {
		return VocabularyProgress{}, err
	}
	progress, err := st.progress()
	if err != nil {
		return VocabularyProgress{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return VocabularyProgress{}, err
	}
	return progress, nil
}

// Submit accepts only the current question. Answer and evidence are inserted in
// one transaction under the attempt lock, including any resulting next batch.
func (s VocabularyAttemptStore) Submit(ctx context.Context, user, testID uuid.UUID, key, answer string, skip bool) (VocabularyProgress, error) {
	answer = strings.TrimSpace(answer)
	if utf8.RuneCountInString(answer) > maxTestAnswerRunes || (skip && answer != "") || (!skip && answer == "") {
		return VocabularyProgress{}, apperr.NewInvalid("provide an answer or explicitly skip")
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return VocabularyProgress{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	st, err := s.load(ctx, tx, user, testID)
	if err != nil {
		return VocabularyProgress{}, err
	}
	for _, a := range st.answers {
		if a.QuestionKey == key {
			if a.Answer != answer || (a.AssessmentOutcome.String == string(assessment.Skipped)) != skip || a.AssessmentAssisted {
				return VocabularyProgress{}, apperr.NewConflict("this question was already answered")
			}
			progress, err := st.progress()
			if err != nil {
				return VocabularyProgress{}, err
			}
			if err = tx.Commit(ctx); err != nil {
				return VocabularyProgress{}, err
			}
			return progress, nil
		}
	}
	current, err := st.progress()
	if err != nil {
		return VocabularyProgress{}, err
	}
	if st.section.Status != assessment.InProgress || current.Question == nil || current.Question.ID != key {
		return VocabularyProgress{}, apperr.NewConflict("this question is not active")
	}
	var row db.LearningPathTestQuestion
	for _, candidate := range st.questions {
		if candidate.QuestionKey == key {
			row = candidate
			break
		}
	}
	question, err := st.issuedQuestion(row)
	if err != nil {
		return VocabularyProgress{}, err
	}
	outcome, err := st.engine.Evaluate(question, answer, skip)
	if err != nil {
		return VocabularyProgress{}, err
	}
	attempt := ids.ToPg(ids.New())
	stored := db.LearningPathTestAnswer{TestID: st.test.ID, QuestionKey: key, Answer: answer, Correct: outcome == assessment.Correct,
		AssessmentAttemptID: attempt, AssessmentOutcome: assessmentText(string(outcome))}
	q := db.New(tx)
	inserted, err := q.InsertAssessmentAnswer(ctx, db.InsertAssessmentAnswerParams(stored))
	if err != nil {
		return VocabularyProgress{}, err
	}
	if inserted != 1 {
		return VocabularyProgress{}, apperr.NewConflict("this question was already answered")
	}
	fact := observationOf(row, stored)
	score, weight := fact.ScoreWeight()
	inserted, err = q.InsertLearningEvidence(ctx, db.InsertLearningEvidenceParams{
		ID: attempt, RefID: attempt, RefType: "assessment_attempt", UserID: st.test.UserID, TeacherID: st.test.AssessmentProfileID,
		ItemID: row.AssessmentItemID, Skill: "vocabulary", Source: "assessment", PracticeMode: "assessment", Mode: fact.EvidenceMode(),
		Outcome: string(outcome), Score: score, Weight: weight, AttemptNo: 1, OccurredAt: db.Time(s.clock.Now()),
	})
	if err != nil {
		return VocabularyProgress{}, err
	}
	if inserted != 1 {
		return VocabularyProgress{}, errors.New("vocabulary evidence was not inserted")
	}
	st.answers = append(st.answers, stored)
	answered := make(map[string]db.LearningPathTestAnswer, len(st.answers))
	for _, a := range st.answers {
		answered[a.QuestionKey] = a
	}
	if currentBatchAnswered(st.test, st.questions, answered) {
		batches := batchesOf(st.answers, st.questions)
		decision := st.engine.Decide(placement.Level(st.test.Level), batches)
		if decision.StopReason != "" {
			err = st.finish(ctx, tx, s.clock, batches, decision)
		} else {
			err = st.issue(ctx, tx, decision.Next, st.test.AssessmentBatch+1)
		}
	} else {
		err = st.setStatus(ctx, tx, assessment.InProgress, placement.Level(st.test.Level), st.test.AssessmentBatch)
	}
	if err != nil {
		return VocabularyProgress{}, err
	}
	progress, err := st.progress()
	if err != nil {
		return VocabularyProgress{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return VocabularyProgress{}, err
	}
	return progress, nil
}

func (st *vocabularyState) finish(ctx context.Context, tx pgx.Tx, clk clock.Clock, batches []assessment.Batch, decision assessment.Decision) error {
	result, status, err := st.engine.Result(st.test.Language, batches, decision)
	if err != nil {
		return err
	}
	result.AssessmentID = ids.FromPg(st.test.ID).String()
	result.LearnerProfileID = ids.FromPg(st.test.AssessmentProfileID).String()
	result.AssessmentType = assessment.SkillAssessment
	skipped := 0
	for _, a := range st.answers {
		if a.AssessmentOutcome.String == string(assessment.Skipped) {
			skipped++
		}
	}
	wrapped := VocabularyResult{Result: result, Answered: len(st.answers), Skipped: skipped, Issued: len(st.questions)}
	data, err := json.Marshal(wrapped)
	if err != nil {
		return err
	}
	section, err := json.Marshal(struct {
		assessment.SectionResult
		Answered int `json:"answered"`
		Skipped  int `json:"skipped"`
		Issued   int `json:"issued"`
	}{result.Sections[0], len(st.answers), skipped, len(st.questions)})
	if err != nil {
		return err
	}
	if err := assessment.TransitionSection(st.test.AssessmentStatus.String, status); err != nil {
		return err
	}
	level := string(placement.A1)
	if decision.Range != nil {
		level = string(decision.Range.Lower)
	}
	now := db.Time(clk.Now())
	test, err := db.New(tx).FinishAssessment(ctx, db.FinishAssessmentParams{ID: st.test.ID, UserID: st.test.UserID, CompletedAt: now,
		LevelReached: level, AssessmentStatus: assessmentText(status), AssessmentStopReason: assessmentText(decision.StopReason), AssessmentResult: data})
	if err != nil {
		return err
	}
	updated, err := db.New(tx).FinishVocabularyAssessmentSection(ctx, db.FinishVocabularyAssessmentSectionParams{
		ID: st.section.ID, TestID: st.test.ID, Status: status, Answered: int32(len(st.answers)),
		StopReason: assessmentText(decision.StopReason), ResultSnapshot: section, CompletedAt: now,
	})
	if err != nil {
		return err
	}
	if updated != 1 {
		return errors.New("vocabulary section was not finished")
	}
	st.test, st.section.Status = test, status
	return nil
}

// Action offers pause, resume and an explicit early finish. A paused progress
// view does not finish the attempt; unsent client input is never persisted.
func (s VocabularyAttemptStore) Action(ctx context.Context, user, testID uuid.UUID, action string) (VocabularyProgress, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return VocabularyProgress{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	st, err := s.load(ctx, tx, user, testID)
	if err != nil {
		return VocabularyProgress{}, err
	}
	switch action {
	case "pause":
		if st.section.Status != assessment.InProgress && st.section.Status != assessment.Paused {
			return VocabularyProgress{}, apperr.NewConflict("assessment is not in progress")
		}
		err = st.setStatus(ctx, tx, assessment.Paused, placement.Level(st.test.Level), st.test.AssessmentBatch)
	case "resume":
		if st.section.Status != assessment.InProgress && st.section.Status != assessment.Paused {
			return VocabularyProgress{}, apperr.NewConflict("assessment is not paused")
		}
		err = st.setStatus(ctx, tx, assessment.InProgress, placement.Level(st.test.Level), st.test.AssessmentBatch)
	case "complete":
		if st.section.Status != assessment.InProgress && st.section.Status != assessment.Paused {
			return VocabularyProgress{}, apperr.NewConflict("assessment already ended")
		}
		batches := batchesOf(st.answers, st.questions)
		decision := st.engine.Decide(placement.Level(st.test.Level), batches)
		decision.StopReason, decision.Enough, decision.Range = "learner_stopped", false, nil
		err = st.finish(ctx, tx, s.clock, batches, decision)
	default:
		return VocabularyProgress{}, apperr.NewInvalid("invalid vocabulary assessment action")
	}
	if err != nil {
		return VocabularyProgress{}, err
	}
	progress, err := st.progress()
	if err != nil {
		return VocabularyProgress{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return VocabularyProgress{}, err
	}
	return progress, nil
}
