package update

import (
	"context"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"zkaraver/internal/db"
)

func newChecker(t *testing.T, current string, body *string, status *int) (*Checker, *time.Time) {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(*status)
		w.Write([]byte(*body))
	}))
	t.Cleanup(srv.Close)
	d, err := db.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { d.Close() })
	now := time.Date(2026, 11, 28, 12, 0, 0, 0, time.UTC)
	c := New(d, current, srv.URL)
	c.now = func() time.Time { return now }
	return c, &now
}

func TestParse(t *testing.T) {
	for v, ok := range map[string]bool{
		"1.2.3": true, "v0.10.0": true, "1.2": false, "1.2.3-rc.1": false, "dev": false,
		"edge": false, "01.2.3": false, "1.2.x": false, "": false, "1.2.3+build": false,
	} {
		if _, got := parse(v); got != ok {
			t.Errorf("parse(%q) ok = %v, want %v", v, got, ok)
		}
	}
}

func TestPromptRules(t *testing.T) {
	cases := []struct {
		current, latest   string
		available, banner bool
	}{
		{"0.6.4", "0.7.0", true, true},   // minor: banner
		{"0.6.4", "1.0.0", true, true},   // major: banner
		{"0.6.4", "0.6.5", true, false},  // patch: About only
		{"0.6.4", "0.6.4", false, false}, // same
		{"0.7.0", "0.6.9", false, false}, // older
		{"1.2.0", "2.0.0", true, true},
	}
	for _, tc := range cases {
		body, status := `{"version":"`+tc.latest+`","platforms":{},"extra":1}`, 200
		c, _ := newChecker(t, tc.current, &body, &status)
		s := c.Check(context.Background())
		if s.Failed || s.Latest != tc.latest || s.Available != tc.available || s.Banner != tc.banner {
			t.Errorf("%s -> %s: got %+v", tc.current, tc.latest, s)
		}
	}
}

func TestSkipHidesMinorButNotNext(t *testing.T) {
	body, status := `{"version":"0.7.0"}`, 200
	c, _ := newChecker(t, "0.6.4", &body, &status)
	c.Check(context.Background())
	if s := c.Skip(); s.Banner || !s.Available || s.Skipped != "0.7" {
		t.Fatalf("after skip: %+v", s)
	}
	body = `{"version":"0.7.3"}`
	if s := c.Check(context.Background()); s.Banner {
		t.Fatalf("0.7.x stays skipped: %+v", s)
	}
	body = `{"version":"0.8.0"}`
	if s := c.Check(context.Background()); !s.Banner {
		t.Fatalf("0.8.0 is announced: %+v", s)
	}
	// The state survives a restart.
	c2 := New(c.db, "0.6.4", c.url)
	if s := c2.Status(); s.Latest != "0.8.0" || s.Skipped != "0.7" || s.LastCheck == 0 {
		t.Fatalf("reloaded: %+v", s)
	}
}

func TestFailuresAndDevBuilds(t *testing.T) {
	body, status := `nope`, 200
	c, _ := newChecker(t, "0.6.4", &body, &status)
	if s := c.Check(context.Background()); !s.Failed || s.Latest != "" {
		t.Fatalf("bad JSON: %+v", s)
	}
	status = 404
	if s := c.Check(context.Background()); !s.Failed {
		t.Fatalf("404: %+v", s)
	}
	body, status = `{"version":"0.7.0-rc.1"}`, 200
	if s := c.Check(context.Background()); !s.Failed {
		t.Fatalf("pre-release: %+v", s)
	}
	body = `{"version":"0.7.0"}`
	if s := c.Check(context.Background()); s.Failed || !s.Banner {
		t.Fatalf("recovers: %+v", s)
	}

	dev, _ := newChecker(t, "edge", &body, &status)
	if s := dev.Check(context.Background()); !s.DevBuild || s.Available || s.Banner || s.Latest != "0.7.0" {
		t.Fatalf("dev build: %+v", s)
	}
}

func TestDue(t *testing.T) {
	body, status := `{"version":"0.7.0"}`, 200
	c, now := newChecker(t, "0.6.4", &body, &status)
	if !c.due() {
		t.Fatal("never checked: due")
	}
	c.Check(context.Background())
	if c.due() {
		t.Fatal("just checked: not due")
	}
	*now = now.Add(interval)
	if !c.due() {
		t.Fatal("a day later: due")
	}
	c.SetAutoCheck(false)
	if c.due() || c.Status().AutoCheck {
		t.Fatal("auto check off")
	}
	c.SetAutoCheck(true)

	// A failed automatic check waits an hour before trying again.
	status = 500
	_ = c.check(context.Background(), false)
	if c.due() || c.Status().Failed {
		t.Fatal("automatic failure: retry later, show nothing")
	}
	*now = now.Add(retryAfter)
	if !c.due() {
		t.Fatal("an hour after a failure: due")
	}
}
