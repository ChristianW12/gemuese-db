# Backend: Struktur und Infrastruktur

Dieses Dokument beschreibt den Aufbau des Go-Backends, den Startablauf in `main.go` sowie die Infrastruktur-Pakete `paths` und `database`. Die fachlichen Pakete (`schema`, `entry`, `image`, `label`) sind in [fachpakete.md](fachpakete.md) beschrieben.

## Ordnerstruktur

```
gemuese-db/
├── main.go                  # Einstiegspunkt: Pakete verbinden, Wails starten
├── cmd/
│   └── import-xlsx/         # Einmaliger Import aus einer Excel-Datei
└── internal/
    ├── paths/               # Speicherorte ermitteln und Ordner anlegen
    │   └── paths.go
    ├── database/            # SQLite öffnen, Transaktionen, Migrationen, Sicherungen
    │   ├── database.go
    │   ├── migrate.go
    │   ├── backup.go
    │   ├── migrate_test.go
    │   └── migrations/
    │       ├── 001_catalog.sql
    │       ├── 002_entries.sql
    │       ├── 003_images.sql
    │       ├── 004_dynamic_schema.sql
    │       ├── 005_entry_available.sql
    │       ├── 006_entry_number.sql
    │       ├── 007_labels.sql
    │       ├── 008_label_image.sql
    │       ├── 009_label_flow.sql
    │       └── 010_label_small_images.sql
    ├── schema/              # Arten, ihre Spalten und Auswahlwerte
    │   ├── model.go
    │   ├── repository.go
    │   ├── repository_test.go
    │   └── service.go
    ├── entry/               # Obst- und Gemüse-Einträge
    │   ├── model.go
    │   ├── repository.go
    │   ├── repository_test.go
    │   ├── rows_test.go     # Tests der Tabellenansicht
    │   └── service.go
    ├── importer/            # Import aus Excel- und CSV-Dateien, Importvorlage
    │   ├── model.go
    │   ├── table.go         # Datei lesen, festes Spaltenschema prüfen, CSV
    │   ├── xlsx.go          # Excel-Dateien lesen
    │   ├── template.go      # Leere Vorlage erzeugen
    │   ├── detect.go        # Feldtypen erkennen, Werte umwandeln
    │   ├── service.go
    │   ├── table_test.go
    │   └── service_test.go
    ├── label/               # Etikettenvorlagen und Bogenformate
    │   ├── model.go
    │   ├── repository.go
    │   ├── validate.go
    │   ├── service.go
    │   └── service_test.go
    ├── update/              # Neue Version bei GitHub prüfen und installieren
    │   ├── version.go
    │   ├── release.go
    │   ├── replace.go
    │   ├── service.go
    │   ├── version_test.go
    │   └── service_test.go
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
  │       └───► schema ──┘
  ├──► label ──► schema ──► database
  ├──► schema
  ├──► image
  ├──► update
  ├──► database
  └──► paths
```

- Abhängigkeiten zeigen ausschließlich nach unten (Services → Repositories → `database`).
- `entry` kennt `image` und `schema`, weil ein Eintrag Bilder hat und seine Werte gegen die Spalten seiner Art geprüft werden. Umgekehrt kennen `image` und `schema` keine Einträge (die Zähler in `schema` sind reine SQL-Abfragen).
- `label` kennt `schema`, weil Vorlagen auf Arten und Spalten verweisen und beim Speichern dagegen geprüft werden. `schema` kennt `label` nicht.
- Kein Paket unter `internal/` importiert Wails — dadurch bleibt die gesamte Fachlogik unabhängig vom UI-Framework testbar.

## Aufbau eines Fachpakets (3-Schichten-Muster)

`schema`, `entry`, `image` und `label` folgen einheitlich demselben Aufbau (`update` hat keine Datenbank und weicht davon ab):

| Datei | Aufgabe | Kennt |
|---|---|---|
| `model.go` | Datenstrukturen (Structs, Typen, Fehlerwerte) | nichts |
| `repository.go` | Reiner SQL-Datenzugriff auf SQLite; `WithTx(tx)` ermöglicht Aufrufe innerhalb einer Transaktion | `database.DBTX` |
| `service.go` | Öffentliche Schnittstelle fürs Frontend: prüft Eingaben, koordiniert Transaktionen und Dateisystem, liefert deutsche Fehlermeldungen | zugehörige Repositories / `Storage` |

`label` hat zusätzlich `validate.go`, weil die Prüfregeln für Bogenraster und Felder umfangreicher sind.

## Startablauf in `main.go`

`main.go` enthält keine Fachlogik, sondern steckt beim Start die Bausteine zusammen:

1. **Pfade auflösen (`paths.Resolve`):** Ermittelt das Datenverzeichnis und legt fehlende Ordner an.
2. **Datenbank öffnen (`database.Open`):** Öffnet die SQLite-Datei, sichert sie bei ausstehenden Migrationen und führt diese aus. Stammt die Datenbank aus einer neueren App-Version (`database.ErrNewerSchema`), zeigt `showUpdateRequired` einen Fehlerdialog. Erst dessen Button „OK“ (oder das Schließen des Dialogs) beendet die App, weil `Show()` unter Linux sofort zurückkehrt.
3. **Services aufbauen:** Erzeugt `image.Storage`, die Repositories sowie `schema.Service`, `image.Service`, `entry.Service`, `label.Service` und `update.Service` (mit der beim Bauen gesetzten Version).
4. **Aufräumen:** `update.CleanupLeftovers` entfernt die alte Programmdatei eines früheren Updates, `image.CleanupUnassigned` verwaiste Bildimporte (z. B. nach einem abgebrochenen Formular oder Absturz). Ein Fehler hier wird nur geloggt und blockiert den Start nicht.
5. **Wails konfigurieren:**
   - Registriert `schemaService`, `entryService`, `imageService`, `labelService` und `updateService` für die Binding-Generierung.
   - Hängt `imageMiddleware` vor den eingebetteten Angular-Asset-Server (`frontend/dist`), sodass `/images/<dateiname>` direkt aus dem lokalen Bilderordner geladen wird.
   - Registriert das typisierte Event `files-dropped` (`[]string`).
6. **Fenster öffnen:** Startet das Hauptfenster (`1200×800`, Hintergrund `stone-50`, `EnableFileDrop: true`) und leitet native `WindowFilesDropped`-Ereignisse als `files-dropped` an das Frontend weiter.

## Infrastruktur-Pakete

### `paths` – Speicherorte

Ermittelt über `github.com/adrg/xdg` das benutzerspezifische Datenverzeichnis und legt die Ordner beim Start an:

- **Windows:** `%LOCALAPPDATA%\gemuese-db\`
- **Linux:** `~/.local/share/gemuese-db/`
- Darin liegen `gemuese.db` (SQLite-Datei), `images/` (kopierte Bilddateien) und `backups/` (automatische Sicherungen, angelegt von `database`).

### `database` – SQLite und Migrationen

| Bestandteil | Aufgabe |
|---|---|
| `Open(path)` | Öffnet die SQLite-Datei über `modernc.org/sqlite` (Pure Go, kein CGO), setzt Pragmas, sichert bei Bedarf und migriert |
| `OpenInMemory()` | Erzeugt eine frisch migrierte In-Memory-Datenbank für Unit-Tests (ohne Sicherung) |
| `DBTX` | Gemeinsames Interface für `*sql.DB` und `*sql.Tx`, auf dem alle Repositories arbeiten |
| `WithTx(ctx, db, fn)` | Führt `fn` atomar in einer Transaktion aus (Commit bei `nil`, sonst Rollback) |
| `Migrate(db)` | Spielt alle noch offenen SQL-Migrationen in numerischer Reihenfolge ein (ohne Sicherung) |
| `Backup(ctx, db, dest)` | Schreibt per `VACUUM INTO` eine konsistente Kopie der Datenbank nach `dest` |

**Verbindungseinstellungen:**
- `foreign_keys = 1` (Fremdschlüsselprüfung aktiv, wichtig für `ON DELETE RESTRICT` und `ON DELETE CASCADE`)
- `journal_mode = WAL` und `busy_timeout = 5000`
- Maximal eine offene Verbindung, da SQLite nur einen gleichzeitigen Schreiber unterstützt.

**Regeln für Migrationen (`internal/database/migrations/`):**
- Jede Schemaänderung kommt in eine neue, fortlaufend nummerierte SQL-Datei (z. B. `004_...sql`), eingebettet per `//go:embed`.
- Bestehende Migrationen werden niemals nachträglich verändert.
- Der aktuelle Stand wird in `PRAGMA user_version` gespeichert; jede neue Migration läuft in einer eigenen Transaktion.
- Ist `user_version` höher als die höchste bekannte Migration der App, bricht der Start kontrolliert ab (Downgrade-Schutz).
- Tabellen, auf die andere Tabellen mit `ON DELETE CASCADE` verweisen (z. B. `entries`), nie per `DROP TABLE` neu anlegen. Die Fremdschlüsselprüfung ist aktiv und lässt sich innerhalb der Migrations-Transaktion nicht abschalten, das Löschen würde also die abhängigen Zeilen mitlöschen. Stattdessen `ALTER TABLE … ADD COLUMN` / `DROP COLUMN` verwenden.
- Jede Migration mit Bestandsdaten bekommt einen Test in `migrate_test.go`: Datenbank mit `migrateTo` auf den alten Stand bringen, Testdaten einfügen, migrieren und prüfen, dass nichts verloren geht.

**Automatische Sicherung vor Migrationen (`backup.go`):**
- Hat eine bestehende Datenbank (Version > 0) ausstehende Migrationen, schreibt `Open` vorher eine Kopie nach `backups/gemuese.db.bak-v<alte Version>-<Zeitstempel>`, z. B. `gemuese.db.bak-v3-20261212-181402`.
- Die Kopie entsteht mit `VACUUM INTO`. Das liest auch Änderungen, die noch in der WAL-Datei stehen, und erzeugt eine einzelne, in sich konsistente Datei.
- Schlägt die Sicherung fehl, läuft **keine** Migration und die App startet nicht.
- Es bleiben die 10 neuesten Sicherungen erhalten, ältere werden gelöscht.
- Bilddateien sind nicht Teil dieser Sicherung. Migrationen ändern nur die Datenbank, nicht den Bilderordner.

**Wiederherstellen:** App beenden, `gemuese.db` (und ggf. `gemuese.db-wal` / `gemuese.db-shm`) beiseitelegen, die gewünschte Sicherung nach `gemuese.db` kopieren. Die App muss zur Version der Sicherung passen. Eine Sicherung von Version 3 wird von einer neueren App beim nächsten Start einfach erneut migriert.
