package main

import (
	"context"
	"embed"
	"errors"
	"log"
	"net/http"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"

	"gemuese-db/internal/database"
	"gemuese-db/internal/entry"
	"gemuese-db/internal/image"
	"gemuese-db/internal/importer"
	"gemuese-db/internal/label"
	"gemuese-db/internal/paths"
	"gemuese-db/internal/schema"
	"gemuese-db/internal/update"
)

// The built Angular app (frontend/dist) is embedded into the binary.
//
//go:embed all:frontend/dist
var assets embed.FS

// version is set at build time via -ldflags "-X main.version=..."
var version = "dev"

// filesDroppedEvent carries the paths of files dropped onto the window to the frontend.
const filesDroppedEvent = "files-dropped"

func init() {
	// Registering the event lets the binding generator create a typed
	// TypeScript API for it.
	application.RegisterEvent[[]string](filesDroppedEvent)
}

// main only wires the packages together; all logic lives in internal/.
func main() {
	ctx := context.Background()

	// 1. Find out where data is stored and create the folders.
	p, err := paths.Resolve()
	if err != nil {
		log.Fatal(err)
	}

	// 2. Open the database and apply pending migrations. Before a migration
	// changes existing data, a backup is written to the "backups" folder.
	db, err := database.Open(p.Database)
	if errors.Is(err, database.ErrNewerSchema) {
		// Without a message the app would just not start.
		log.Print(err)
		showUpdateRequired()
		return
	}
	if err != nil {
		log.Fatal(err)
	}
	defer db.Close()

	// 3. Create repositories and services.
	imageStorage := image.NewStorage(p.Images)
	imageRepo := image.NewRepository(db)
	schemaRepo := schema.NewRepository(db)
	schemaService := schema.NewService(db, schemaRepo)
	imageService := image.NewService(imageRepo, imageStorage)
	entryRepo := entry.NewRepository(db)
	entryService := entry.NewService(db, entryRepo, schemaRepo, imageRepo, imageStorage)
	labelService := label.NewService(db, label.NewRepository(db), schemaRepo)
	updateService := update.NewService(version)
	importerService := importer.NewService(db, p.Database, schemaRepo, entryRepo)

	// Remove the old program file an earlier update left next to this one.
	// A failure here is not critical either.
	if err := update.CleanupLeftovers(); err != nil {
		log.Printf("update cleanup: %v", err)
	}

	// Remove images left over from a cancelled form or a crash. A failure here
	// is not critical, so the app starts anyway.
	if err := image.CleanupUnassigned(ctx, imageRepo, imageStorage); err != nil {
		log.Printf("image cleanup: %v", err)
	}

	// 4. Create the app and register the services. Wails generates TypeScript
	// bindings for their exported methods in frontend/bindings.
	app := application.New(application.Options{
		Name:        "gemuese-db",
		Description: "Verwaltung von selbst angebautem Obst und Gemüse",
		Services: []application.Service{
			application.NewService(schemaService),
			application.NewService(entryService),
			application.NewService(imageService),
			application.NewService(labelService),
			application.NewService(updateService),
			application.NewService(importerService),
		},
		Assets: application.AssetOptions{
			Handler:    application.AssetFileServerFS(assets),
			Middleware: imageMiddleware(image.NewHandler(imageStorage)),
		},
	})

	// 5. Open the main window.
	win := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:     "Gemüse-DB",
		Width:     1200,
		Height:    800,
		MinWidth:  800,
		MinHeight: 560,
		// Matches the page background (Tailwind stone-50), so nothing flashes dark at startup.
		BackgroundColour: application.NewRGB(250, 250, 249),
		URL:              "/",
		// Allows dropping files onto elements marked with data-file-drop-target.
		EnableFileDrop: true,
	})

	// Forward dropped file paths to the frontend, which then calls ImageService.Import.
	win.OnWindowEvent(events.Common.WindowFilesDropped, func(event *application.WindowEvent) {
		app.Event.Emit(filesDroppedEvent, event.Context().DroppedFiles())
	})

	// Run blocks until the app is closed.
	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}

// showUpdateRequired shows an error dialog and then quits. It runs its own
// minimal app, because Wails can only show dialogs while an app is running.
func showUpdateRequired() {
	app := application.New(application.Options{Name: "gemuese-db"})

	app.Event.OnApplicationEvent(events.Common.ApplicationStarted, func(*application.ApplicationEvent) {
		dialog := app.Dialog.Error().
			SetTitle("Gemüse-DB").
			SetMessage("Die Datenbank stammt aus einer neueren Version. Bitte die App aktualisieren.")
		// The button quits the app, because on Linux Show returns while the dialog
		// is still open. As cancel button it also covers closing the window.
		dialog.AddButton("OK").SetAsDefault().SetAsCancel().OnClick(app.Quit)
		dialog.Show()
	})

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}

// imageMiddleware sends requests for /images/... to the image handler and
// everything else to the default asset server (the Angular app).
func imageMiddleware(images http.Handler) application.Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if strings.HasPrefix(r.URL.Path, image.URLPrefix) {
				images.ServeHTTP(w, r)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
