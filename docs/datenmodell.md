# Datenmodell

## Speicherung

Die Daten liegen in einer lokalen **SQLite-Datenbank**. Das Schema entsteht über die Migrationen in `internal/database/migrations/` (siehe [architektur.md](architektur.md)).

## Tabellen

Tabellen- und Spaltennamen sind englisch (siehe Konventionen in `AGENTS.md`). Der deutsche Begriff steht jeweils dabei.

### Überblick

```mermaid
erDiagram
    entries }o--o| varieties : "variety_id"
    entries }o--o| genera : "genus_id"
    entries }o--o| colors : "color_id"
    entries |o--o{ images : "entry_id"

    entries {
        INTEGER id PK
        TEXT name
        TEXT description
        INTEGER variety_id FK
        INTEGER genus_id FK
        INTEGER color_id FK
        TEXT created_at
        TEXT updated_at
    }
    varieties {
        INTEGER id PK
        TEXT name
    }
    genera {
        INTEGER id PK
        TEXT name
    }
    colors {
        INTEGER id PK
        TEXT name
    }
    images {
        INTEGER id PK
        INTEGER entry_id FK
        TEXT path
        INTEGER is_cover
        TEXT updated_at
    }
```

### `entries` (Obst- und Gemüse-Einträge)

Führt alle Angaben zu einem Eintrag zusammen. Pflicht ist nur der Name.

| Spalte | Typ | Beschreibung |
|---|---|---|
| `id` | INTEGER, Primärschlüssel | ID des Eintrags |
| `name` | TEXT, Pflicht | Vom Nutzer eingegebener Name |
| `description` | TEXT, Standard `''` | Beschreibung |
| `variety_id` | INTEGER, optional, → `varieties.id` | Sorte |
| `genus_id` | INTEGER, optional, → `genera.id` | Gattung |
| `color_id` | INTEGER, optional, → `colors.id` | Farbe |
| `created_at` | TEXT (ISO 8601) | Zeitpunkt der Anlage |
| `updated_at` | TEXT (ISO 8601) | Zeitpunkt der letzten Änderung |

Die Fremdschlüssel sind `ON DELETE RESTRICT`: Eine Sorte, Gattung oder Farbe lässt sich nicht löschen, solange ein Eintrag sie verwendet.

### `varieties` (Sorten), `genera` (Gattungen), `colors` (Farben)

Alle drei Tabellen sind gleich aufgebaut:

| Spalte | Typ | Beschreibung |
|---|---|---|
| `id` | INTEGER, Primärschlüssel | ID |
| `name` | TEXT, eindeutig ohne Beachtung der Groß-/Kleinschreibung | Name, z. B. „Rot“ |

Durch `UNIQUE COLLATE NOCASE` kann es „Rot“ und „rot“ nicht gleichzeitig geben.

### `images` (Bilder)

Jedes Bild gehört zu genau einem Eintrag.

| Spalte | Typ | Beschreibung |
|---|---|---|
| `id` | INTEGER, Primärschlüssel | ID des Bildes |
| `entry_id` | INTEGER, optional, → `entries.id` | Zugehöriger Eintrag. `NULL`, solange das Bild importiert, der Eintrag aber noch nicht gespeichert ist. |
| `path` | TEXT, eindeutig | Dateiname relativ zum Bilderordner |
| `is_cover` | INTEGER (Boolean: `0` / `1`) | Ob das Bild das Cover-Foto ist |
| `updated_at` | TEXT (ISO 8601) | Zeitpunkt der letzten Änderung |

- `ON DELETE CASCADE`: Wird ein Eintrag gelöscht, verschwinden auch seine Bild-Datensätze. Die Dateien löscht die Anwendung.
- Ein teilweiser eindeutiger Index (`… WHERE is_cover = 1`) stellt sicher, dass jeder Eintrag höchstens ein Cover hat.
- Hat ein Eintrag Bilder, aber kein gewähltes Cover, wird das erste Bild automatisch zum Cover.

SQLite hat weder einen eigenen Datums- noch einen Boolean-Typ:
- Zeitpunkte werden als ISO-8601-Text in UTC gespeichert, z. B. `2026-12-09T14:30:00Z`.
- Wahrheitswerte werden als `INTEGER` mit `0` (falsch) und `1` (wahr) gespeichert, abgesichert durch `CHECK (is_cover IN (0, 1))`. Standardwert ist `0`.

## Bilder

Bilder werden **nicht in der Datenbank** gespeichert, sondern als Dateien im Dateisystem.

### Ablauf

1. Der Nutzer zieht ein oder mehrere Bilder per **Drag and Drop** ins Formular oder wählt sie über „Dateien auswählen“.
2. Die Anwendung **kopiert** jede Datei in den Bilderordner. Das Original bleibt unverändert liegen.
3. Die Kopie bekommt einen zufälligen Namen (32 Hex-Zeichen plus Endung), damit es keine Namenskonflikte gibt.
4. Ein Datensatz mit `entry_id = NULL` wird angelegt. Das Bild erscheint sofort als Vorschau.
5. **Speichern:** Die Bilder werden dem Eintrag zugeordnet.
6. **Formular verlassen ohne Speichern:** Die gerade importierten Bilder werden wieder entfernt.
7. **Beim Start:** Übrig gebliebene Bilder ohne Eintrag und Dateien ohne Datensatz (z. B. nach einem Absturz) werden aufgeräumt.

Weil nur Kopien entfernt werden, gehen dabei nie Originale verloren.

**Erlaubt** sind JPG, PNG, WebP und GIF bis höchstens 25 MB pro Datei.

### Speicherort

Die Anwendungsdaten liegen im Benutzerverzeichnis, unter Windows in **`%LOCALAPPDATA%`** (`AppData\Local`):

```
%LOCALAPPDATA%\gemuese-db\
├── gemuese.db     # SQLite-Datenbank
└── images\        # Bilddateien
```

**Warum Local statt Roaming:** `AppData\Roaming` wird in Domänenumgebungen zwischen Rechnern synchronisiert und ist für kleine Konfigurationsdateien gedacht. Eine Datenbank mit Bildern kann groß werden und gehört daher nach `Local`.

Unter Linux entspricht das `~/.local/share/gemuese-db/`.

## Offen

- **Sorte und Gattung:** Eine Sorte gehört fachlich meist zu genau einer Gattung. Soll `varieties` daher auf `genera` verweisen?
- **Weitere Felder:** z. B. Menge, Einheit, Erntedatum, Lagerort
