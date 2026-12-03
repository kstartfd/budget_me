// lexicon-import imports the unpublished, source-checked lexical identity seed.
package main

import (
	"context"
	"flag"
	"fmt"
	"os"

	"github.com/jackc/pgx/v5/pgxpool"

	"learning_app/backend/internal/clock"
	"learning_app/backend/internal/learningkb"
	"learning_app/backend/internal/learningpath/curriculum"
)

func main() {
	language := flag.String("language", "en", "studied language")
	explanation := flag.String("explanation", "ru", "source explanation language")
	flag.Parse()
	if flag.NArg() != 0 {
		fmt.Fprintln(os.Stderr, "unexpected positional arguments")
		os.Exit(2)
	}
	if err := run(*language, *explanation); err != nil {
		fmt.Fprintln(os.Stderr, "lexicon-import:", err)
		os.Exit(1)
	}
}

func run(language, explanation string) error {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		return fmt.Errorf("DATABASE_URL is required")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		return err
	}
	defer pool.Close()
	report, err := learningkb.NewImporter(pool, clock.New()).ImportLexicon(ctx, language, explanation)
	if err != nil {
		return err
	}
	fmt.Printf("Imported %s (%s/%s): %d new, %d existing lexical identities; draft only\n",
		curriculum.LexiconVersion, language, explanation, report.Added, report.Existing)
	return nil
}
