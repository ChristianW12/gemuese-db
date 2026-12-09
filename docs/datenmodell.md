# Datenmodell

## Speicherung

Die Daten liegen in einer lokalen **SQLite-Datenbank**.

## Tabellen

Tabellen- und Spaltennamen sind englisch (siehe Konventionen in `AGENTS.md`). Der deutsche Begriff steht jeweils dabei.

### Überblick

```mermaid
erDiagram
    entries }o--|| varieties : "variety_id"
    entries }o--|| genera : "genus_id"
    entries }o--|| colors : "color_id"

    entries {
        INTEGER id PK
        TEXT name
        INTEGER variety_id FK
        INTEGER genus_id FK
        INTEGER color_id FK
        TEXT description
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
        TEXT path
        INTEGER is_cover
        TEXT updated_at
    }
```

### `entries` (Obst- und Gemüse-Einträge)

Führt alle Angaben zu einem Eintrag zusammen.

| Spalte | Typ | Beschreibung |
|---|---|---|
| `id` | INTEGER, Primärschlüssel | ID des Eintrags |
| `name` | TEXT | Vom Nutzer eingegebener Name |
| `variety_id` | INTEGER, Fremdschlüssel → `varieties.id` | Sorte |
| `genus_id` | INTEGER, Fremdschlüssel → `genera.id` | Gattung |
| `color_id` | INTEGER, Fremdschlüssel → `colors.id` | Farbe |
| `description` | TEXT | Beschreibung |

### `varieties` (Sorten)

| Spalte | Typ | Beschreibung |
|---|---|---|
| `id` | INTEGER, Primärschlüssel | ID der Sorte |
| `name` | TEXT | Name der Sorte |

### `genera` (Gattungen)

| Spalte | Typ | Beschreibung |
|---|---|---|
| `id` | INTEGER, Primärschlüssel | ID der Gattung |
| `name` | TEXT | Name der Gattung |

### `colors` (Farben)

| Spalte | Typ | Beschreibung |
|---|---|---|
| `id` | INTEGER, Primärschlüssel | ID der Farbe |
| `name` | TEXT | Name der Farbe |

### `images` (Bilder)

| Spalte | Typ | Beschreibung |
|---|---|---|
| `id` | INTEGER, Primärschlüssel | ID des Bildes |
| `path` | TEXT | Pfad zur Bilddatei |
| `is_cover` | INTEGER (Boolean: `0` / `1`) | Ob das Bild das Cover-Foto ist |
| `updated_at` | TEXT (ISO 8601) | Zeitpunkt der letzten Änderung |

SQLite hat weder einen eigenen Datums- noch einen Boolean-Typ:
- Zeitpunkte werden als ISO-8601-Text gespeichert, z. B. `2026-12-09T14:30:00Z`.
- Wahrheitswerte werden als `INTEGER` mit `0` (falsch) und `1` (wahr) gespeichert, abgesichert durch `CHECK (is_cover IN (0, 1))`. Standardwert ist `0`.

## Bilder

Bilder werden **nicht in der Datenbank** gespeichert, sondern als Dateien im Dateisystem.

### Ablauf

1. Der Nutzer zieht ein oder mehrere Bilder per **Drag and Drop** in die Anwendung.
2. Die Anwendung **verschiebt** die Datei in den Bilderordner der Anwendung (siehe unten).
3. Die Datenbank speichert den Verweis auf die Datei.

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

- **Verknüpfung von Bildern und Einträgen:** Noch nicht festgelegt. Ein Bild pro Eintrag ginge über eine Spalte `image_id` in `entries`. Mehrere Bilder pro Eintrag gingen über eine Spalte `entry_id` in `images` oder eine eigene Verknüpfungstabelle.
- **Nur ein Cover pro Eintrag:** Sobald Bilder einem Eintrag zugeordnet sind, sollte die Datenbank sicherstellen, dass pro Eintrag höchstens ein Bild `is_cover = 1` hat. Das geht in SQLite mit einem teilweisen eindeutigen Index (`CREATE UNIQUE INDEX … WHERE is_cover = 1`).
- **Pflichtfelder:** Welche Spalten in `entries` dürfen leer bleiben, z. B. wenn die Sorte unbekannt ist?
- **Sorte und Gattung:** Eine Sorte gehört fachlich meist zu genau einer Gattung. Soll `varieties` daher auf `genera` verweisen?
- **Eindeutige Namen:** Sollen Namen in `varieties`, `genera` und `colors` eindeutig sein, damit z. B. „Rot“ nicht doppelt angelegt wird?
- Benennung der Bilddateien, z. B. eindeutige ID statt Originalname, damit es keine Namenskonflikte gibt
- In der Datenbank nur den relativen Pfad zum Bilderordner speichern, damit der Ordner später verschiebbar bleibt
- Umgang mit Dateien, die schon im Bilderordner liegen oder gelöscht wurden
- Erlaubte Bildformate und maximale Dateigröße
