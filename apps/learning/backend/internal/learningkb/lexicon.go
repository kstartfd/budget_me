// Package learningkb owns the initial persistent knowledge-base imports.
package learningkb

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"learning_app/backend/internal/clock"
	"learning_app/backend/internal/db"
	"learning_app/backend/internal/ids"
	"learning_app/backend/internal/learningpath/curriculum"
)

// ImportReport reports actual inserts and provides stable IDs keyed by the
// language-specific lexical key. It is not an assessment or user-facing API.
type ImportReport struct {
	Added    int
	Existing int
	ItemIDs  map[string]uuid.UUID
}

type Importer struct {
	pool  *pgxpool.Pool
	clock clock.Clock
}

func NewImporter(pool *pgxpool.Pool, clk clock.Clock) Importer {
	return Importer{pool: pool, clock: clk}
}

// ImportLexicon imports only the embedded, unpublished source for this pair.
// Every entry is validated before any write, and the complete import commits in
// one transaction. The bank's answers and questions are not made public.
func (i Importer) ImportLexicon(ctx context.Context, language, explanation string) (ImportReport, error) {
	entries, err := curriculum.Lexicon(language, explanation)
	if err != nil {
		return ImportReport{}, err
	}
	return i.importEntries(ctx, language, explanation, entries)
}

func (i Importer) importEntries(ctx context.Context, language, explanation string, entries []curriculum.Lexeme) (ImportReport, error) {
	entries, err := curriculum.ValidateLexicon(language, explanation, entries)
	if err != nil {
		return ImportReport{}, fmt.Errorf("validate lexical source: %w", err)
	}
	// Always lock natural keys in the same order, including across simultaneous
	// imports, to avoid deadlocks and preserve a single UUID for each identity.
	slices.SortFunc(entries, func(a, b curriculum.Lexeme) int { return strings.Compare(a.Key, b.Key) })
	tx, err := i.pool.Begin(ctx)
	if err != nil {
		return ImportReport{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := db.New(tx)
	report := ImportReport{ItemIDs: make(map[string]uuid.UUID, len(entries))}
	for _, entry := range entries {
		inserted, err := q.InsertLexicalKnowledgeItem(ctx, db.InsertLexicalKnowledgeItemParams{
			ID: ids.ToPg(ids.New()), Language: language, Key: entry.Key,
			CefrLevel: string(entry.Band), Unit: entry.Category, CreatedAt: db.Time(i.clock.Now()),
		})
		if err != nil {
			return ImportReport{}, fmt.Errorf("insert lexical identity %q: %w", entry.Key, err)
		}
		item, err := q.LockKnowledgeItemByKey(ctx, db.LockKnowledgeItemByKeyParams{Language: language, Key: entry.Key})
		if err != nil {
			return ImportReport{}, fmt.Errorf("read lexical identity %q: %w", entry.Key, err)
		}
		if item.Kind != "lexeme" || item.Skill != "vocabulary" || item.CefrLevel != string(entry.Band) || item.Unit != entry.Category {
			return ImportReport{}, fmt.Errorf("lexical identity %q conflicts with existing knowledge item", entry.Key)
		}
		source := db.InsertLexicalSourceParams{
			ItemID: item.ID, ExplanationLanguage: explanation, SourceTopicKey: entry.TopicID,
			SourceWord: entry.Word, SourceTranslation: entry.Translation,
			SenseContext: entry.Context, LexiconVersion: curriculum.LexiconVersion,
		}
		if inserted == 1 {
			if err := q.InsertLexicalSource(ctx, source); err != nil {
				return ImportReport{}, fmt.Errorf("insert lexical source %q: %w", entry.Key, err)
			}
			report.Added++
		} else {
			existing, err := q.GetLexicalSource(ctx, db.GetLexicalSourceParams{ItemID: item.ID, ExplanationLanguage: explanation})
			if err != nil {
				return ImportReport{}, fmt.Errorf("missing lexical source for existing identity %q: %w", entry.Key, err)
			}
			if existing.SourceTopicKey != source.SourceTopicKey || existing.SourceWord != source.SourceWord ||
				existing.SourceTranslation != source.SourceTranslation || existing.SenseContext != source.SenseContext ||
				existing.LexiconVersion != source.LexiconVersion {
				return ImportReport{}, fmt.Errorf("lexical source for %q conflicts with the existing identity", entry.Key)
			}
			report.Existing++
		}
		report.ItemIDs[entry.Key] = ids.FromPg(item.ID)
	}
	if err := tx.Commit(ctx); err != nil {
		return ImportReport{}, fmt.Errorf("commit lexicon import: %w", err)
	}
	return report, nil
}
