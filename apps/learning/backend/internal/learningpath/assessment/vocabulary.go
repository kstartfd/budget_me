package assessment

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"slices"
	"strings"

	"learning_app/backend/internal/learningpath/curriculum"
	"learning_app/backend/internal/learningpath/placement"
)

const vocabularyBlueprintV1 = "vocabulary-foundation-v1"
const VocabularyBlueprintVersion = vocabularyBlueprintV1

// These versions identify the immutable algorithms and source used by an
// unpublished attempt. New algorithms must keep the old implementation or
// reject that version rather than silently regrade historical answers.
const vocabularyBankV1 = "vocabulary-en-ru-v1"
const vocabularyEvaluatorV1 = "vocabulary-keyed-v1"
const VocabularyBankVersion = vocabularyBankV1
const VocabularyEvaluatorVersion = vocabularyEvaluatorV1

// VocabularyBankRevision identifies the actual private bank contents as well
// as their format; distinct wording or keys get distinct persisted revisions.
func VocabularyBankRevision(bank []Question) string {
	data, _ := json.Marshal(bank) // Question contains only JSON-serializable fields.
	sum := sha256.Sum256(data)
	return fmt.Sprintf("%s:%x", vocabularyBankV1, sum)
}

// VocabularyPolicy is an uncalibrated, internal foundation, not a released mode.
func VocabularyPolicy() Policy {
	return Policy{Version: VocabularyBlueprintVersion, DefaultBand: "A1", BatchSize: 6, MinQuestions: 12, MaxQuestions: 30, MinCategories: 3}
}

func validVocabularyPolicy(p Policy) bool {
	return p.Version == vocabularyBlueprintV1 && ValidBand(placement.Level(p.DefaultBand)) &&
		p.BatchSize == 6 && p.MinQuestions >= 12 && p.MaxQuestions >= p.MinQuestions && p.MaxQuestions <= 60 &&
		p.MinCategories >= 3 && p.MinCategories <= 4
}

// VocabularyFoundationMode exists for internal testing only. RuntimeMode and
// AvailableModes deliberately do not expose this incomplete workflow.
func VocabularyFoundationMode(p Policy) (ModeBlueprint, bool) {
	b := ModeBlueprint{Type: SkillAssessment, Version: p.Version, Sections: []SectionBlueprint{{
		Skill: VocabularySkill, Formats: []Format{MultipleChoice, OpenGapFill}, Evaluator: KeyedEvaluator,
		MinQuestions: p.MinQuestions, MaxQuestions: p.MaxQuestions,
	}}}
	return b, validVocabularyPolicy(p) && b.Validate() == nil
}

// VocabularyBank builds two deterministic probes per explicit lexical sense.
// Every distractor is a different sense from the same source category. This
// validates references and keys mechanically; it cannot replace language review.
func VocabularyBank(language, explanation string) ([]Question, error) {
	lexemes, err := curriculum.Lexicon(language, explanation)
	if err != nil {
		return nil, err
	}
	var bank []Question
	fingerprints := map[string]bool{}
	for _, lexeme := range lexemes {
		options := []string{lexeme.Word}
		for _, other := range lexemes {
			if other.Key != lexeme.Key && other.Category == lexeme.Category && other.Band == lexeme.Band && len(options) < 4 {
				options = append(options, other.Word)
			}
		}
		if len(options) != 4 {
			return nil, fmt.Errorf("not enough lexical distractors for %s", lexeme.Key)
		}
		target := Target{ItemKey: lexeme.Key, Category: lexeme.Category,
			Objective: fmt.Sprintf("Узнавать и воспроизводить значение «%s» (%s).", lexeme.Translation, lexeme.Context),
			Skill:     placement.SkillVocabulary, Band: lexeme.Band, Format: MultipleChoice}
		choice := Question{Target: target, Origin: "curated", Content: Content{
			Prompt:  fmt.Sprintf("Выберите английское слово: «%s» (%s).", lexeme.Translation, lexeme.Context),
			Options: options, GradingKey: GradingKey{Answers: []string{lexeme.Word}},
		}}
		target.Format = OpenGapFill
		recall := Question{Target: target, Origin: "curated", Content: Content{
			Prompt:  fmt.Sprintf("Напишите по-английски: «%s» (%s): ___", lexeme.Translation, lexeme.Context),
			Options: []string{}, GradingKey: GradingKey{Answers: slices.Clone(lexeme.Accepted)},
		}}
		for _, q := range []Question{choice, recall} {
			if err := Validate(q.Target, q.Content); err != nil || fingerprints[q.Fingerprint()] {
				return nil, fmt.Errorf("invalid lexical probe for %s", lexeme.Key)
			}
			fingerprints[q.Fingerprint()] = true
			bank = append(bank, q)
		}
	}
	return bank, nil
}

// NewVocabularySectionEngine creates an isolated section; it does not register
// an endpoint, persist attempts, or change advertised assessment capabilities.
func NewVocabularySectionEngine(policy Policy, mode ModeBlueprint, language, explanation string) (SectionEngine, error) {
	bank, err := VocabularyBank(language, explanation)
	if err != nil {
		return SectionEngine{}, err
	}
	return NewVocabularySnapshotEngine(policy, mode, language, explanation, VocabularyBankRevision(bank), VocabularyEvaluatorVersion, bank)
}

// NewVocabularySnapshotEngine rebuilds an attempt from its private, persisted
// bank. It deliberately does not consult the currently deployed curriculum.
func NewVocabularySnapshotEngine(policy Policy, mode ModeBlueprint, language, explanation, bankVersion, evaluatorVersion string, bank []Question) (SectionEngine, error) {
	if !validVocabularyPolicy(policy) || mode.Validate() != nil || mode.Type != SkillAssessment ||
		mode.Version != policy.Version || len(mode.Sections) != 1 || mode.Sections[0].Skill != VocabularySkill ||
		mode.Sections[0].Evaluator != KeyedEvaluator || len(mode.Sections[0].Formats) != 2 ||
		!slices.Contains(mode.Sections[0].Formats, MultipleChoice) || !slices.Contains(mode.Sections[0].Formats, OpenGapFill) ||
		mode.Sections[0].MinQuestions != policy.MinQuestions || mode.Sections[0].MaxQuestions != policy.MaxQuestions {
		return SectionEngine{}, errors.New("invalid vocabulary section blueprint")
	}
	if language != "en" || explanation != "ru" || bankVersion != VocabularyBankRevision(bank) || evaluatorVersion != vocabularyEvaluatorV1 || len(bank) == 0 {
		return SectionEngine{}, errors.New("unsupported vocabulary snapshot version or language")
	}
	seen, targets := map[string]bool{}, map[Target]bool{}
	copyBank := make([]Question, 0, len(bank))
	for _, q := range bank {
		if q.Skill != placement.SkillVocabulary || q.Origin != "curated" || !ValidBand(q.Band) ||
			strings.TrimSpace(q.ItemKey) == "" || strings.TrimSpace(q.Category) == "" || strings.TrimSpace(q.Objective) == "" ||
			(q.Format != MultipleChoice && q.Format != OpenGapFill) || len(q.PartialAnswers) != 0 ||
			Validate(q.Target, q.Content) != nil || seen[q.Fingerprint()] || targets[q.Target] {
			return SectionEngine{}, errors.New("invalid vocabulary bank snapshot")
		}
		seen[q.Fingerprint()], targets[q.Target] = true, true
		copyBank = append(copyBank, cloneQuestion(q))
	}
	return SectionEngine{policy: policy, mode: mode, bank: copyBank, language: language}, nil
}

func cloneQuestion(q Question) Question {
	q.Options = slices.Clone(q.Options)
	q.Answers = slices.Clone(q.Answers)
	q.PartialAnswers = slices.Clone(q.PartialAnswers)
	return q
}

// A sense is never presented twice within an assessment: a choice would expose
// its answer and make a subsequent recall probe dependent on that exposure.
func vocabularySelect(bank []Question, band placement.Level, count int, seen map[string]bool, counts map[string]int) []Question {
	used, categories := map[string]bool{}, map[string]int{}
	exposed := map[string]bool{}
	for _, q := range bank {
		if seen[q.Fingerprint()] {
			exposed[q.ItemKey] = true
		}
	}
	out := make([]Question, 0, count)
	for i := 0; i < count; i++ {
		format := MultipleChoice
		if i%2 == 1 {
			format = OpenGapFill
		}
		best := -1
		for j, q := range bank {
			if q.Band != band || q.Format != format || used[q.ItemKey] || exposed[q.ItemKey] || counts[q.ItemKey] > 0 {
				continue
			}
			if best < 0 || categories[q.Category] < categories[bank[best].Category] {
				best = j
			}
		}
		if best < 0 {
			break
		}
		q := bank[best]
		out = append(out, cloneQuestion(q))
		used[q.ItemKey] = true
		categories[q.Category]++
	}
	return out
}

func (e SectionEngine) issueVocabulary(band placement.Level, issued int, seen map[string]bool, counts map[string]int) ([]Question, error) {
	if issued < 0 || !ValidBand(band) || seen == nil {
		return nil, ErrQuestionAllocation
	}
	count := min(e.policy.BatchSize, e.policy.MaxQuestions-issued)
	if count <= 0 {
		return nil, ErrQuestionAllocation
	}
	questions := vocabularySelect(e.bank, band, count, seen, counts)
	if len(questions) != count {
		return nil, ErrQuestionAllocation
	}
	for i := range questions {
		for j := len(questions[i].Options) - 1; j > 0; j-- {
			n, err := rand.Int(rand.Reader, big.NewInt(int64(j+1)))
			if err != nil {
				return nil, fmt.Errorf("shuffle vocabulary options: %w", err)
			}
			k := int(n.Int64())
			questions[i].Options[j], questions[i].Options[k] = questions[i].Options[k], questions[i].Options[j]
		}
	}
	for _, q := range questions {
		seen[q.Fingerprint()] = true
	}
	return questions, nil
}

func sameStrings(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	a, b = slices.Clone(a), slices.Clone(b)
	slices.Sort(a)
	slices.Sort(b)
	return slices.Equal(a, b)
}

// A syntactically valid generated question is not necessarily a valid lexical
// question. Require the exact assigned sense, clue and curated accepted forms;
// option order may change, but neither an answer nor a distractor may change.
func (e SectionEngine) validateVocabularyQuestion(q Question) error {
	if q.Origin != "curated" || Validate(q.Target, q.Content) != nil {
		return errors.New("invalid vocabulary question")
	}
	for _, canonical := range e.bank {
		if q.Target == canonical.Target && q.Text == canonical.Text && q.Prompt == canonical.Prompt &&
			sameStrings(q.Options, canonical.Options) && sameStrings(q.Answers, canonical.Answers) &&
			sameStrings(q.PartialAnswers, canonical.PartialAnswers) {
			return nil
		}
	}
	return errors.New("vocabulary question does not match its lexical sense and key")
}

// sanitizeVocabulary excludes foreign, assisted and repeated senses from
// adaptive evidence, including a recall after a previously exposed choice.
func (e SectionEngine) sanitizeVocabulary(batches []Batch) []Batch {
	allowed := make(map[Target]bool, len(e.bank))
	for _, q := range e.bank {
		allowed[q.Target] = true
	}
	seen, evidence := map[string]bool{}, map[string]bool{}
	out := make([]Batch, len(batches))
	for i, batch := range batches {
		out[i] = batch
		out[i].Observations = slices.Clone(batch.Observations)
		for j := range out[i].Observations {
			o := &out[i].Observations[j]
			if !allowed[o.Target] || o.Band != batch.Band || o.Origin != "curated" || o.Outcome == PartialCredit ||
				o.EvidenceID == "" || evidence[o.EvidenceID] || seen[o.ItemKey] {
				o.Repeated = true
			}
			seen[o.ItemKey] = true
			if o.EvidenceID != "" {
				evidence[o.EvidenceID] = true
			}
		}
	}
	return out
}

func vocabularySignal(batch Batch) signal {
	if batch.Issued != 6 || len(batch.Observations) != batch.Issued {
		return inconclusive
	}
	var possible, correct, incorrect float64
	recognition, recall := 0, 0
	categories := map[string]bool{}
	for _, o := range batch.Observations {
		weight := 1.0
		switch o.Format {
		case MultipleChoice:
			weight = 0.4
		case OpenGapFill:
		default:
			return inconclusive
		}
		possible += weight
		if !o.Usable() {
			continue
		}
		if o.Format == MultipleChoice {
			recognition++
		} else {
			recall++
		}
		categories[o.Category] = true
		switch o.Outcome {
		case Correct:
			correct += weight
		case Incorrect:
			incorrect += weight
		}
	}
	if recognition < 2 || recall < 2 || len(categories) < 2 {
		return inconclusive
	}
	switch {
	case correct/possible >= 0.8:
		return positive
	case incorrect/possible >= 2.0/3.0:
		return negative
	default:
		return inconclusive
	}
}

func vocabularyCoverage(batches []Batch) bool {
	recognition, recall := 0, 0
	for _, batch := range batches {
		for _, o := range batch.Observations {
			if !o.Usable() {
				continue
			}
			switch o.Format {
			case MultipleChoice:
				recognition++
			case OpenGapFill:
				recall++
			}
		}
	}
	return recognition >= 4 && recall >= 4
}

func (e SectionEngine) decideVocabulary(current placement.Level, batches []Batch) Decision {
	if !ValidBand(current) {
		return Decision{StopReason: "item_bank_exhausted"}
	}
	for _, batch := range batches {
		if batch.Issued <= 0 || len(batch.Observations) != batch.Issued {
			return Decision{Next: current} // do not adapt while a batch is incomplete
		}
	}
	clean := e.sanitizeVocabulary(batches)
	d := decide(e.policy, current, clean, vocabularySignal, vocabularyCoverage)
	if d.StopReason != "" {
		return d
	}
	seen, counts := map[string]bool{}, map[string]int{}
	issued := 0
	for _, batch := range clean {
		issued += batch.Issued
		for _, o := range batch.Observations {
			counts[o.ItemKey]++
		}
	}
	needed := min(e.policy.BatchSize, e.policy.MaxQuestions-issued)
	if needed <= 0 || len(vocabularySelect(e.bank, d.Next, needed, seen, counts)) != needed {
		d.StopReason = "item_bank_exhausted"
	}
	return d
}

func (e SectionEngine) vocabularyResult(batches []Batch, d Decision) (Result, error) {
	clean := e.sanitizeVocabulary(batches)
	current := placement.Level(e.policy.DefaultBand)
	if len(clean) > 0 {
		current = clean[len(clean)-1].Band
	}
	derived := e.decideVocabulary(current, batches)
	if d.Conflict != derived.Conflict || d.Enough && (!derived.Enough || d.Range == nil || d.StopReason != "difficulty_boundary") ||
		d.Range != nil && (derived.Range == nil || *d.Range != *derived.Range) {
		return Result{}, errors.New("vocabulary result exceeds available independent evidence")
	}
	// Do not put missing, duplicate or unrelated evidence IDs into a result.
	// Valid assisted/repeated/skipped observations remain visible for audit.
	allowed, evidence := map[Target]bool{}, map[string]bool{}
	for _, q := range e.bank {
		allowed[q.Target] = true
	}
	for i := range clean {
		filtered := make([]Observation, 0, len(clean[i].Observations))
		for _, o := range clean[i].Observations {
			if o.EvidenceID == "" || evidence[o.EvidenceID] || !allowed[o.Target] || o.Band != clean[i].Band || o.Origin != "curated" {
				continue
			}
			evidence[o.EvidenceID] = true
			filtered = append(filtered, o)
		}
		clean[i].Observations = filtered
	}
	result := summarize(e.policy, e.language, e.bank, clean, d, VocabularySkill)
	probes := []ProbeResult{{Mode: "recognition"}, {Mode: "recall"}}
	for _, batch := range clean {
		for _, o := range batch.Observations {
			if !o.Usable() {
				continue
			}
			i := 0
			if o.Format == OpenGapFill {
				i = 1
			}
			probes[i].Usable++
			if o.Outcome == Correct {
				probes[i].Correct++
			}
		}
	}
	result.Sections[0].ProbeResults = probes
	return result, nil
}
