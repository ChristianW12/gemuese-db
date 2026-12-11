# Backend: Struktur und Infrastruktur

Dieses Dokument beschreibt den Aufbau des Go-Backends, den Startablauf in `main.go` sowie die Infrastruktur-Pakete `paths` und `database`. Die fachlichen Pakete (`catalog`, `entry`, `image`) sind in [fachpakete.md](fachpakete.md) beschrieben.

## Ordnerstruktur

```
gemuese-db/
├── main.go                  # Einstiegspunkt: Pakete verbinden, Wails starten
└── internal/
    ├── paths/               # Speicherorte ermitteln und Ordner anlegen
    │   └── paths.go
    ├── database/            # SQLite öffnen, Transaktionen, Migrationen
    │   ├── database.go
    │   ├── migrate.go
    │   ├── migrate_test.go
    │   └── migrations/
    │       ├── 001_catalog.sql
    │       ├── 002_entries.sql
    │       └── 003_images.sql
    ├── catalog/             # Sorten, Gattungen, Farben
    │   ├── model.go
    │   ├── repository.go
    │   ├── repository_test.go
    │   └── service.go
    ├── entry/               # Obst- und Gemüse-Einträge
    │   ├── model.go
    │   ├── repository.go
    │   ├── repository_test.go
    │   └── service.go
    └── image/               # Bilddateien, HTTP-Auslieferung und Zuordnung
        ├── model.go
        ├── repository.go
        ├── storage.go
        ├── handler.go
        ├── image_test.go
        └── service.go
```

## Abhängigkeiten zwischen den Paketen

```
main.go
  ├──► entry ──► image ──► database
  │       └───► catalog ─┘
  ├──► catalog
  ├──► image
  ├──► database
  └──► paths
```

- Abhängigkeiten zeigen ausschließlich nach unten (Services → Repositories → `database`).
- `entry` kennt `image` und `catalog`, weil ein Eintrag Bilder und Katalogwerte referenziert. Umgekehrt kennen `image` und `catalog` keine Einträge.
- Kein Paket unter `internal/` importiert Wails — dadurch bleibt die gesamte Fachlogik unabhängig vom UI-Framework testbar.

## Aufbau eines Fachpakets (3-Schichten-Muster)

`catalog`, `entry` und `image` folgen einheitlich demselben Aufbau:

| Datei | Aufgabe | Kennt |
|---|---|---|
| `model.go` | Datenstrukturen (Structs, Typen, Fehlerwerte) | nichts |
| `repository.go` | Reiner SQL-Datenzugriff auf SQLite; `WithTx(tx)` ermöglicht Aufrufe innerhalb einer Transaktion | `database.DBTX` |
| `service.go` | Öffentliche Schnittstelle fürs Frontend: prüft Eingaben, koordiniert Transaktionen und Dateisystem, liefert deutsche Fehlermeldungen | zugehörige Repositories / `Storage` |

## Startablauf in `main.go`

`main.go` enthält keine Fachlogik, sondern steckt beim Start die Bausteine zusammen:

1. **Pfade auflösen (`paths.Resolve`):** Ermittelt das Datenverzeichnis und legt fehlende Ordner an.
2. **Datenbank öffnen (`database.Open`):** Öffnet die SQLite-Datei und führt ausstehende Migrationen aus.
3. **Services aufbauen:** Erzeugt `image.Storage`, die Repositories sowie `catalog.Service`, `image.Service` und `entry.Service`.
4. **Aufräumen (`image.CleanupUnassigned`):** Entfernt verwaiste Bildimporte (z. B. nach einem abgebrochenen Formular oder Absturz). Ein Fehler hier wird nur geloggt und blockiert den Start nicht.
5. **Wails konfigurieren:**
   - Registriert `catalogService`, `entryService` und `imageService` für die Binding-Generierung.
   - Hängt `imageMiddleware` vor den eingebetteten Angular-Asset-Server (`frontend/dist`), sodass `/images/<dateiname>` direkt aus dem lokalen Bilderordner geladen wird.
   - Registriert das typisierte Event `files-dropped` (`[]string`).
6. **Fenster öffnen:** Startet das Hauptfenster (`1200×800`, Hintergrund `stone-50`, `EnableFileDrop: true`) und leitet native `WindowFilesDropped`-Ereignisse als `files-dropped` an das Frontend weiter.

## Infrastruktur-Pakete

### `paths` – Speicherorte

Ermittelt über `github.com/adrg/xdg` das benutzerspezifische Datenverzeichnis und legt die Ordner beim Start an:

- **Windows:** `%LOCALAPPDATA%\gemuese-db\`
- **Linux:** `~/.local/share/gemuese-db/`
- Darin liegen `gemuese.db` (SQLite-Datei) und `images/` (kopierte Bilddateien).

### `database` – SQLite und Migrationen

| Bestandteil | Aufgabe |
|---|---|
| `Open(path)` | Öffnet die SQLite-Datei über `modernc.org/sqlite` (Pure Go, kein CGO), setzt Pragmas und migriert |
| `OpenInMemory()` | Erzeugt eine frisch migrierte In-Memory-Datenbank für Unit-Tests |
| `DBTX` | Gemeinsames Interface für `*sql.DB` und `*sql.Tx`, auf dem alle Repositories arbeiten |
| `WithTx(ctx, db, fn)` | Führt `fn` atomar in einer Transaktion aus (Commit bei `nil`, sonst Rollback) |
| `Migrate(db)` | Spielt alle noch offenen SQL-Migrationen in numerischer Reihenfolge ein |

**Verbindungseinstellungen:**
- `foreign_keys = 1` (Fremdschlüsselprüfung aktiv, wichtig für `ON DELETE RESTRICT` und `ON DELETE CASCADE`)
- `journal_mode = WAL` und `busy_timeout = 5000`
- Maximal eine offene Verbindung, da SQLite nur einen gleichzeitigen Schreiber unterstützt.

**Regeln für Migrationen (`internal/database/migrations/`):**
- Jede Schemaänderung kommt in eine neue, fortlaufend nummerierte SQL-Datei (z. B. `004_...sql`), eingebettet per `//go:embed`.
- Bestehende Migrationen werden niemals nachträglich verändert.
- Der aktuelle Stand wird in `PRAGMA user_version` gespeichert; jede neue Migration läuft in einer eigenen Transaktion.
- Ist `user_version` höher als die höchste bekannte Migration der App, bricht der Start kontrolliert ab (Downgrade-Schutz).
