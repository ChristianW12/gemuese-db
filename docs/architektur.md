# Architektur (Überblick)

Dieses Dokument gibt einen groben Überblick über den Gesamtaufbau der Anwendung. Die Details liegen in den jeweiligen Unterdokumenten:

- **Backend (Go):**
  - [backend/struktur.md](backend/struktur.md) – Ordnerstruktur, Paket-Abhängigkeiten, Startablauf in `main.go`, `paths` und `database` (Migrationen)
  - [backend/fachpakete.md](backend/fachpakete.md) – Fachpakete `schema`, `entry`, `image` und `label` mit ihren Services, Repositories und Abläufen
- **Frontend (Angular):**
  - [frontend/struktur-und-services.md](frontend/struktur-und-services.md) – Ordnerstruktur, Routing, Angular-Services und Hilfsfunktionen
  - [frontend/seiten-und-komponenten.md](frontend/seiten-und-komponenten.md) – Alle Seiten, Komponenten, Buttons, UI-Logik und deren Service-Verbindungen
- **Weitere Dokumente:**
  - [datenmodell.md](datenmodell.md) – Dynamisches Schema (Arten, Spalten, Werte), SQLite-Tabellen, Bildablage und Speicherort
  - [etiketten.md](etiketten.md) – Etikettenvorlagen, Bogenformate und Drucken
  - [updates.md](updates.md) – Planung des Auto-Updaters

## Systemüberblick

`gemuese-db` ist eine lokale Desktop-Anwendung auf Basis von **Wails v3**:
- **Frontend:** Angular 22 + Tailwind CSS 4 läuft in der nativen System-Webview (WebView2 unter Windows, WebKitGTK unter Linux).
- **Backend:** Go verarbeitet die gesamte Fachlogik, verwaltet Bilddateien im Benutzerverzeichnis und speichert strukturierte Daten in einer lokalen SQLite-Datenbank (`modernc.org/sqlite`, reines Go ohne CGO).

```
gemuese-db/
├── main.go       # Dünner Einstiegspunkt: verbindet internal/ mit Wails
├── internal/     # Gesamte Go-Fachlogik, Services und Datenzugriff
├── frontend/     # Angular-Oberfläche (src/) + generierte Wails-Bindings (bindings/)
├── docs/         # Projektdokumentation (wird nicht in die Binary eingebettet)
└── build/        # Wails-Build- und Paketierungskonfiguration
```

## Grundprinzipien

- **Klare Schichtentrennung:** Fachlogik, Validierung und Datenhaltung liegen ausschließlich im Go-Backend (`internal/`), die Darstellung im Angular-Frontend (`frontend/src/`).
- **Aufteilung nach Fachthemen:** Sowohl im Backend als auch im Frontend sind Ordner fachlich gegliedert (`schema`, `entry`, `image`, `label`), nicht nach technischen Sammelordnern.
- **`main.go` verbindet nur:** `internal/` importiert kein Wails; nur `main.go` kennt Wails, erzeugt die Services und öffnet das Fenster.
- **Entkoppelte Bindings im Frontend:** Komponenten greifen nie direkt auf `frontend/bindings/` zu, sondern immer über einen eigenen Angular-Service pro Fachthema.

## Kommunikation zwischen Frontend und Backend

Zwischen Oberfläche und Go-Code gibt es keinen externen HTTP-/REST-Server, sondern drei interne Kanäle innerhalb des Wails-Prozesses:

```
Angular-Komponente ──► Angular-Service ──► Wails-Bindings ──► Go-Service ──► Repository ──► SQLite
                                                ▲
                                    Events (files-dropped)
                                     & HTTP (/images/<name>)
```

1. **Aufrufe Frontend → Backend (Bindings):** Wails erzeugt aus den exportierten Methoden der registrierten Go-Services typisierte TypeScript-Funktionen in `frontend/bindings/`. Die Angular-Services rufen diese per `async`/`await` auf.
2. **Nachrichten Backend → Frontend (Events):** Zieht der Nutzer Dateien aus dem Dateimanager ins Fenster, fängt `main.go` das native Fensterereignis ab und sendet die Pfade als Event `files-dropped` an Angular.
3. **Bildauslieferung (`/images/<name>`):** Eine Asset-Middleware in `main.go` leitet Bildanfragen direkt an den `image.Handler` weiter, während alle übrigen Pfade die eingebettete Angular-App ausliefern.

## Tests

- **Backend:** `go test ./...` prüft Migrationen (inkl. verlustfreier Datenübernahme und Sicherung), Repositories, Services und Bildverwaltung gegen SQLite-Datenbanken im Speicher bzw. im Temp-Ordner.
- **Frontend:** `npm test` (in `frontend/`) führt die Vitest-Unit-Tests aus.
