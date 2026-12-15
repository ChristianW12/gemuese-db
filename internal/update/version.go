package update

import (
	"fmt"
	"strconv"
	"strings"
)

// parseVersion turns "v0.3.1" (or "0.3.1") into [0 3 1]. A suffix such as
// "-beta" or "+build" is ignored.
func parseVersion(s string) ([3]int, error) {
	var v [3]int
	base := strings.TrimPrefix(strings.TrimSpace(s), "v")
	if i := strings.IndexAny(base, "-+"); i >= 0 {
		base = base[:i]
	}
	parts := strings.Split(base, ".")
	if len(parts) != 3 {
		return v, fmt.Errorf("Unbekanntes Versionsformat: %q", s)
	}
	for i, p := range parts {
		n, err := strconv.Atoi(p)
		if err != nil || n < 0 {
			return v, fmt.Errorf("Unbekanntes Versionsformat: %q", s)
		}
		v[i] = n
	}
	return v, nil
}

// isNewer reports whether latest is a higher version than current.
// The numbers are compared from left to right, so v0.10.0 is newer than v0.9.0.
func isNewer(latest, current string) (bool, error) {
	l, err := parseVersion(latest)
	if err != nil {
		return false, err
	}
	c, err := parseVersion(current)
	if err != nil {
		return false, err
	}
	for i := range l {
		if l[i] != c[i] {
			return l[i] > c[i], nil
		}
	}
	return false, nil
}
