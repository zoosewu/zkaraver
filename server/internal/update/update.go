// Package update checks GitHub for a newer release, following zoo-release's
// docs/UPDATE.md: one GET of releases/latest/download/latest.json, a day apart,
// and only a minor or major release is announced on the admin page's banner.
// Docker installs never update themselves; the admin page shows the command.
package update

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	Repo        = "https://github.com/zoosewu/zkaraver"
	ManifestURL = Repo + "/releases/latest/download/latest.json"

	startDelay = time.Minute
	interval   = 24 * time.Hour
	retryAfter = time.Hour // after a failed automatic check
	settingKey = "update"
)

// Status is what the admin page shows.
type Status struct {
	Current string `json:"current"`
	// Latest release seen on GitHub ("" before the first successful check).
	Latest string `json:"latest,omitempty"`
	// Latest is newer than Current (any part): the About section says so.
	Available bool `json:"available"`
	// Latest is a newer major or minor release that wasn't skipped: show the banner.
	Banner bool `json:"banner"`
	// Current is not a release (a development or edge build), so nothing is compared.
	DevBuild  bool   `json:"devBuild"`
	LastCheck int64  `json:"lastCheck,omitempty"` // unix ms of the last successful check
	AutoCheck bool   `json:"autoCheck"`
	Skipped   string `json:"skipped,omitempty"` // "major.minor"
	Checking  bool   `json:"checking"`
	// The last manual check failed.
	Failed     bool   `json:"failed"`
	ReleaseURL string `json:"releaseUrl"`
}

// state is persisted in the settings table.
type state struct {
	LastCheck int64  `json:"last_check"` // unix ms
	Latest    string `json:"latest"`
	Skipped   string `json:"skipped"`
	AutoCheck *bool  `json:"auto_check"` // nil = default (true)
}

type Checker struct {
	db      *sql.DB
	current string
	url     string
	client  *http.Client
	now     func() time.Time

	mu          sync.Mutex
	st          state
	checking    bool
	failed      bool
	lastAttempt time.Time
}

func New(db *sql.DB, current, url string) *Checker {
	c := &Checker{db: db, current: current, url: url, client: &http.Client{Timeout: 15 * time.Second}, now: time.Now}
	var raw string
	if err := db.QueryRow(`SELECT value FROM settings WHERE key = ?`, settingKey).Scan(&raw); err == nil {
		_ = json.Unmarshal([]byte(raw), &c.st)
	}
	return c
}

// Run checks in the background until ctx ends: a minute after start (unless the last
// successful check is under a day old), then once a day.
func (c *Checker) Run(ctx context.Context) {
	select {
	case <-ctx.Done():
		return
	case <-time.After(startDelay):
	}
	t := time.NewTicker(time.Minute)
	defer t.Stop()
	for {
		if c.due() {
			if err := c.check(ctx, false); err != nil {
				log.Printf("update check: %v", err)
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

func (c *Checker) due() bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.now()
	return c.autoCheck() && !c.checking &&
		now.Sub(time.UnixMilli(c.st.LastCheck)) >= interval &&
		now.Sub(c.lastAttempt) >= retryAfter
}

// Check runs a manual check (not limited to once a day) and returns the new status.
func (c *Checker) Check(ctx context.Context) Status {
	_ = c.check(ctx, true)
	return c.Status()
}

func (c *Checker) check(ctx context.Context, manual bool) error {
	c.mu.Lock()
	if c.checking {
		c.mu.Unlock()
		return nil
	}
	c.checking = true
	c.lastAttempt = c.now()
	c.mu.Unlock()

	latest, err := c.fetch(ctx)

	c.mu.Lock()
	defer c.mu.Unlock()
	c.checking = false
	if manual {
		c.failed = err != nil
	}
	if err != nil {
		return err
	}
	c.failed = false
	c.st.LastCheck = c.now().UnixMilli()
	c.st.Latest = latest
	c.save()
	return nil
}

func (c *Checker) fetch(ctx context.Context) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.url, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", "zkaraver/"+c.current)
	resp, err := c.client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("%s: HTTP %d", c.url, resp.StatusCode)
	}
	var m struct {
		Version string `json:"version"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&m); err != nil {
		return "", fmt.Errorf("latest.json: %w", err)
	}
	if _, ok := parse(m.Version); !ok {
		return "", errors.New("latest.json: bad version " + strconv.Quote(m.Version))
	}
	return strings.TrimPrefix(m.Version, "v"), nil
}

// SetAutoCheck turns the daily check on or off.
func (c *Checker) SetAutoCheck(on bool) Status {
	c.mu.Lock()
	c.st.AutoCheck = &on
	c.save()
	c.mu.Unlock()
	return c.Status()
}

// Skip hides the banner for the latest release's major.minor (later patches too).
func (c *Checker) Skip() Status {
	c.mu.Lock()
	if v, ok := parse(c.st.Latest); ok {
		c.st.Skipped = fmt.Sprintf("%d.%d", v[0], v[1])
		c.save()
	}
	c.mu.Unlock()
	return c.Status()
}

func (c *Checker) Status() Status {
	c.mu.Lock()
	defer c.mu.Unlock()
	s := Status{
		Current:    c.current,
		Latest:     c.st.Latest,
		LastCheck:  c.st.LastCheck,
		AutoCheck:  c.autoCheck(),
		Skipped:    c.st.Skipped,
		Checking:   c.checking,
		Failed:     c.failed,
		ReleaseURL: Repo + "/releases",
	}
	cur, curOK := parse(c.current)
	latest, latestOK := parse(c.st.Latest)
	s.DevBuild = !curOK
	if latestOK {
		s.ReleaseURL = Repo + "/releases/tag/v" + c.st.Latest
	}
	if curOK && latestOK {
		s.Available = compare(latest, cur) > 0
		s.Banner = (latest[0] != cur[0] || latest[1] > cur[1]) && s.Available &&
			c.st.Skipped != fmt.Sprintf("%d.%d", latest[0], latest[1])
	}
	return s
}

func (c *Checker) autoCheck() bool { return c.st.AutoCheck == nil || *c.st.AutoCheck }

// save stores the state; c.mu is held.
func (c *Checker) save() {
	raw, _ := json.Marshal(c.st)
	if _, err := c.db.Exec(`INSERT INTO settings (key, value) VALUES (?, ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, settingKey, string(raw)); err != nil {
		log.Printf("update check: save: %v", err)
	}
}

// parse reads "1.2.3" or "v1.2.3". Pre-releases and anything else are rejected.
func parse(v string) ([3]int, bool) {
	var out [3]int
	parts := strings.Split(strings.TrimPrefix(v, "v"), ".")
	if len(parts) != 3 {
		return out, false
	}
	for i, p := range parts {
		n, err := strconv.Atoi(p)
		if err != nil || n < 0 || p == "" || (len(p) > 1 && p[0] == '0') || strings.ContainsAny(p, "+-") {
			return out, false
		}
		out[i] = n
	}
	return out, true
}

func compare(a, b [3]int) int {
	for i := range a {
		if a[i] != b[i] {
			if a[i] > b[i] {
				return 1
			}
			return -1
		}
	}
	return 0
}
