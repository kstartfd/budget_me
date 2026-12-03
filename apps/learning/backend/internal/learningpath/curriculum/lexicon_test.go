package curriculum

import (
	"slices"
	"testing"
)

func TestLexiconHasStableSenseKeysAndCanonicalSources(t *testing.T) {
	entries, err := Lexicon("en", "ru")
	if err != nil {
		t.Fatal(err)
	}
	type sense struct{ word, topic, context string }
	want := map[string]sense{
		"lexeme-family-mother":  {"mother", "a1-vocab-people", "член семьи"},
		"lexeme-family-father":  {"father", "a1-vocab-people", "член семьи"},
		"lexeme-family-sister":  {"sister", "a1-vocab-people", "член семьи"},
		"lexeme-family-brother": {"brother", "a1-vocab-people", "член семьи"},
		"lexeme-food-bread":     {"bread", "a1-vocab-food", "продукт питания"},
		"lexeme-food-milk":      {"milk", "a1-vocab-food", "напиток"},
		"lexeme-food-breakfast": {"breakfast", "a1-vocab-food", "приём пищи"},
		"lexeme-food-dinner":    {"dinner", "a1-vocab-food", "приём пищи"},
		"lexeme-time-morning":   {"morning", "a1-vocab-daily", "время суток"},
		"lexeme-time-evening":   {"evening", "a1-vocab-daily", "время суток"},
		"lexeme-time-weekend":   {"weekend", "a1-vocab-daily", "часть недели"},
		"lexeme-time-early":     {"early", "a1-vocab-daily", "о времени"},
	}
	if len(entries) != len(want) {
		t.Fatalf("got %d lexical identities, want %d", len(entries), len(want))
	}
	for _, e := range entries {
		if want[e.Key] != (sense{e.Word, e.TopicID, e.Context}) || e.Band != "A1" || e.Objective == "" {
			t.Fatalf("unexpected identity or source: %+v", e)
		}
		delete(want, e.Key)
	}
	if len(want) != 0 {
		t.Fatalf("missing identities: %v", want)
	}
	for _, pair := range [][2]string{{"en", "en"}, {"es", "ru"}, {"fr", "ru"}} {
		if _, err := Lexicon(pair[0], pair[1]); err == nil {
			t.Fatalf("unexpected seed for %v", pair)
		}
	}
}

func TestLexiconRejectsAmbiguousIdentityOrBrokenSource(t *testing.T) {
	base, err := Lexicon("en", "ru")
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name string
		edit func([]Lexeme)
	}{
		{"duplicate key", func(es []Lexeme) { es[1].Key = es[0].Key }},
		{"invalid key", func(es []Lexeme) { es[0].Key = "a1-" + es[0].Word }},
		{"missing topic", func(es []Lexeme) { es[0].TopicID = "missing" }},
		{"wrong word", func(es []Lexeme) { es[0].Word = "unrelated" }},
		{"wrong translation", func(es []Lexeme) { es[0].Translation = "другая" }},
		{"missing canonical accepted form", func(es []Lexeme) { es[0].Accepted = []string{"mom"} }},
		{"shared answer", func(es []Lexeme) { es[1].Accepted = append(es[1].Accepted, "  MoM ") }},
		{"duplicate answer", func(es []Lexeme) { es[1].Accepted = append(es[1].Accepted, "DAD") }},
		{"missing context", func(es []Lexeme) { es[0].Context = " " }},
		{"missing category", func(es []Lexeme) { es[0].Category = "" }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			copy := slices.Clone(base)
			for i := range copy {
				copy[i].Accepted = slices.Clone(copy[i].Accepted)
			}
			tc.edit(copy)
			if _, err := ValidateLexicon("en", "ru", copy); err == nil {
				t.Fatal("accepted invalid lexical source or identity")
			}
		})
	}
	if _, err := ValidateLexicon("en", "ru", nil); err == nil {
		t.Fatal("accepted an empty catalog")
	}
}
