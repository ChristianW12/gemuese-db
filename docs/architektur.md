# Architektur

Dieses Dokument beschreibt, wie der Code aufgebaut ist und welcher Code wohin gehört. Das Datenmodell steht in [datenmodell.md](datenmodell.md), die Planung der Updates in [updates.md](updates.md).

## Grundprinzipien

- **Ein Paket, eine Aufgabe.** Jeder Ordner in `internal/` ist ein eigenes Go-Paket mit klar abgegrenzter Verantwortung.
- **Aufteilung nach Fachthema, nicht nach Technik.** Model, Repository und Service eines Themas liegen zusammen, z. B. in `entry/`. Es gibt keine Sammelordner wie `models/` oder `repositories/`.
- **Abhängigkeiten zeigen nur nach unten.** Ein Service ruft ein Repository auf, nie umgekehrt. Go verbietet Import-Zyklen ohnehin.
- **`internal/` kennt Wails nicht.** Kein Paket in `internal/` importiert `github.com/wailsapp/wails`. Nur `main.go` kennt Wails.
- **`main.go` verbindet nur.** Dort werden die Pakete beim Start einmal zusammengesteckt, ohne eigene Logik.
- **Interfaces nur bei Bedarf.** Es gilt die Go-Regel „accept interfaces, return structs“. Bisher gibt es nur ein Interface, `database.DBTX`.

## Ordnerstruktur

```
gemuese-db/
├── main.go                  # Einstiegspunkt: Pakete verbinden, Wails starten
└── internal/
    ├── paths/               # Speicherorte ermitteln und anlegen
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
    └── image/               # Bilder
        ├── model.go
        ├── repository.go
        ├── storage.go       # Dateien im Bilderordner
        ├── handler.go       # liefert /images/<name> aus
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

`entry` kennt `image` und `catalog`, weil ein Eintrag Bilder und Katalogwerte hat. Umgekehrt kennen `image` und `catalog` keine Einträge.

## Pakete

### `paths` – Speicherorte

Ermittelt beim Start über `github.com/adrg/xdg`, wo Datenbank und Bilder liegen, und legt fehlende Ordner an.

```go
type Paths struct {
    DataDir  string // %LOCALAPPDATA%\gemuese-db
    Database string // %LOCALAPPDATA%\gemuese-db\gemuese.db
    Images   string // %LOCALAPPDATA%\gemuese-db\images
}
```

### `database` – Datenbankverbindung

| Bestandteil | Aufgabe |
|---|---|
| `Open(path)` | Öffnet die SQLite-Datei mit dem Treiber `modernc.org/sqlite` (reines Go, kein CGO) und führt die Migrationen aus |
| `OpenInMemory()` | Leere Datenbank im Arbeitsspeicher für Tests, mit denselben Migrationen |
| `DBTX` | Interface, das `*sql.DB` und `*sql.Tx` erfüllen. Repositories arbeiten darauf. |
| `WithTx(ctx, db, fn)` | Führt `fn` in einer Transaktion aus: Commit bei Erfolg, Rollback bei Fehler |
| `Migrate` | Führt alle noch nicht angewendeten Migrationen aus |

Jede Verbindung bekommt `foreign_keys(1)`, `journal_mode(WAL)` und `busy_timeout(5000)`. Es gibt nur eine offene Verbindung, weil SQLite ohnehin nur einen Schreiber gleichzeitig erlaubt.

Das Paket enthält keine Fachlogik.

#### Migrationen

- Jede Änderung am Schema ist eine neue, fortlaufend nummerierte Datei, z. B. `004_add_harvest_date.sql`.
- Bereits ausgelieferte Migrationen werden **nie nachträglich geändert**.
- Die Dateien sind per `embed` in die Binary eingebunden.
- Die Nummer der zuletzt angewendeten Migration steht in `PRAGMA user_version`.
- Beim Start werden nur Migrationen mit höherer Nummer ausgeführt, jede in einer eigenen Transaktion.
- Ist die Datenbank neuer als die App, bricht der Start mit einer Fehlermeldung ab (Schutz vor Downgrades).

### `catalog` – Sorten, Gattungen, Farben

Die drei Nachschlagetabellen sind gleich aufgebaut und liegen in einem Paket. `Kind` (`variety`, `genus`, `color`) wählt die Tabelle. Den Tabellennamen liefert ein `switch` als Whitelist, er wird nie aus Eingaben zusammengesetzt.

Service-Methoden: `All`, `Create`, `Rename`, `Delete`. `Delete` wird abgelehnt, solange ein Eintrag den Wert verwendet.

### `image` – Bilder

| Bestandteil | Aufgabe |
|---|---|
| `Storage` | Datei in den Bilderordner kopieren, eindeutig benennen, löschen, auflisten |
| `Repository` | SQL für die Tabelle `images`, inklusive Zuordnung zu einem Eintrag und Cover |
| `Service` | API fürs Frontend: `Import(paths)` und `Discard(ids)` |
| `Handler` | `http.Handler`, der `/images/<name>` aus dem Bilderordner ausliefert |
| `CleanupUnassigned` | Räumt beim Start Bilder ohne Eintrag und Dateien ohne Datensatz auf |

`CleanupUnassigned` ist bewusst eine Funktion und keine Service-Methode: Wails stellt jede exportierte Methode eines Services dem Frontend bereit.

`Storage` und `Handler` akzeptieren nur Dateinamen, die dem selbst erzeugten Muster entsprechen (32 Hex-Zeichen plus Bildendung). Dadurch kann nie auf Dateien außerhalb des Bilderordners zugegriffen werden.

### `entry` – Einträge

| Bestandteil | Aufgabe |
|---|---|
| `Repository` | SQL für `entries`. `List` und `Get` laden die Katalognamen per `LEFT JOIN`, `List` zusätzlich Cover und Bildanzahl. |
| `Service` | `List`, `Get`, `Create`, `Update`, `Delete` |

- **`Create` und `Update`** speichern den Eintrag und ordnen die Bilder in **einer** Transaktion zu. Bilder, die bei `Update` nicht mehr übergeben werden, werden gelöscht.
- **`Delete`** löscht den Eintrag. Die Bild-Datensätze entfernt `ON DELETE CASCADE`, die Dateien löscht der Service.
- Dateien werden immer erst **nach** dem Commit gelöscht. Schlägt das fehl, ist die Datenbank trotzdem korrekt, und die Aufräumfunktion beim Start entfernt die übrigen Dateien.

## Aufbau eines Fachpakets

`catalog`, `entry` und `image` folgen demselben Muster:

| Datei | Aufgabe | Kennt |
|---|---|---|
| `model.go` | Wie sieht ein Datensatz in Go aus? | nichts |
| `repository.go` | Wie kommt er in die Datenbank und wieder heraus? Hier steht das SQL. | `database.DBTX` |
| `service.go` | Was darf das Frontend tun? Prüft Eingaben, steuert Abläufe. | das Repository |

```
Frontend ──► Service ──► Repository ──► SQLite
```

- **Repository:** Enthält nur Datenzugriff. `WithTx(tx)` liefert eine Kopie, die innerhalb einer Transaktion arbeitet.
- **Service:** Enthält kein SQL. Seine exportierten Methoden sind die API, die Wails dem Frontend bereitstellt. Fehlermeldungen sind deutsch, weil sie direkt angezeigt werden.

## `main.go`

1. Speicherorte ermitteln (`paths.Resolve`)
2. Datenbank öffnen und migrieren (`database.Open`)
3. Repositories, `image.Storage` und Services erzeugen
4. Übrig gebliebene Bilder aufräumen (`image.CleanupUnassigned`)
5. Services bei Wails registrieren
6. Fenster öffnen und die App starten

Außerdem:
- **Bilder ausliefern:** Eine Middleware im Asset-Server leitet Anfragen auf `/images/` an den `image.Handler` weiter, alles andere geht an die Angular-App. So funktioniert `<img src="/images/…">`.
- **Drag and Drop:** Das Fenster hat `EnableFileDrop: true`. Beim Wails-Ereignis `WindowFilesDropped` sendet `main.go` die Dateipfade als Event `files-dropped` ans Frontend.

## Frontend

```
frontend/src/app/
├── app.routes.ts        # Routen, hash-basiert, Seiten werden bei Bedarf geladen
├── layout/header/       # Kopfleiste
├── catalog/             # catalog.service.ts, catalog-manager/
├── entry/               # entry.service.ts, entry-list/, entry-detail/, entry-form/, entry-table/
├── image/               # image.service.ts, image-drop-zone/
├── manage/              # Seite „Einträge verwalten“
└── shared/              # combobox/, confirm-dialog/, fuzzy.ts, format.ts, errors.ts
```

| Route | Seite |
|---|---|
| `#/eintraege` | Alle Einträge als Karten, mit Suche |
| `#/eintraege/neu` | Neuer Eintrag |
| `#/eintraege/:id` | Detailansicht |
| `#/eintraege/:id/bearbeiten` | Eintrag bearbeiten |
| `#/verwalten` | Tabelle aller Einträge und Pflege von Sorten, Gattungen und Farben |

- Wails erzeugt aus den registrierten Services TypeScript-Funktionen in `frontend/bindings/`. Diese Dateien werden nicht von Hand bearbeitet und nicht eingecheckt.
- Pro Backend-Service gibt es einen Angular-Service, der die Bindings kapselt. Komponenten rufen nie direkt die Bindings auf.
- Die Feature-Ordner im Frontend spiegeln die Pakete im Backend.
- **Fuzzy-Suche** (`shared/fuzzy.ts`): eigene Implementierung ohne Abhängigkeit. Ignoriert Groß-/Kleinschreibung und Umlaute, findet Zeichen in Reihenfolge („tmt“ → „Tomate“) und toleriert Tippfehler.
- **Combobox** (`shared/combobox/`): Auswahl von Sorte, Gattung und Farbe mit Fuzzy-Suche. Gibt es keinen passenden Wert, bietet sie „… neu anlegen“ an.

## Beispielablauf: Bild per Drag and Drop

1. **Frontend:** Der Nutzer zieht `tomate.jpg` auf die Drop-Zone (Attribut `data-file-drop-target`).
2. **`main.go`:** Empfängt `WindowFilesDropped` und sendet `files-dropped` mit dem Pfad.
3. **Formular:** Ruft `ImageService.Import` auf.
4. **`image.Storage`:** Prüft Format und Größe und kopiert die Datei unter neuem Namen in den Bilderordner.
5. **`image.Repository`:** Legt den Datensatz mit `entry_id = NULL` an.
6. **Formular:** Zeigt das Bild über `/images/<name>` als Vorschau.
7. **Speichern:** `EntryService.Create` ordnet das Bild in derselben Transaktion wie den Eintrag zu.

**Fehlerfall:** Schlägt Schritt 5 fehl, löscht der Service die Kopie aus Schritt 4 wieder. Verlässt der Nutzer das Formular ohne Speichern, ruft das Frontend `ImageService.Discard` auf.

## Tests

- Repositories und Services werden gegen eine echte SQLite-Datenbank im Arbeitsspeicher getestet, mit denselben Migrationen wie im Betrieb.
- `image` testet zusätzlich Kopieren, Aufräumen und dass der Handler keine fremden Pfade ausliefert.
- Im Frontend ist die Fuzzy-Suche getestet (`shared/fuzzy.spec.ts`).
- Befehle: `go test ./...` und im Ordner `frontend/` `npm test`.
