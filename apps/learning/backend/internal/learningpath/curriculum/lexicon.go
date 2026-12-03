package curriculum

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"regexp"
	"slices"
	"strings"

	"golang.org/x/text/unicode/norm"

	"learning_app/backend/internal/learningpath/placement"
)

// Lexeme is an explicitly keyed word sense, linked to a source library topic.
// Keys are immutable within the studied language; text and level are not IDs.
// This small, unpublished P1 seed is not a comprehensive or calibrated lexicon.
type Lexeme struct {
	Key         string          `json:"key"`
	TopicID     string          `json:"topicId"`
	Word        string          `json:"word"`
	Translation string          `json:"translation"`
	Context     string          `json:"context"`
	Category    string          `json:"category"`
	Accepted    []string        `json:"accepted"`
	Band        placement.Level `json:"-"`
	Objective   string          `json:"-"`
}

const LexiconVersion = "lexicon-en-ru-v1"

//go:embed lexicon/en_ru_v1.json
var englishRussianLexicon []byte

var lexemeKeyPattern = regexp.MustCompile(`^lexeme-[a-z0-9]+(?:-[a-z0-9]+)*$`)

// Lexicon returns a validated seed. It is not a runtime capability declaration.
func Lexicon(language, explanation string) ([]Lexeme, error) {
	if language != "en" || explanation != "ru" {
		return nil, fmt.Errorf("lexicon is unavailable for %s/%s", language, explanation)
	}
	var entries []Lexeme
	decoder := json.NewDecoder(bytes.NewReader(englishRussianLexicon))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&entries); err != nil {
		return nil, fmt.Errorf("decode lexicon: %w", err)
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		return nil, fmt.Errorf("unexpected trailing lexicon data")
	}
	return ValidateLexicon(language, explanation, entries)
}

// ValidateLexicon resolves each sense to its existing authored source, rejects
// duplicate identities/answers and never derives identity from a translation or
// list position. Human review is still required for senses and alternatives.
func ValidateLexicon(language, explanation string, entries []Lexeme) ([]Lexeme, error) {
	if len(entries) == 0 {
		return nil, fmt.Errorf("empty lexicon")
	}
	keys, forms, clues := map[string]bool{}, map[string]string{}, map[string]bool{}
	result := make([]Lexeme, len(entries))
	for i, e := range entries {
		if !lexemeKeyPattern.MatchString(e.Key) || keys[e.Key] || strings.TrimSpace(e.Category) == "" ||
			strings.TrimSpace(e.Context) == "" || strings.TrimSpace(e.Translation) == "" || len(e.Accepted) == 0 {
			return nil, fmt.Errorf("invalid lexical identity at entry %d", i+1)
		}
		keys[e.Key] = true
		clue := lexiconNormalize(e.Translation) + "\n" + lexiconNormalize(e.Context)
		if clues[clue] {
			return nil, fmt.Errorf("duplicate lexical clue for %s", e.Key)
		}
		clues[clue] = true
		topic, ok := Find(language, explanation, e.TopicID)
		if !ok || topic.Skill != "vocabulary" || strings.TrimSpace(topic.Goal) == "" {
			return nil, fmt.Errorf("invalid source topic for %s", e.Key)
		}
		found := false
		for _, w := range topic.Vocabulary {
			if w.Word == e.Word && w.Translation == e.Translation {
				found = true
				break
			}
		}
		if !found || !slices.Contains(e.Accepted, e.Word) {
			return nil, fmt.Errorf("word or key does not match source for %s", e.Key)
		}
		for _, form := range e.Accepted {
			f := lexiconNormalize(form)
			if f == "" || forms[f] != "" {
				return nil, fmt.Errorf("duplicate or empty lexical answer for %s", e.Key)
			}
			forms[f] = e.Key
		}
		e.Band, e.Objective = placement.Level(topic.Level), topic.Goal
		e.Accepted = slices.Clone(e.Accepted)
		result[i] = e
	}
	return result, nil
}

func lexiconNormalize(s string) string {
	s = strings.NewReplacer("’", "'", "‘", "'").Replace(s)
	return norm.NFC.String(strings.Join(strings.Fields(strings.ToLower(s)), " "))
}
