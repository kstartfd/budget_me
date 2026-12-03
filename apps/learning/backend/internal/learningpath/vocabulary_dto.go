package learningpath

// This projection is not registered with any HTTP route. It deliberately does
// not embed the internal assessment result or the grammar question metadata.
// A future public handler must call this mapper, not serialize the store value.

import (
	"errors"
	"slices"
	"time"

	"github.com/google/uuid"

	"learning_app/backend/internal/learningpath/assessment"
	"learning_app/backend/internal/learningpath/commands"
	"learning_app/backend/internal/learningpath/placement"
)

type vocabularyQuestionResponse struct {
	Key     string            `json:"key"`
	Version string            `json:"version"`
	Skill   string            `json:"skill"`
	Type    assessment.Format `json:"type"`
	Text    string            `json:"text"`
	Prompt  string            `json:"prompt"`
	Options []string          `json:"options"`
}

type vocabularyRangeResponse struct {
	Lower    string `json:"lower"`
	Upper    string `json:"upper"`
	Boundary string `json:"boundary"`
}

type vocabularySkillEstimateResponse struct {
	Skill           string                   `json:"skill"`
	DifficultyRange *vocabularyRangeResponse `json:"difficultyRange"`
	UsableEvidence  int                      `json:"usableEvidence"`
}

type vocabularySectionResultResponse struct {
	Skill               string                   `json:"skill"`
	Status              string                   `json:"status"`
	StopReason          string                   `json:"stopReason"`
	EvidenceSufficiency string                   `json:"evidenceSufficiency"`
	DifficultyRange     *vocabularyRangeResponse `json:"difficultyRange"`
	UsableEvidence      int                      `json:"usableEvidence"`
	Answered            int                      `json:"answered"`
	Skipped             int                      `json:"skipped"`
	Issued              int                      `json:"issued"`
}

type vocabularyResultResponse struct {
	AssessmentID        string                            `json:"assessmentId"`
	LearnerProfileID    string                            `json:"learnerProfileId"`
	AssessmentType      string                            `json:"assessmentType"`
	BlueprintVersion    string                            `json:"blueprintVersion"`
	StopReason          string                            `json:"stopReason"`
	DifficultyRange     *vocabularyRangeResponse          `json:"difficultyRange"`
	EvidenceSufficiency string                            `json:"evidenceSufficiency"`
	ConflictingEvidence bool                              `json:"conflictingEvidence"`
	SkillEstimates      []vocabularySkillEstimateResponse `json:"skillEstimates"`
	Sections            []vocabularySectionResultResponse `json:"sections"`
	UnassessedSkills    []string                          `json:"unassessedSkills"`
	Answered            int                               `json:"answered"`
	Skipped             int                               `json:"skipped"`
	Issued              int                               `json:"issued"`
}

type vocabularySectionProgressResponse struct {
	ID           string                           `json:"id"`
	Skill        string                           `json:"skill"`
	Position     int                              `json:"position"`
	Status       string                           `json:"status"`
	CurrentBand  string                           `json:"currentBand"`
	Batch        int32                            `json:"batch"`
	Answered     int                              `json:"answered"`
	Skipped      int                              `json:"skipped"`
	Issued       int                              `json:"issued"`
	MaxQuestions int                              `json:"maxQuestions"`
	StopReason   string                           `json:"stopReason,omitempty"`
	Result       *vocabularySectionResultResponse `json:"result,omitempty"`
}

type vocabularyAssessmentProgressResponse struct {
	Type             string                              `json:"type"`
	Status           string                              `json:"status"`
	LearnerProfileID string                              `json:"learnerProfileId"`
	Batch            int32                               `json:"batch"`
	Answered         int                                 `json:"answered"`
	Skipped          int                                 `json:"skipped"`
	Issued           int                                 `json:"issued"`
	MaxQuestions     int                                 `json:"maxQuestions"`
	AvailableActions []string                            `json:"availableActions"`
	StopReason       string                              `json:"stopReason,omitempty"`
	Sections         []vocabularySectionProgressResponse `json:"sections"`
	Result           *vocabularyResultResponse           `json:"result,omitempty"`
}

// Keep the legacy envelope fields needed by its parser. LevelReached, Passed
// and Correct below are constant compatibility placeholders, not measurements.
type vocabularyTestResponse struct {
	ID                  string                               `json:"id"`
	Kind                string                               `json:"kind"`
	Language            string                               `json:"language"`
	TranslationLanguage string                               `json:"translationLanguage"`
	Level               string                               `json:"level"`
	StartLevel          string                               `json:"startLevel"`
	LevelReached        string                               `json:"levelReached"`
	Passed              bool                                 `json:"passed"`
	Status              string                               `json:"status"`
	Questions           []vocabularyQuestionResponse         `json:"questions"`
	Asked               int                                  `json:"asked"`
	Correct             int                                  `json:"correct"`
	Needed              int                                  `json:"needed"`
	CreatedAt           time.Time                            `json:"createdAt"`
	CompletedAt         *time.Time                           `json:"completedAt"`
	Assessment          vocabularyAssessmentProgressResponse `json:"assessment"`
}

// vocabularyAssessmentDTO maps only the named, public vocabulary fields. It
// never serializes a raw Question, Result, bank snapshot or lexical identity.
func vocabularyAssessmentDTO(p commands.VocabularyProgress) (vocabularyTestResponse, error) {
	if p.ID == uuid.Nil || p.SectionID == uuid.Nil || p.LearnerProfileID == uuid.Nil ||
		p.Language != "en" || p.TranslationLanguage != "ru" || p.BlueprintVersion != assessment.VocabularyBlueprintVersion ||
		!assessment.ValidBand(placement.Level(p.CurrentBand)) || !assessment.ValidBand(placement.Level(p.StartBand)) ||
		p.Batch < 0 || p.Skipped < 0 || p.Answered < p.Skipped || p.Issued < p.Answered ||
		p.MaxQuestions <= 0 || p.Issued > p.MaxQuestions || p.Needed < 0 || p.Needed > p.Issued || p.CreatedAt.IsZero() {
		return vocabularyTestResponse{}, errors.New("invalid vocabulary progress")
	}
	terminal, actions, err := vocabularyActions(p.Status, p.Question != nil, p.Result != nil)
	if err != nil {
		return vocabularyTestResponse{}, err
	}
	if terminal && (p.Status == assessment.Completed || p.Status == assessment.Partial) && (p.Result == nil || p.CompletedAt == nil) {
		return vocabularyTestResponse{}, errors.New("terminal vocabulary result is missing")
	}
	section := vocabularySectionProgressResponse{ID: p.SectionID.String(), Skill: "vocabulary", Position: 0,
		Status: p.Status, CurrentBand: p.CurrentBand, Batch: p.Batch, Answered: p.Answered, Skipped: p.Skipped,
		Issued: p.Issued, MaxQuestions: p.MaxQuestions}
	progress := vocabularyAssessmentProgressResponse{Type: assessment.SkillAssessment, Status: p.Status,
		LearnerProfileID: p.LearnerProfileID.String(), Batch: p.Batch, Answered: p.Answered, Skipped: p.Skipped,
		Issued: p.Issued, MaxQuestions: p.MaxQuestions, AvailableActions: actions}
	response := vocabularyTestResponse{ID: p.ID.String(), Kind: "placement", Language: p.Language,
		TranslationLanguage: p.TranslationLanguage, Level: p.CurrentBand, StartLevel: p.StartBand,
		Status: "in_progress", Questions: []vocabularyQuestionResponse{}, Asked: p.Answered, Needed: p.Needed,
		CreatedAt: p.CreatedAt, Assessment: progress}
	if p.Status == assessment.InProgress && p.Question != nil {
		question, err := vocabularyQuestionDTO(*p.Question)
		if err != nil {
			return vocabularyTestResponse{}, err
		}
		response.Questions = append(response.Questions, question)
	}
	if terminal {
		response.Status = "done"
		if p.CompletedAt != nil {
			completed := *p.CompletedAt
			response.CompletedAt = &completed
		}
		if p.Result != nil {
			result, sectionResult, err := vocabularyResultDTO(p)
			if err != nil {
				return vocabularyTestResponse{}, err
			}
			section.StopReason, section.Result = sectionResult.StopReason, &sectionResult
			response.Assessment.StopReason, response.Assessment.Result = result.StopReason, &result
		}
	}
	response.Assessment.Sections = []vocabularySectionProgressResponse{section}
	return response, nil
}

func vocabularyActions(status string, question, result bool) (bool, []string, error) {
	switch status {
	case assessment.Created, assessment.Evaluating:
		return false, []string{"view_progress"}, nil
	case assessment.InProgress:
		actions := []string{"view_progress", "pause"}
		if question {
			actions = append(actions, "answer", "skip")
		}
		return false, actions, nil
	case assessment.Paused:
		return false, []string{"view_progress", "resume"}, nil
	case assessment.Completed, assessment.Partial:
		return true, []string{"view_result"}, nil
	case assessment.Failed, assessment.Cancelled:
		actions := []string{"view_progress"}
		if result {
			actions = append(actions, "view_result")
		}
		return true, actions, nil
	default:
		return false, nil, errors.New("invalid vocabulary status")
	}
}

func opaqueQuestionID(value string) bool {
	id, err := uuid.Parse(value)
	return err == nil && id != uuid.Nil && id.Variant() == uuid.RFC4122 && (id.Version() == 4 || id.Version() == 7) && id.String() == value
}

func vocabularyQuestionDTO(q commands.VocabularyQuestion) (vocabularyQuestionResponse, error) {
	if !opaqueQuestionID(q.ID) || !opaqueQuestionID(q.Version) || q.ID == q.Version ||
		(q.Format != assessment.MultipleChoice && q.Format != assessment.OpenGapFill) ||
		(q.Format == assessment.MultipleChoice && len(q.Options) != 4) ||
		(q.Format == assessment.OpenGapFill && len(q.Options) != 0) {
		return vocabularyQuestionResponse{}, errors.New("invalid public vocabulary question")
	}
	options := append([]string{}, q.Options...)
	return vocabularyQuestionResponse{Key: q.ID, Version: q.Version, Skill: "vocabulary", Type: q.Format,
		Text: q.Text, Prompt: q.Prompt, Options: options}, nil
}

func vocabularyStopReason(reason string) string {
	switch reason {
	case "difficulty_boundary", "item_bank_exhausted", "max_questions", "learner_stopped", "question_generation_unavailable", "cancelled":
		return reason
	default:
		return "unknown"
	}
}

func vocabularyPublicRange(r *assessment.DifficultyRange) *vocabularyRangeResponse {
	if r == nil {
		return nil
	}
	lo, hi := placement.Index(r.Lower), placement.Index(r.Upper)
	if !assessment.ValidBand(r.Lower) || !assessment.ValidBand(r.Upper) || lo > hi {
		return nil
	}
	switch r.Boundary {
	case "floor":
		if r.Lower != placement.A1 || r.Upper != placement.A1 {
			return nil
		}
	case "ceiling":
		if r.Lower != placement.B2 || r.Upper != placement.B2 {
			return nil
		}
	case "bracketed":
		if hi != lo+1 {
			return nil
		}
	default:
		return nil
	}
	return &vocabularyRangeResponse{Lower: string(r.Lower), Upper: string(r.Upper), Boundary: r.Boundary}
}

func vocabularyResultDTO(p commands.VocabularyProgress) (vocabularyResultResponse, vocabularySectionResultResponse, error) {
	raw := p.Result
	if raw == nil || raw.Answered != p.Answered || raw.Skipped != p.Skipped || raw.Issued != p.Issued ||
		raw.AssessmentType != assessment.SkillAssessment {
		return vocabularyResultResponse{}, vocabularySectionResultResponse{}, errors.New("invalid vocabulary result")
	}
	var section *assessment.SectionResult
	for i := range raw.Sections {
		if raw.Sections[i].Skill != "vocabulary" {
			continue
		}
		if section != nil {
			return vocabularyResultResponse{}, vocabularySectionResultResponse{}, errors.New("duplicate vocabulary section result")
		}
		section = &raw.Sections[i]
	}
	if section == nil || section.Status != p.Status || section.StopReason != raw.StopReason ||
		section.EvidenceSufficiency != raw.EvidenceSufficiency || section.UsableEvidence < 0 || section.UsableEvidence > p.Answered-p.Skipped {
		return vocabularyResultResponse{}, vocabularySectionResultResponse{}, errors.New("invalid vocabulary section result")
	}
	switch raw.EvidenceSufficiency {
	case "insufficient":
		if section.UsableEvidence != 0 {
			return vocabularyResultResponse{}, vocabularySectionResultResponse{}, errors.New("invalid vocabulary evidence sufficiency")
		}
	case "preliminary", "sufficient_for_screening":
		if section.UsableEvidence == 0 {
			return vocabularyResultResponse{}, vocabularySectionResultResponse{}, errors.New("invalid vocabulary evidence sufficiency")
		}
	default:
		return vocabularyResultResponse{}, vocabularySectionResultResponse{}, errors.New("unknown vocabulary evidence sufficiency")
	}
	var estimate *assessment.SkillEstimate
	for i := range raw.SkillEstimates {
		if raw.SkillEstimates[i].Skill != "vocabulary" {
			continue
		}
		if estimate != nil {
			return vocabularyResultResponse{}, vocabularySectionResultResponse{}, errors.New("duplicate vocabulary estimate")
		}
		estimate = &raw.SkillEstimates[i]
	}
	if section.UsableEvidence > 0 && (estimate == nil || estimate.UsableEvidence != section.UsableEvidence) {
		return vocabularyResultResponse{}, vocabularySectionResultResponse{}, errors.New("invalid vocabulary estimate")
	}
	// All public range copies are derived from the same supported range. A
	// candidate range, conflict, invalid bounds or disagreement is redacted.
	var publicRange *vocabularyRangeResponse
	if raw.EvidenceSufficiency == "sufficient_for_screening" && !raw.ConflictingEvidence && estimate != nil {
		rootRange := vocabularyPublicRange(raw.DifficultyRange)
		sectionRange := vocabularyPublicRange(section.DifficultyRange)
		estimateRange := vocabularyPublicRange(estimate.DifficultyRange)
		if rootRange != nil && sectionRange != nil && estimateRange != nil && *rootRange == *sectionRange && *rootRange == *estimateRange {
			publicRange = rootRange
		}
	}
	reason := vocabularyStopReason(raw.StopReason)
	sectionResponse := vocabularySectionResultResponse{Skill: "vocabulary", Status: p.Status, StopReason: reason,
		EvidenceSufficiency: raw.EvidenceSufficiency, DifficultyRange: publicRange, UsableEvidence: section.UsableEvidence,
		Answered: p.Answered, Skipped: p.Skipped, Issued: p.Issued}
	estimates := []vocabularySkillEstimateResponse{}
	if section.UsableEvidence > 0 {
		estimates = append(estimates, vocabularySkillEstimateResponse{Skill: "vocabulary", DifficultyRange: publicRange, UsableEvidence: section.UsableEvidence})
	}
	unassessed := []string{"grammar", "reading", "writing", "listening", "speaking", "pronunciation"}
	if section.UsableEvidence == 0 {
		unassessed = slices.Insert(unassessed, 0, "vocabulary")
	}
	result := vocabularyResultResponse{AssessmentID: p.ID.String(), LearnerProfileID: p.LearnerProfileID.String(),
		AssessmentType: assessment.SkillAssessment, BlueprintVersion: p.BlueprintVersion, StopReason: reason,
		DifficultyRange: publicRange, EvidenceSufficiency: raw.EvidenceSufficiency, ConflictingEvidence: raw.ConflictingEvidence,
		SkillEstimates: estimates, Sections: []vocabularySectionResultResponse{sectionResponse}, UnassessedSkills: unassessed,
		Answered: p.Answered, Skipped: p.Skipped, Issued: p.Issued}
	return result, sectionResponse, nil
}
