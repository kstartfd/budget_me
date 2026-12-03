package commands

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"learning_app/backend/internal/clock"
	"learning_app/backend/internal/db"
	"learning_app/backend/internal/ids"
	"learning_app/backend/internal/learningkb"
	"learning_app/backend/internal/learningpath/assessment"
	"learning_app/backend/internal/testdb"
)

func vocabularyTestStore(t *testing.T) (VocabularyAttemptStore, *pgxpool.Pool, uuid.UUID) {
	t.Helper()
	pool, q := testdb.Pool(t)
	if _, err := learningkb.NewImporter(pool, clock.New()).ImportLexicon(context.Background(), "en", "ru"); err != nil {
		t.Fatal(err)
	}
	user := testdb.NewUser(t, pool, q, time.Now().UTC(), 1)
	return NewVocabularyAttemptStore(pool, clock.New()), pool, user
}

func vocabularyKey(t *testing.T, pool *pgxpool.Pool, test uuid.UUID, question string) (string, uuid.UUID) {
	t.Helper()
	var answer string
	var item uuid.UUID
	if err := pool.QueryRow(context.Background(), `SELECT answer, assessment_item_id FROM learning_path_test_questions WHERE test_id=$1 AND question_key=$2`, test, question).Scan(&answer, &item); err != nil {
		t.Fatal(err)
	}
	return answer, item
}

func TestVocabularyAttemptPauseRestartBankUpdateAndRetry(t *testing.T) {
	ctx := context.Background()
	store, pool, user := vocabularyTestStore(t)
	first, err := store.Start(ctx, user, "en", "ru")
	if err != nil {
		t.Fatal(err)
	}
	if first.Status != assessment.InProgress || first.Question == nil || first.Answered != 0 || first.Issued != 6 {
		t.Fatalf("start: %+v", first)
	}
	original := *first.Question
	original.Options = append([]string(nil), first.Question.Options...)
	answer, itemID := vocabularyKey(t, pool, first.ID, original.ID)
	var snapshotBank, evaluator, qItemKind string
	if err := pool.QueryRow(ctx, `SELECT s.blueprint_snapshot->>'bankVersion', s.blueprint_snapshot->>'evaluatorVersion', i.kind
        FROM learning_assessment_sections s JOIN learning_path_test_questions q ON q.test_id=s.test_id
        JOIN learning_knowledge_items i ON i.id=q.assessment_item_id WHERE s.id=$1 AND q.question_key=$2`, first.SectionID, original.ID).
		Scan(&snapshotBank, &evaluator, &qItemKind); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(snapshotBank, assessment.VocabularyBankVersion+":") || evaluator != assessment.VocabularyEvaluatorVersion || qItemKind != "lexeme" || itemID == uuid.Nil {
		t.Fatal("versions or lexical identity not persisted")
	}
	payload, err := json.Marshal(first)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(payload), `"answers"`) || strings.Contains(string(payload), `"correct"`) || strings.Contains(string(payload), `"gradingKey"`) {
		t.Fatalf("private grading data leaked: %s", payload)
	}

	paused, err := store.Action(ctx, user, first.ID, "pause")
	if err != nil || paused.Status != assessment.Paused || paused.Question != nil {
		t.Fatalf("pause: %+v %v", paused, err)
	}
	if _, err := store.Submit(ctx, user, first.ID, original.ID, answer, false); err == nil {
		t.Fatal("accepted an answer while paused")
	}

	// Simulate another deployed bank after a process restart. A reopened
	// attempt must not read it, even on an idempotent Start.
	restarted := NewVocabularyAttemptStore(pool, clock.New())
	calls := 0
	updatedBank, err := assessment.VocabularyBank("en", "ru")
	if err != nil {
		t.Fatal(err)
	}
	changed := false
	for i := range updatedBank {
		if updatedBank[i].Prompt != original.Prompt {
			continue
		}
		oldKey := updatedBank[i].Answers[0]
		updatedBank[i].Prompt += " (new edition)"
		updatedBank[i].Answers[0] = "revised-test-word"
		for j, option := range updatedBank[i].Options {
			if option == oldKey {
				updatedBank[i].Options[j] = "revised-test-word"
			}
		}
		changed = true
	}
	if !changed {
		t.Fatal("issued question not found in bank")
	}
	policy := assessment.VocabularyPolicy()
	blueprint, _ := assessment.VocabularyFoundationMode(policy)
	if _, err := assessment.NewVocabularySnapshotEngine(policy, blueprint, "en", "ru", assessment.VocabularyBankRevision(updatedBank), assessment.VocabularyEvaluatorVersion, updatedBank); err != nil {
		t.Fatal(err)
	}
	if assessment.VocabularyBankRevision(updatedBank) == snapshotBank {
		t.Fatal("changed bank has the same revision")
	}
	restarted.bank = func(language, explanation string) ([]assessment.Question, error) {
		calls++
		return updatedBank, nil
	}
	reopened, err := restarted.Start(ctx, user, "en", "ru")
	if err != nil || reopened.ID != first.ID || reopened.Status != assessment.Paused {
		t.Fatalf("reopen: %+v %v", reopened, err)
	}
	resumed, err := restarted.Action(ctx, user, first.ID, "resume")
	if err != nil || resumed.Question == nil || !reflect.DeepEqual(*resumed.Question, original) {
		t.Fatalf("resume changed issued question: %+v %v", resumed, err)
	}
	next, err := restarted.Submit(ctx, user, first.ID, original.ID, answer, false)
	if err != nil || next.Answered != 1 || next.Question == nil || next.Question.ID == original.ID {
		t.Fatalf("answer: %+v %v", next, err)
	}
	again, err := restarted.Submit(ctx, user, first.ID, original.ID, answer, false)
	if err != nil || again.Answered != 1 || !reflect.DeepEqual(again.Question, next.Question) {
		t.Fatalf("retry: %+v %v", again, err)
	}
	if calls != 0 {
		t.Fatal("resuming consulted the updated bank")
	}
	if _, err := restarted.Submit(ctx, user, first.ID, original.ID, "changed", false); err == nil {
		t.Fatal("accepted a different retry")
	}
	var answers, evidence int
	var outcome, mode string
	var weight float64
	err = pool.QueryRow(ctx, `SELECT count(*), count(e.id), min(e.outcome), min(e.mode), min(e.weight)
        FROM learning_path_test_answers a LEFT JOIN learning_assessment_section_evidence se USING(test_id,question_key)
        LEFT JOIN learning_evidence e ON e.id=se.evidence_id WHERE a.test_id=$1`, first.ID).Scan(&answers, &evidence, &outcome, &mode, &weight)
	if err != nil || answers != 1 || evidence != 1 || outcome != "correct" || mode != "recognition" || weight != 0.4 {
		t.Fatalf("persisted answer and evidence: %d %d %s %s %v %v", answers, evidence, outcome, mode, weight, err)
	}

	other := testdb.NewUser(t, pool, db.New(pool), time.Now().UTC(), 1)
	if _, err := restarted.Progress(ctx, other, first.ID); err == nil {
		t.Fatal("other user read attempt")
	}
	if _, err := restarted.Action(ctx, other, first.ID, "pause"); err == nil {
		t.Fatal("other user paused attempt")
	}
	if _, err := restarted.Submit(ctx, other, first.ID, next.Question.ID, "anything", false); err == nil {
		t.Fatal("other user answered attempt")
	}
}

func TestVocabularyAttemptSkippedAndInsufficientResult(t *testing.T) {
	ctx := context.Background()
	store, pool, user := vocabularyTestStore(t)
	progress, err := store.Start(ctx, user, "en", "ru")
	if err != nil {
		t.Fatal(err)
	}
	firstID := progress.Question.ID
	progress, err = store.Submit(ctx, user, progress.ID, firstID, "", true)
	if err != nil {
		t.Fatal(err)
	}
	if progress.Skipped != 1 || progress.Answered != 1 {
		t.Fatalf("skip: %+v", progress)
	}
	if _, err := store.Submit(ctx, user, progress.ID, firstID, "", false); err == nil {
		t.Fatal("empty answer was accepted without explicit skip")
	}
	answer, _ := vocabularyKey(t, pool, progress.ID, progress.Question.ID)
	progress, err = store.Submit(ctx, user, progress.ID, progress.Question.ID, answer, false)
	if err != nil {
		t.Fatal(err)
	}
	progress, err = store.Action(ctx, user, progress.ID, "pause")
	if err != nil {
		t.Fatal(err)
	}
	progress, err = store.Action(ctx, user, progress.ID, "complete")
	if err != nil {
		t.Fatal(err)
	}
	if progress.Status != assessment.Partial || progress.Question != nil || progress.Result == nil || progress.Result.Skipped != 1 ||
		progress.Result.Answered != 2 || progress.Result.StopReason != "learner_stopped" || progress.Result.EvidenceSufficiency != "preliminary" || progress.Result.DifficultyRange != nil {
		t.Fatalf("partial result: %+v", progress)
	}
	var outcome string
	var weight float64
	if err := pool.QueryRow(ctx, `SELECT e.outcome,e.weight FROM learning_assessment_section_evidence se JOIN learning_evidence e ON e.id=se.evidence_id WHERE se.test_id=$1 AND se.question_key=$2`, progress.ID, firstID).Scan(&outcome, &weight); err != nil || outcome != "skipped" || weight != 0 {
		t.Fatalf("skip evidence: %s %v %v", outcome, weight, err)
	}
	reloaded, err := NewVocabularyAttemptStore(pool, clock.New()).Progress(ctx, user, progress.ID)
	if err != nil || !reflect.DeepEqual(reloaded.Result, progress.Result) {
		t.Fatalf("persisted result: %+v %v", reloaded, err)
	}
	if _, err := store.Action(ctx, user, progress.ID, "resume"); err == nil {
		t.Fatal("terminal partial was resumable")
	}
}

func TestVocabularyAttemptExhaustionAndInsufficientData(t *testing.T) {
	ctx := context.Background()
	store, _, user := vocabularyTestStore(t)
	progress, err := store.Start(ctx, user, "en", "ru")
	if err != nil {
		t.Fatal(err)
	}
	for progress.Status == assessment.InProgress {
		if progress.Question == nil {
			t.Fatal("no question in active attempt")
		}
		progress, err = store.Submit(ctx, user, progress.ID, progress.Question.ID, "", true)
		if err != nil {
			t.Fatal(err)
		}
	}
	if progress.Status != assessment.Partial || progress.Result == nil || progress.Result.StopReason != "item_bank_exhausted" ||
		progress.Result.EvidenceSufficiency != "insufficient" || progress.Result.DifficultyRange != nil || progress.Result.Skipped != 12 || progress.Answered != 12 {
		t.Fatalf("insufficient result: %+v", progress)
	}
}

func TestVocabularyAttemptDoesNotAlterExistingGrammarQuick(t *testing.T) {
	ctx := context.Background()
	store, pool, user := vocabularyTestStore(t)
	q := db.New(pool)
	quick := NewTestHandler(pool, q, clock.New(), Agent{}, nil, assessment.QuickPolicy())
	test, err := quick.StartAssessment(ctx, StartTest{UserID: user, Language: "en", TranslationLanguage: "ru"}, assessment.QuickScreening, "A1")
	if err != nil {
		t.Fatal(err)
	}
	quickID := ids.FromPg(test.ID)
	before, err := quick.Progress(ctx, user, quickID)
	if err != nil || before.Assessment == nil || before.Assessment.Status != assessment.InProgress {
		t.Fatalf("grammar before vocabulary: %+v %v", before, err)
	}
	vocabulary, err := store.Start(ctx, user, "en", "ru")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := store.Submit(ctx, user, vocabulary.ID, vocabulary.Question.ID, "", true); err != nil {
		t.Fatal(err)
	}
	after, err := quick.Progress(ctx, user, quickID)
	if err != nil || !reflect.DeepEqual(before.Assessment, after.Assessment) || !reflect.DeepEqual(before.Questions, after.Questions) {
		t.Fatalf("vocabulary changed grammar progress: before=%+v after=%+v error=%v", before.Assessment, after.Assessment, err)
	}
	if _, err := quick.AssessmentAction(ctx, user, quickID, "pause"); err != nil {
		t.Fatal(err)
	}
	if _, err := quick.AssessmentAction(ctx, user, quickID, "resume"); err != nil {
		t.Fatal(err)
	}
}

func TestVocabularyAttemptAdaptsAndStopsWhenNextBandIsMissing(t *testing.T) {
	ctx := context.Background()
	store, pool, user := vocabularyTestStore(t)
	progress, err := store.Start(ctx, user, "en", "ru")
	if err != nil {
		t.Fatal(err)
	}
	for progress.Status == assessment.InProgress {
		if progress.Question == nil {
			t.Fatal("no active question")
		}
		answer, _ := vocabularyKey(t, pool, progress.ID, progress.Question.ID)
		progress, err = store.Submit(ctx, user, progress.ID, progress.Question.ID, answer, false)
		if err != nil {
			t.Fatal(err)
		}
	}
	if progress.Answered != 6 || progress.Status != assessment.Partial || progress.Result == nil ||
		progress.Result.StopReason != "item_bank_exhausted" || progress.Result.DifficultyRange != nil ||
		progress.Result.EvidenceSufficiency != "preliminary" {
		t.Fatalf("missing A2 questions must not invent a level: %+v", progress)
	}
	probes := progress.Result.Sections[0].ProbeResults
	if len(probes) != 2 || probes[0].Usable != 3 || probes[1].Usable != 3 {
		t.Fatalf("probe modes: %+v", probes)
	}
}

func TestVocabularyAttemptSurvivesProcessRestart(t *testing.T) {
	ctx := context.Background()
	if os.Getenv("P317_RESTART_CHILD") == "1" {
		pool, _ := testdb.Pool(t)
		store := NewVocabularyAttemptStore(pool, clock.New())
		store.bank = func(string, string) ([]assessment.Question, error) {
			t.Fatal("resumed attempt read live bank")
			return nil, nil
		}
		user, err := uuid.Parse(os.Getenv("P317_RESTART_USER"))
		if err != nil {
			t.Fatal(err)
		}
		id, err := uuid.Parse(os.Getenv("P317_RESTART_TEST"))
		if err != nil {
			t.Fatal(err)
		}
		progress, err := store.Action(ctx, user, id, "resume")
		if err != nil || progress.Question == nil || progress.Question.ID != os.Getenv("P317_RESTART_QUESTION") || progress.Answered != 1 {
			t.Fatalf("resume: %+v %v", progress, err)
		}
		answer, _ := vocabularyKey(t, pool, id, progress.Question.ID)
		progress, err = store.Submit(ctx, user, id, progress.Question.ID, answer, false)
		if err != nil || progress.Answered != 2 {
			t.Fatalf("answer after restart: %+v %v", progress, err)
		}
		return
	}
	store, pool, user := vocabularyTestStore(t)
	progress, err := store.Start(ctx, user, "en", "ru")
	if err != nil {
		t.Fatal(err)
	}
	answer, _ := vocabularyKey(t, pool, progress.ID, progress.Question.ID)
	progress, err = store.Submit(ctx, user, progress.ID, progress.Question.ID, answer, false)
	if err != nil {
		t.Fatal(err)
	}
	nextID := progress.Question.ID
	progress, err = store.Action(ctx, user, progress.ID, "pause")
	if err != nil {
		t.Fatal(err)
	}
	child := exec.Command(os.Args[0], "-test.run=^TestVocabularyAttemptSurvivesProcessRestart$", "-test.v")
	child.Env = append(os.Environ(), "P317_RESTART_CHILD=1", "P317_RESTART_USER="+user.String(), "P317_RESTART_TEST="+progress.ID.String(), "P317_RESTART_QUESTION="+nextID)
	if output, err := child.CombinedOutput(); err != nil {
		t.Fatalf("restart child: %v\n%s", err, output)
	}
	reloaded, err := store.Progress(ctx, user, progress.ID)
	if err != nil || reloaded.Answered != 2 || reloaded.Question == nil || reloaded.Question.ID == nextID {
		t.Fatalf("after child: %+v %v", reloaded, err)
	}
}

func TestVocabularyAttemptAtomicEvidenceAndConcurrentRetry(t *testing.T) {
	ctx := context.Background()
	store, pool, user := vocabularyTestStore(t)
	progress, err := store.Start(ctx, user, "en", "ru")
	if err != nil {
		t.Fatal(err)
	}
	key := progress.Question.ID
	answer, _ := vocabularyKey(t, pool, progress.ID, key)
	suffix := strings.ReplaceAll(uuid.NewString(), "-", "")
	fn, trigger := "learning_test_evidence_"+suffix, "learning_test_reject_"+suffix
	statement := fmt.Sprintf(`CREATE FUNCTION %s() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.user_id = '%s'::uuid THEN RAISE EXCEPTION 'test evidence failure'; END IF; RETURN NEW; END $$`, fn, user)
	if _, err := pool.Exec(ctx, statement); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, "DROP TRIGGER IF EXISTS "+trigger+" ON learning_evidence")
		_, _ = pool.Exec(ctx, "DROP FUNCTION IF EXISTS "+fn+"()")
	})
	if _, err := pool.Exec(ctx, "CREATE TRIGGER "+trigger+" BEFORE INSERT ON learning_evidence FOR EACH ROW EXECUTE FUNCTION "+fn+"()"); err != nil {
		t.Fatal(err)
	}
	if _, err := store.Submit(ctx, user, progress.ID, key, answer, false); err == nil {
		t.Fatal("expected evidence write failure")
	}
	var answers, evidence int
	if err := pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM learning_path_test_answers WHERE test_id=$1), (SELECT count(*) FROM learning_assessment_section_evidence WHERE test_id=$1)`, progress.ID).Scan(&answers, &evidence); err != nil || answers != 0 || evidence != 0 {
		t.Fatalf("partial write: %d %d %v", answers, evidence, err)
	}
	if _, err := pool.Exec(ctx, "DROP TRIGGER "+trigger+" ON learning_evidence"); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	errs := make(chan error, 2)
	for range 2 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := store.Submit(ctx, user, progress.ID, key, answer, false)
			errs <- err
		}()
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Fatal(err)
		}
	}
	if err := pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM learning_path_test_answers WHERE test_id=$1), (SELECT count(*) FROM learning_assessment_section_evidence WHERE test_id=$1)`, progress.ID).Scan(&answers, &evidence); err != nil || answers != 1 || evidence != 1 {
		t.Fatalf("concurrent retry wrote duplicates: %d %d %v", answers, evidence, err)
	}
}

func TestVocabularyAttemptRejectsUnimportedTargetAndUnknownVersions(t *testing.T) {
	ctx := context.Background()
	store, pool, user := vocabularyTestStore(t)
	broken := store
	broken.bank = func(language, explanation string) ([]assessment.Question, error) {
		bank, err := assessment.VocabularyBank(language, explanation)
		if err == nil {
			bank[0].ItemKey = "lexeme-not-imported"
		}
		return bank, err
	}
	if _, err := broken.Start(ctx, user, "en", "ru"); err == nil {
		t.Fatal("accepted unimported lexical target")
	}
	progress, err := store.Start(ctx, user, "en", "ru")
	if err != nil {
		t.Fatal(err)
	}
	answer, _ := vocabularyKey(t, pool, progress.ID, progress.Question.ID)
	var savedKey []byte
	if err := pool.QueryRow(ctx, `SELECT assessment_alternatives FROM learning_path_test_questions WHERE test_id=$1 AND question_key=$2`, progress.ID, progress.Question.ID).Scan(&savedKey); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE learning_path_test_questions SET assessment_alternatives='{}' WHERE test_id=$1 AND question_key=$2`, progress.ID, progress.Question.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := store.Submit(ctx, user, progress.ID, progress.Question.ID, answer, false); err == nil {
		t.Fatal("accepted a damaged issued answer key")
	}
	var count int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM learning_path_test_answers WHERE test_id=$1`, progress.ID).Scan(&count); err != nil || count != 0 {
		t.Fatalf("damaged key wrote an answer: %d %v", count, err)
	}
	if _, err := pool.Exec(ctx, `UPDATE learning_path_test_questions SET assessment_alternatives=$3 WHERE test_id=$1 AND question_key=$2`, progress.ID, progress.Question.ID, savedKey); err != nil {
		t.Fatal(err)
	}
	var savedSnapshot []byte
	if err := pool.QueryRow(ctx, `SELECT blueprint_snapshot FROM learning_assessment_sections WHERE id=$1`, progress.SectionID).Scan(&savedSnapshot); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE learning_assessment_sections SET blueprint_snapshot=jsonb_set(blueprint_snapshot,'{bank,0,prompt}','"changed"') WHERE id=$1`, progress.SectionID); err != nil {
		t.Fatal(err)
	}
	if _, err := store.Progress(ctx, user, progress.ID); err == nil {
		t.Fatal("accepted a damaged bank snapshot")
	}
	if _, err := pool.Exec(ctx, `UPDATE learning_assessment_sections SET blueprint_snapshot=$2 WHERE id=$1`, progress.SectionID, savedSnapshot); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE learning_assessment_sections SET blueprint_snapshot=jsonb_set(blueprint_snapshot,'{evaluatorVersion}','"unknown"') WHERE id=$1`, progress.SectionID); err != nil {
		t.Fatal(err)
	}
	if _, err := store.Progress(ctx, user, progress.ID); err == nil {
		t.Fatal("accepted an unknown evaluation version")
	}
}
