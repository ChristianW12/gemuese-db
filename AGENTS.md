# AGENTS.md

## Projektüberblick

`gemuese-db` ist eine Desktop-Anwendung zur Verwaltung des Bestands von selbst angebautem Obst und Gemüse.

### Funktionsumfang

Einträge sollen unter anderem folgende Angaben enthalten:

- Titel
- Kategorie
- Beschreibung
- Bilder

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
- Neue Abhängigkeiten nur nach Rücksprache hinzufügen.
- Größere Entscheidungen in `docs/` festhalten.

## Aktueller Stand

- Das Projekt basiert noch auf der Wails-Vorlage (`greetservice.go`, `time`-Event in `main.go`). Dieser Beispielcode soll durch eigenen Code ersetzt werden.
- `internal/` ist noch leer.
- Der Go-Modulname lautet noch `changeme`.

## Offene Punkte

- Speicherung der Daten (z. B. SQLite)
- Ablage der Bilder (Dateisystem oder Datenbank)
- Weitere Felder (z. B. Menge, Einheit, Erntedatum, Lagerort)
- Feste oder frei anlegbare Kategorien
