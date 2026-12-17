# AGENTS.md

## Projektüberblick

`gemuese-db` ist eine Desktop-Anwendung zur Verwaltung des Bestands von selbst angebautem Obst und Gemüse.

### Funktionsumfang

Ein Eintrag hat einen Namen, eine Obst-/Gemüse-Art, eine Beschreibung und beliebig viele Bilder mit einem Cover-Foto. Welche weiteren Felder (Spalten) ein Eintrag hat, legt seine Art fest: Arten, ihre Spalten (Auswahl, Text, Zahl, Datum, Ja/Nein) und die Auswahlwerte sind in der App frei anlegbar.

## Dokumentation

- [docs/architektur.md](docs/architektur.md): Grober Überblick über Gesamtaufbau und Kommunikation zwischen Frontend und Backend
- [docs/backend/struktur.md](docs/backend/struktur.md): Go-Projektstruktur, `main.go`, `paths`, `database` und Migrationen
- [docs/backend/fachpakete.md](docs/backend/fachpakete.md): Go-Fachpakete `schema`, `entry` und `image` mit Services und Abläufen
- [docs/frontend/struktur-und-services.md](docs/frontend/struktur-und-services.md): Angular-Struktur, Routing, Services und `shared/`-Hilfsmodule
- [docs/frontend/seiten-und-komponenten.md](docs/frontend/seiten-und-komponenten.md): Alle Seiten, Komponenten, Buttons, UI-Logik und Service-Verbindungen
- [docs/datenmodell.md](docs/datenmodell.md): Tabellen, Bildablage, Speicherort
- [docs/updates.md](docs/updates.md): Planung des Auto-Updaters (noch nicht umgesetzt)
- [docs/handy-und-server.md](docs/handy-und-server.md): Planung für Handy-UI und Server-Betrieb (noch nicht umgesetzt)

## Tech-Stack

- **Desktop-Framework:** Wails v3
- **Backend:** Go (Version siehe `go.mod`)
- **Frontend:** Angular 22, TypeScript, Tailwind CSS 4
- **Tests im Frontend:** Vitest
- **Paketmanager:** npm
- **Build-Tool:** Task (`Taskfile.yml`)
- **Zielplattformen:** Windows und Linux

## Projektstruktur

```
gemuese-db/
├── main.go       # Einstiegspunkt: erstellt die App und bindet internal/ ein
├── internal/     # Eigentlicher Go-Code (Fachlogik, Services, Datenzugriff)
├── frontend/     # UI (Angular)
│   ├── src/      # Quellcode der Oberfläche
│   └── bindings/ # Von Wails generiert, nicht von Hand bearbeiten
├── docs/         # Beschreibungen und Dokumentation
└── build/        # Build- und Paketierungskonfiguration von Wails
```

## Architekturregeln

- `main.go` bleibt schlank. Sie bindet den Code aus `internal/` einmalig beim Start ein: Services erzeugen, bei Wails registrieren, Fenster öffnen.
- Fachlogik gehört nach `internal/`, nicht in `main.go` und nicht ins Frontend.
- Das Frontend greift ausschließlich über die generierten Wails-Bindings auf das Backend zu.
- Das Angular-Routing ist hash-basiert und soll so bleiben.
- Schemaänderungen nur über neue Migrationsdateien in `internal/database/migrations/`. Bestehende Migrationen nie ändern.
- Nach Änderungen an Go-Services die Bindings neu erzeugen: `wails3 generate bindings -clean=true -ts -i` (passiert auch automatisch bei `wails3 dev`).

## Befehle

| Zweck | Befehl |
|---|---|
| Entwicklungsmodus | `wails3 dev` oder `task dev` |
| Build | `task build` |
| Paketieren | `task package` |
| Go-Tests | `go test ./...` |
| Frontend-Tests | `npm test` (im Ordner `frontend/`) |

## Konventionen

- Code und Bezeichner auf Englisch, UI-Texte und Dokumentation auf Deutsch.
- Go-Code mit `gofmt` formatieren, Frontend-Code mit Prettier.
- Commit-Nachrichten nach Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`), auf Englisch.
- Code mit kurzen Kommentaren versehen, die erklären, was passiert. Keine Emojis in Code, Kommentaren oder UI.
- Fehlermeldungen aus Go-Services sind deutsch, weil sie direkt in der Oberfläche angezeigt werden.
- UI-Stil: neutrale `stone`-Töne, Grün (`green-700`) nur für Hauptaktionen und aktive Zustände, keine Verläufe.
- Neue Abhängigkeiten nur nach Rücksprache hinzufügen.
- Größere Entscheidungen in `docs/` festhalten.

## Aktueller Stand

- Einträge anlegen, anzeigen, bearbeiten und löschen funktioniert, inklusive Bildern per Drag and Drop und Cover-Foto.
- Dynamisches Schema: Auf der Seite „Arten & Schema“ (`#/schema`) werden Arten sowie deren Spalten und Auswahlwerte gepflegt. Formular, Detailansicht und Filter-Seitenleiste richten sich danach.
- Jeder Eintrag hat eine Verfügbarkeit (Haken/Kreuz auf der Karte). Die Startansicht lässt sich per Slider nach „Nicht verfügbar“, „Verfügbar“ oder „Alle“ filtern.
- Daten liegen in SQLite (`modernc.org/sqlite`), Bilder als Kopien in `%LOCALAPPDATA%\gemuese-db\images`.
- Vor jeder Migration legt die App ein Backup der Datenbank in `%LOCALAPPDATA%\gemuese-db\backups` an (die zehn neuesten bleiben).

## Offene Punkte

- Etiketten drucken und Etiketten-Builder
- Auto-Updater (siehe `docs/updates.md`)
