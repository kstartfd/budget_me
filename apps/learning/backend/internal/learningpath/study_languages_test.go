package learningpath_test

import (
	"net/http"
	"strings"
	"testing"
)

// The two new study choices use the existing AI placement path, not Quick.
// The provider is a stub: this checks the language sent to it, not content quality.
func TestIrishAndPolishProfilesAndAIPlacement(t *testing.T) {
	e := setup(t)
	chooseAgent(t, e)

	for _, tc := range []struct{ code, name string }{{"ga", "Irish"}, {"pl", "Polish"}} {
		t.Run(tc.code, func(t *testing.T) {
			code, body := request(t, e.e, "POST", teachersPath, e.session, map[string]any{
				"language": tc.code, "translationLanguage": "ru",
			})
			if code != http.StatusCreated || data(t, body)["language"] != tc.code {
				t.Fatalf("create %s profile: %d %v", tc.code, code, body)
			}
			code, body = request(t, e.e, "POST", testsURL, e.session, map[string]any{
				"language": tc.code, "translationLanguage": "ru",
			})
			if code != http.StatusCreated {
				t.Fatalf("start %s placement: %d %v", tc.code, code, body)
			}
			test := data(t, body)
			if test["language"] != tc.code || test["assessment"] != nil || len(test["questions"].([]any)) == 0 {
				t.Fatalf("unexpected %s placement: %v", tc.code, test)
			}
			calls := e.provider.testCalls()
			if len(calls) == 0 || !strings.Contains(unescaped(calls[len(calls)-1]), `"learnedLanguage":"`+tc.name+`"`) {
				t.Fatalf("placement writer did not receive %s", tc.name)
			}
		})
	}
}
