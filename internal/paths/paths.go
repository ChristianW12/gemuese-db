// Package paths determines where the application stores its data.
package paths

import (
	"fmt"
	"os"
	"path/filepath"

	"github.com/adrg/xdg"
)

// appDirName is the folder name used inside the user's data directory.
const appDirName = "gemuese-db"

// Paths holds all file system locations used by the application.
type Paths struct {
	DataDir  string // e.g. %LOCALAPPDATA%\gemuese-db
	Database string // e.g. %LOCALAPPDATA%\gemuese-db\gemuese.db
	Images   string // e.g. %LOCALAPPDATA%\gemuese-db\images
}

// Resolve returns the application paths and creates missing directories.
// xdg.DataHome maps to %LOCALAPPDATA% on Windows and ~/.local/share on Linux.
func Resolve() (Paths, error) {
	dataDir := filepath.Join(xdg.DataHome, appDirName)

	p := Paths{
		DataDir:  dataDir,
		Database: filepath.Join(dataDir, "gemuese.db"),
		Images:   filepath.Join(dataDir, "images"),
	}

	// MkdirAll also creates DataDir because it is the parent of Images.
	if err := os.MkdirAll(p.Images, 0o755); err != nil {
		return Paths{}, fmt.Errorf("create data directories: %w", err)
	}

	return p, nil
}
