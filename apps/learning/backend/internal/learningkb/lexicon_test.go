package learningkb

import (
	"context"
	"database/sql"
	"net/url"
	"os"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"

	"learning_app/backend/internal/clock"
	"learning_app/backend/internal/ids"
	"learning_app/backend/internal/learningpath/curriculum"
	"learning_app/backend/migrations"
)

func lexiconTestPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	base := os.Getenv("DATABASE_URL")
	if base == "" {
		t.Skip("DATABASE_URL not set")
	}
	ctx := context.Background()
	admin, err := pgxpool.New(ctx, base)
	if err != nil {
		t.Fatal(err)
	}
	name := "lexicon_test_" + uuid.NewString()[:8]
	if _, err := admin.Exec(ctx, "CREATE DATABASE "+name); err != nil {
		admin.Close()
		t.Fatalf("create scratch database: %v", err)
	}
	u, err := url.Parse(base)
	if err != nil {
		t.Fatal(err)
	}
	u.Path = "/" + name
	sqlDB, err := sql.Open("pgx", u.String())
	if err != nil {
		t.Fatal(err)
	}
	pool, err := pgxpool.New(ctx, u.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		pool.Close()
		_ = sqlDB.Close()
		_, _ = admin.Exec(ctx, "DROP DATABASE IF EXISTS "+name+" WITH (FORCE)")
		admin.Close()
	})
	goose.SetBaseFS(migrations.FS)
	if err := goose.SetDialect("postgres"); err != nil {
		t.Fatal(err)
	}
	if err := goose.UpToContext(ctx, sqlDB, ".", 40); err != nil {
		t.Fatalf("migrate scratch database: %v", err)
	}
	return pool
}

func TestLexiconImportIsIdempotentAndSourceLinked(t *testing.T) {
	ctx := context.Background()
	pool := lexiconTestPool(t)
	importer := NewImporter(pool, clock.New())
	first, err := importer.ImportLexicon(ctx, "en", "ru")
	if err != nil || first.Added != 12 || first.Existing != 0 || len(first.ItemIDs) != 12 {
		t.Fatalf("first import: %+v %v", first, err)
	}
	entries, err := curriculum.Lexicon("en", "ru")
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range entries {
		var id uuid.UUID
		var kind, skill, band, category, topic, word, translation, sense, version string
		err := pool.QueryRow(ctx, `SELECT i.id,i.kind,i.skill,i.cefr_level,i.unit,s.source_topic_key,s.source_word,
			s.source_translation,s.sense_context,s.lexicon_version
			FROM learning_knowledge_items i JOIN learning_lexical_sources s ON s.item_id=i.id
			WHERE i.language='en' AND i.key=$1 AND s.explanation_language='ru'`, entry.Key).
			Scan(&id, &kind, &skill, &band, &category, &topic, &word, &translation, &sense, &version)
		if err != nil || id == uuid.Nil || id != first.ItemIDs[entry.Key] || kind != "lexeme" || skill != "vocabulary" ||
			band != string(entry.Band) || category != entry.Category || topic != entry.TopicID || word != entry.Word ||
			translation != entry.Translation || sense != entry.Context || version != curriculum.LexiconVersion {
			t.Fatalf("identity/source for %s: %s %s %s %s %s %s %s %s %s %s %v", entry.Key, id, kind, skill, band, category, topic, word, translation, sense, version, err)
		}
	}
	second, err := importer.ImportLexicon(ctx, "en", "ru")
	if err != nil || second.Added != 0 || second.Existing != 12 {
		t.Fatalf("second import: %+v %v", second, err)
	}
	for key, id := range first.ItemIDs {
		if second.ItemIDs[key] != id {
			t.Fatalf("%s changed UUID from %s to %s", key, id, second.ItemIDs[key])
		}
	}
	// The natural key includes the studied language. This synthetic row stays
	// inside the scratch database and is not imported as assessment content.
	otherLanguageID := ids.New()
	key := "lexeme-family-mother"
	if _, err := pool.Exec(ctx, `INSERT INTO learning_knowledge_items (id,language,key,kind,skill,cefr_level,unit,created_at)
		VALUES ($1,'es',$2,'lexeme','vocabulary','A1','family',now())`, otherLanguageID, key); err != nil {
		t.Fatalf("same key in another language: %v", err)
	}
	if first.ItemIDs[key] == otherLanguageID {
		t.Fatal("different studied languages share one identity")
	}
	var evidence, assessments, states int
	if err := pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM learning_evidence), (SELECT count(*) FROM learning_path_tests), (SELECT count(*) FROM learner_item_state)`).Scan(&evidence, &assessments, &states); err != nil || evidence != 0 || assessments != 0 || states != 0 {
		t.Fatalf("import invented user results: %d %d %d %v", evidence, assessments, states, err)
	}
}

func TestLexiconConcurrentImportsKeepOneID(t *testing.T) {
	ctx := context.Background()
	pool := lexiconTestPool(t)
	importer := NewImporter(pool, clock.New())
	const workers = 4
	start := make(chan struct{})
	type result struct {
		report ImportReport
		err    error
	}
	results := make(chan result, workers)
	var wg sync.WaitGroup
	for range workers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			report, err := importer.ImportLexicon(ctx, "en", "ru")
			results <- result{report, err}
		}()
	}
	close(start)
	wg.Wait()
	close(results)
	var first map[string]uuid.UUID
	added, existing := 0, 0
	for r := range results {
		if r.err != nil {
			t.Fatalf("concurrent import: %v", r.err)
		}
		added += r.report.Added
		existing += r.report.Existing
		if first == nil {
			first = r.report.ItemIDs
		}
		for key, id := range r.report.ItemIDs {
			if first[key] != id {
				t.Fatalf("concurrent UUID mismatch for %s", key)
			}
		}
	}
	if added != 12 || existing != (workers-1)*12 {
		t.Fatalf("unexpected concurrent counts: added=%d existing=%d", added, existing)
	}
}

func TestLexiconRejectsInvalidSourceBeforeWriting(t *testing.T) {
	ctx := context.Background()
	pool := lexiconTestPool(t)
	importer := NewImporter(pool, clock.New())
	original, err := curriculum.Lexicon("en", "ru")
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name string
		edit func([]curriculum.Lexeme)
	}{
		{"missing topic", func(es []curriculum.Lexeme) { es[0].TopicID = "unknown" }},
		{"wrong translation", func(es []curriculum.Lexeme) { es[0].Translation = "not in source" }},
		{"duplicate key", func(es []curriculum.Lexeme) { es[1].Key = es[0].Key }},
		{"duplicate answer", func(es []curriculum.Lexeme) { es[1].Accepted = append(es[1].Accepted, es[0].Accepted[0]) }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			entries := slices.Clone(original)
			for i := range entries {
				entries[i].Accepted = slices.Clone(entries[i].Accepted)
			}
			tc.edit(entries)
			if _, err := importer.importEntries(ctx, "en", "ru", entries); err == nil {
				t.Fatal("invalid source was imported")
			}
			assertLexicalCounts(t, ctx, pool, 0, 0)
		})
	}
	if _, err := importer.ImportLexicon(ctx, "es", "ru"); err == nil {
		t.Fatal("unsupported pair imported")
	}
	assertLexicalCounts(t, ctx, pool, 0, 0)
}

func TestLexiconConflictRollsBackWholeImport(t *testing.T) {
	ctx := context.Background()
	pool := lexiconTestPool(t)
	importer := NewImporter(pool, clock.New())
	// Sort order puts this conflict after other entries; none of those writes may survive.
	key := "lexeme-time-weekend"
	id := ids.New()
	if _, err := pool.Exec(ctx, `INSERT INTO learning_knowledge_items (id,language,key,kind,skill,cefr_level,unit,created_at)
		VALUES ($1,'en',$2,'topic','vocabulary','A1','legacy',now())`, id, key); err != nil {
		t.Fatal(err)
	}
	if _, err := importer.ImportLexicon(ctx, "en", "ru"); err == nil || !strings.Contains(err.Error(), "conflicts") {
		t.Fatalf("expected existing-item conflict: %v", err)
	}
	assertLexicalCounts(t, ctx, pool, 0, 0)
	var gotID uuid.UUID
	var kind, unit string
	if err := pool.QueryRow(ctx, `SELECT id,kind,unit FROM learning_knowledge_items WHERE language='en' AND key=$1`, key).Scan(&gotID, &kind, &unit); err != nil || gotID != id || kind != "topic" || unit != "legacy" {
		t.Fatalf("legacy row changed: %s %s %s %v", gotID, kind, unit, err)
	}
}

func TestLexiconRejectsMissingOrChangedProvenance(t *testing.T) {
	ctx := context.Background()
	pool := lexiconTestPool(t)
	importer := NewImporter(pool, clock.New())
	key := "lexeme-time-weekend"
	id := ids.New()
	if _, err := pool.Exec(ctx, `INSERT INTO learning_knowledge_items (id,language,key,kind,skill,cefr_level,unit,created_at)
		VALUES ($1,'en',$2,'lexeme','vocabulary','A1','time',now())`, id, key); err != nil {
		t.Fatal(err)
	}
	if _, err := importer.ImportLexicon(ctx, "en", "ru"); err == nil || !strings.Contains(err.Error(), "missing lexical source") {
		t.Fatalf("accepted existing lexeme without provenance: %v", err)
	}
	assertLexicalCounts(t, ctx, pool, 1, 0)
	if _, err := pool.Exec(ctx, `INSERT INTO learning_lexical_sources (item_id,explanation_language,source_topic_key,source_word,source_translation,sense_context,lexicon_version)
		VALUES ($1,'ru','a1-vocab-daily','wrong','выходные','часть недели','lexicon-en-ru-v1')`, id); err != nil {
		t.Fatal(err)
	}
	if _, err := importer.ImportLexicon(ctx, "en", "ru"); err == nil || !strings.Contains(err.Error(), "conflicts") {
		t.Fatalf("accepted changed provenance: %v", err)
	}
	assertLexicalCounts(t, ctx, pool, 1, 1)
	var word string
	if err := pool.QueryRow(ctx, `SELECT source_word FROM learning_lexical_sources WHERE item_id=$1`, id).Scan(&word); err != nil || word != "wrong" {
		t.Fatalf("conflicting provenance was overwritten: %q %v", word, err)
	}
}

func assertLexicalCounts(t *testing.T, ctx context.Context, pool *pgxpool.Pool, items, sources int) {
	t.Helper()
	var gotItems, gotSources int
	if err := pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM learning_knowledge_items WHERE kind='lexeme'), (SELECT count(*) FROM learning_lexical_sources)`).Scan(&gotItems, &gotSources); err != nil || gotItems != items || gotSources != sources {
		t.Fatalf("lexical rows = %d/%d, want %d/%d: %v", gotItems, gotSources, items, sources, err)
	}
}
