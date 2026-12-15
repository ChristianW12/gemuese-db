package update

import "testing"

func TestIsNewer(t *testing.T) {
	tests := []struct {
		latest, current string
		want            bool
	}{
		{"v0.3.0", "v0.2.0", true},
		{"v0.10.0", "v0.9.0", true}, // numbers, not text: 10 is more than 9
		{"v1.0.0", "v0.99.99", true},
		{"v0.2.1", "v0.2.0", true},
		{"v0.2.0", "v0.2.0", false},
		{"v0.1.0", "v0.2.0", false},
		{"0.3.0", "v0.2.0", true},        // the "v" is optional
		{"v0.3.0-beta", "v0.2.0", true},  // a suffix is ignored
		{"v0.2.0", "v0.2.0-beta", false}, // same numbers, so not newer
	}
	for _, tt := range tests {
		got, err := isNewer(tt.latest, tt.current)
		if err != nil || got != tt.want {
			t.Errorf("isNewer(%q, %q) = %v (%v), want %v", tt.latest, tt.current, got, err, tt.want)
		}
	}
}

func TestIsNewerRejectsUnknownFormats(t *testing.T) {
	for _, bad := range []string{"", "latest", "v1.2", "v1.2.x", "v-1.2.3", "1.2.3.4"} {
		if _, err := isNewer(bad, "v0.1.0"); err == nil {
			t.Errorf("latest %q: expected an error", bad)
		}
		if _, err := isNewer("v0.2.0", bad); err == nil {
			t.Errorf("current %q: expected an error", bad)
		}
	}
}
