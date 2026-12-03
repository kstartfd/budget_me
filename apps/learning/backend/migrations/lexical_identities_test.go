package migrations_test

import (
	"context"
	"database/sql"
	"net/url"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"

	"learning_app/backend/internal/ids"
	"learning_app/backend/migrations"
)

func TestLexicalIdentitiesMigrationAndOldWriters(t *testing.T) {
	base := os.Getenv("DATABASE_URL")
	if base == "" {
		t.Skip("DATABASE_URL not set")
	}
	ctx := context.Background()
	admin, err := pgxpool.New(ctx, base)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close()
	name := "mig_lexical_" + uuid.NewString()[:8]
	if _, err := admin.Exec(ctx, "CREATE DATABASE "+name); err != nil {
		t.Fatalf("create scratch database: %v", err)
	}
	t.Cleanup(func() { _, _ = admin.Exec(ctx, "DROP DATABASE IF EXISTS "+name+" WITH (FORCE)") })
	u, err := url.Parse(base)
	if err != nil {
		t.Fatal(err)
	}
	u.Path = "/" + name
	sqlDB, err := sql.Open("pgx", u.String())
	if err != nil {
		t.Fatal(err)
	}
	defer sqlDB.Close()
	pool, err := pgxpool.New(ctx, u.String())
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	goose.SetBaseFS(migrations.FS)
	if err := goose.SetDialect("postgres"); err != nil {
		t.Fatal(err)
	}
	if err := goose.UpToContext(ctx, sqlDB, ".", 39); err != nil {
		t.Fatalf("up to 39: %v", err)
	}

	legacy := seedLegacy(t, ctx, pool)
	grammarID, testID, attemptID := ids.New(), ids.New(), ids.New()
	now := time.Now().UTC()
	mustExecSection(t, ctx, pool, `INSERT INTO learning_knowledge_items (id,language,key,kind,skill,cefr_level,unit,created_at)
		VALUES ($1,'en','a1-to-be','grammar','grammar','A1','',now())`, grammarID)
	mustExecSection(t, ctx, pool, `INSERT INTO learning_path_tests
		(id,user_id,kind,language,translation_language,level,status,created_at,assessment_profile_id,
		 assessment_type,assessment_status,start_band,assessment_policy,assessment_explanation_language,assessment_batch)
		VALUES ($1,$2,'placement','en','ru','A1','in_progress',now(),$3,'quick_screening','in_progress','A1',
		 '{"version":"grammar-quick-v1","batchSize":6,"minQuestions":12,"maxQuestions":30,"defaultBand":"A1","minCategories":3}', 'ru',1)`, testID, legacy.user, legacy.teacher)
	mustExecSection(t, ctx, pool, `INSERT INTO learning_path_test_questions
		(test_id,question_key,level,position,skill,prompt,options,answer,assessment_item_id,assessment_batch)
		VALUES ($1,'grammar-q','A1',0,'grammar','I ___ ready.','["am","are","is","be"]','am',$2,1)`, testID, grammarID)
	mustExecSection(t, ctx, pool, `INSERT INTO learning_path_test_answers (test_id,question_key,answer,correct,assessment_attempt_id,assessment_outcome)
		VALUES ($1,'grammar-q','am',true,$2,'correct')`, testID, attemptID)
	mustExecSection(t, ctx, pool, `INSERT INTO learning_evidence
		(id,user_id,teacher_id,item_id,skill,source,practice_mode,ref_type,ref_id,mode,outcome,score,weight,assisted,occurred_at)
		VALUES ($1,$2,$3,$4,'grammar','assessment','assessment','assessment_attempt',$1,'recognition','correct',1,0.4,false,now())`, attemptID, legacy.user, legacy.teacher, grammarID)

	oldUpsert := `INSERT INTO kb_items (id,language,key,kind,skill,cefr_level,unit,created_at)
		VALUES ($1,'en',$2,'grammar','grammar','A1','',$3)
		ON CONFLICT (language,key) DO UPDATE SET key=kb_items.key RETURNING *`
	old, err := pool.Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer old.Release()
	if _, err := old.Conn().Prepare(ctx, "legacy_lexical_test_upsert", oldUpsert); err != nil {
		t.Fatalf("prepare old writer: %v", err)
	}
	checkOldWriter := func(key string, want uuid.UUID) {
		t.Helper()
		var id uuid.UUID
		var language, gotKey, kind, skill, level, unit string
		var created time.Time
		err := old.QueryRow(ctx, "legacy_lexical_test_upsert", ids.New(), key, now).Scan(&id, &language, &gotKey, &kind, &skill, &level, &unit, &created)
		if err != nil || id != want || gotKey != key || language != "en" {
			t.Fatalf("old prepared upsert %s: id %s, want %s: %v", key, id, want, err)
		}
	}
	checkOldWriter("a1-to-be", grammarID)

	// The migration must wait for an old writer already holding a table lock.
	oldTx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer oldTx.Rollback(ctx)
	if _, err := oldTx.Exec(ctx, `UPDATE learning_knowledge_items SET unit=unit WHERE id=$1`, grammarID); err != nil {
		t.Fatal(err)
	}
	finished := make(chan error, 1)
	go func() { finished <- goose.UpToContext(ctx, sqlDB, ".", 40) }()
	select {
	case err := <-finished:
		t.Fatalf("migration did not wait for old writer: %v", err)
	case <-time.After(150 * time.Millisecond):
	}
	if err := oldTx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err := <-finished; err != nil {
		t.Fatalf("up to 40: %v", err)
	}
	checkOldWriter("a1-to-be", grammarID)

	checkPreserved := func() {
		t.Helper()
		legacy.check(t, ctx, pool, "lexical migration")
		var n int
		err := pool.QueryRow(ctx, `SELECT count(*) FROM learning_assessment_section_evidence
			WHERE test_id=$1 AND question_key='grammar-q' AND evidence_id=$2`, testID, attemptID).Scan(&n)
		if err != nil || n != 1 {
			t.Fatalf("assessment evidence changed: %d %v", n, err)
		}
		var answered int
		err = pool.QueryRow(ctx, `SELECT answered FROM learning_assessment_sections WHERE test_id=$1 AND skill='grammar'`, testID).Scan(&answered)
		if err != nil || answered != 1 {
			t.Fatalf("assessment section changed: %d %v", answered, err)
		}
	}
	checkPreserved()

	// Roll back 0040 only while no lexical rows exist, then expand again.
	if err := goose.DownContext(ctx, sqlDB, "."); err != nil {
		t.Fatalf("empty 0040 down: %v", err)
	}
	if v, _ := goose.GetDBVersionContext(ctx, sqlDB); v != 39 {
		t.Fatalf("down left version %d", v)
	}
	checkOldWriter("a1-to-be", grammarID)
	checkPreserved()
	if err := goose.UpToContext(ctx, sqlDB, ".", 40); err != nil {
		t.Fatalf("0040 up again: %v", err)
	}
	checkOldWriter("a1-to-be", grammarID)

	lexeme := ids.New()
	newTx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer newTx.Rollback(ctx)
	if _, err := newTx.Exec(ctx, `INSERT INTO learning_knowledge_items (id,language,key,kind,skill,cefr_level,unit,created_at)
		VALUES ($1,'en','lexeme-family-mother','lexeme','vocabulary','A1','family',now())`, lexeme); err != nil {
		t.Fatal(err)
	}
	rollback := make(chan error, 1)
	go func() { rollback <- goose.DownContext(ctx, sqlDB, ".") }()
	select {
	case err := <-rollback:
		t.Fatalf("rollback did not wait for concurrent import: %v", err)
	case <-time.After(150 * time.Millisecond):
	}
	if err := newTx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err := <-rollback; err == nil {
		t.Fatal("rollback accepted a concurrently committed lexical identity")
	}
	mustExecSection(t, ctx, pool, `INSERT INTO learning_lexical_sources
		(item_id,explanation_language,source_topic_key,source_word,source_translation,sense_context,lexicon_version)
		VALUES ($1,'ru','a1-vocab-people','mother','мама','член семьи','lexicon-en-ru-v1')`, lexeme)
	if err := goose.DownContext(ctx, sqlDB, "."); err == nil {
		t.Fatal("rollback discarded lexical provenance")
	}
	if v, _ := goose.GetDBVersionContext(ctx, sqlDB); v != 40 {
		t.Fatalf("failed down changed version to %d", v)
	}
	checkOldWriter("a1-to-be", grammarID)
	checkOldWriter("lexeme-family-mother", lexeme)
	checkPreserved()

	for _, stmt := range []string{
		`UPDATE learning_knowledge_items SET key='reassigned' WHERE id=$1`,
		`UPDATE learning_knowledge_items SET language='es' WHERE id=$1`,
		`UPDATE learning_knowledge_items SET id=gen_random_uuid() WHERE id=$1`,
		`UPDATE learning_knowledge_items SET kind='topic' WHERE id=$1`,
		`UPDATE learning_knowledge_items SET skill='grammar' WHERE id=$1`,
	} {
		if _, err := pool.Exec(ctx, stmt, lexeme); err == nil {
			t.Fatalf("accepted lexical identity reassignment: %s", stmt)
		}
	}
	if _, err := pool.Exec(ctx, `UPDATE learning_knowledge_items SET kind='lexeme', skill='vocabulary' WHERE id=$1`, grammarID); err == nil {
		t.Fatal("existing grammar identity was silently converted to a lexeme")
	}
	if _, err := pool.Exec(ctx, `INSERT INTO learning_knowledge_items (id,language,key,kind,skill,cefr_level,created_at)
		VALUES ($1,'en','invalid-lexeme','lexeme','grammar','A1',now())`, ids.New()); err == nil {
		t.Fatal("lexeme accepted a non-vocabulary skill")
	}
	if _, err := pool.Exec(ctx, `INSERT INTO learning_lexical_sources
		(item_id,explanation_language,source_topic_key,source_word,source_translation,sense_context,lexicon_version)
		VALUES ($1,'ru','a1-to-be','be','быть','verb','test')`, grammarID); err == nil {
		t.Fatal("lexical source accepted a grammar item")
	}
	if _, err := pool.Exec(ctx, `DELETE FROM learning_knowledge_items WHERE id=$1`, lexeme); err == nil {
		t.Fatal("deleted a lexical identity with existing provenance")
	}
	var count int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM learning_lexical_sources WHERE item_id=$1`, lexeme).Scan(&count); err != nil || count != 1 {
		t.Fatalf("lexical source missing after rejected rollback: %d %v", count, err)
	}
}
