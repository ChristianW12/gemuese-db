# Datenmodell

## Speicherung

Die Daten liegen in einer lokalen **SQLite-Datenbank**. Das Schema entsteht über die Migrationen in `internal/database/migrations/` (siehe [backend/struktur.md](backend/struktur.md)).

## Grundidee: dynamisches Schema pro Art

Verschiedene Obst- und Gemüse-Arten brauchen verschiedene Eigenschaften: Eine Kartoffel hat z. B. einen *Kochtyp*, eine Tomate eine *Wuchsform*. Deshalb gibt es keine festen Spalten wie „Farbe“ in `entries`, sondern:

- **`plant_types`**: die Arten, z. B. „Tomate“ oder „Kartoffel“.
- **`attribute_definitions`**: die Spalten, die eine Art definiert, z. B. „Kochtyp“ bei „Kartoffel“.
- **`entry_attribute_values`**: der konkrete Wert eines Eintrags für eine Spalte, z. B. „festkochend“.

Die Arten und ihre Spalten werden in der App auf der Seite „Arten & Schema“ gepflegt.

## Tabellen

Tabellen- und Spaltennamen sind englisch (siehe Konventionen in `AGENTS.md`). Der deutsche Begriff steht jeweils dabei.

### Überblick

```mermaid
erDiagram
    plant_types ||--o{ attribute_definitions : "plant_type_id"
    attribute_definitions ||--o{ attribute_options : "attribute_id"
    plant_types ||--o{ entries : "plant_type_id"
    entries |o--o{ images : "entry_id"
    entries ||--o{ entry_attribute_values : "entry_id"
    attribute_definitions ||--o{ entry_attribute_values : "attribute_id"
    attribute_options |o--o{ entry_attribute_values : "option_id"

    plant_types {
        INTEGER id PK
        TEXT name
    }
    attribute_definitions {
        INTEGER id PK
        INTEGER plant_type_id FK
        TEXT name
        TEXT field_type
        INTEGER sort_order
    }
    attribute_options {
        INTEGER id PK
        INTEGER attribute_id FK
        TEXT name
    }
    entries {
        INTEGER id PK
        TEXT name
        TEXT number
        TEXT description
        INTEGER plant_type_id FK
        INTEGER available
        TEXT created_at
        TEXT updated_at
    }
    entry_attribute_values {
        INTEGER id PK
        INTEGER entry_id FK
        INTEGER attribute_id FK
        TEXT value
        INTEGER option_id FK
    }
    images {
        INTEGER id PK
        INTEGER entry_id FK
        TEXT path
        INTEGER is_cover
        TEXT updated_at
    }
```

### `plant_types` (Obst-/Gemüse-Arten)

| Spalte | Typ | Beschreibung |
|---|---|---|
| `id` | INTEGER, Primärschlüssel | ID der Art |
| `name` | TEXT, eindeutig ohne Beachtung der Groß-/Kleinschreibung | Name, z. B. „Tomate“ (max. 100 Zeichen) |

Eine Art lässt sich nur löschen, solange kein Eintrag sie verwendet (`entries.plant_type_id … ON DELETE RESTRICT`). Beim Löschen verschwinden ihre Spalten mit (`ON DELETE CASCADE`).

### `attribute_definitions` (Spalten einer Art)

| Spalte | Typ | Beschreibung |
|---|---|---|
| `id` | INTEGER, Primärschlüssel | ID der Spalte |
| `plant_type_id` | INTEGER, Pflicht, → `plant_types.id` | Zugehörige Art |
| `name` | TEXT, Pflicht | Anzeigename, z. B. „Kochtyp“ (max. 100 Zeichen) |
| `field_type` | TEXT: `text`, `number`, `date`, `boolean`, `select` | Steuert Eingabefeld, Prüfung und Filterbarkeit |
| `sort_order` | INTEGER | Reihenfolge im Formular und in der Detailansicht |

- `UNIQUE (plant_type_id, name)` mit `COLLATE NOCASE`: Innerhalb einer Art gibt es jeden Spaltennamen nur einmal. Zwei Arten dürfen aber beide eine eigene Spalte „Farbe“ haben.
- Der Feldtyp lässt sich nach dem Anlegen nicht ändern, weil vorhandene Werte sonst nicht mehr passen könnten. Wer einen anderen Typ braucht, legt eine neue Spalte an.
- Eine neu angelegte Spalte ist bei allen bestehenden Einträgen leer, weil es für sie noch keine Zeilen in `entry_attribute_values` gibt.

### `attribute_options` (Auswahlwerte)

Die Werte, die eine Spalte vom Typ `select` anbietet, z. B. „festkochend“ und „mehlig“.

| Spalte | Typ | Beschreibung |
|---|---|---|
| `id` | INTEGER, Primärschlüssel | ID des Werts |
| `attribute_id` | INTEGER, Pflicht, → `attribute_definitions.id` | Zugehörige Spalte |
| `name` | TEXT, Pflicht | Wert (max. 100 Zeichen), je Spalte eindeutig ohne Beachtung der Groß-/Kleinschreibung |

Einträge verweisen per ID auf den Wert. Eine Umbenennung wirkt deshalb sofort bei allen Einträgen.

### `entries` (Obst- und Gemüse-Einträge)

Enthält nur die Angaben, die jeder Eintrag unabhängig von der Art hat.

| Spalte | Typ | Beschreibung |
|---|---|---|
| `id` | INTEGER, Primärschlüssel | ID des Eintrags |
| `name` | TEXT, Pflicht | Name (max. 200 Zeichen) |
| `number` | TEXT, Standard `''` | Frei gewählte Nummer zur einfacheren Verwaltung im Alltag (optional, max. 100 Zeichen, nicht eindeutig) |
| `description` | TEXT, Standard `''` | Beschreibung (max. 25.000 Zeichen) |
| `plant_type_id` | INTEGER, Pflicht, → `plant_types.id` | Art des Eintrags |
| `available` | INTEGER, Pflicht, Standard `1` | Ob das Obst oder Gemüse verfügbar ist (`1`) oder nicht (`0`), abgesichert durch `CHECK (available IN (0, 1))` |
| `created_at` | TEXT (ISO 8601) | Zeitpunkt der Anlage |
| `updated_at` | TEXT (ISO 8601) | Zeitpunkt der letzten Änderung |

`plant_type_id` wurde per `ALTER TABLE` ergänzt (siehe Migration 004 unten). SQLite kann einer bestehenden Spalte kein `NOT NULL` hinzufügen. Zwei Trigger (`entries_plant_type_required_insert` und `…_update`) verhindern deshalb, dass die Spalte leer bleibt.

### `entry_attribute_values` (Werte der Einträge)

Eine Zeile pro **ausgefülltem** Feld. Ist ein Feld leer, gibt es keine Zeile.

| Spalte | Typ | Beschreibung |
|---|---|---|
| `id` | INTEGER, Primärschlüssel | ID |
| `entry_id` | INTEGER, Pflicht, → `entries.id` | Eintrag |
| `attribute_id` | INTEGER, Pflicht, → `attribute_definitions.id` | Spalte |
| `value` | TEXT, Standard `''` | Wert für `text`, `number` (z. B. `12.5`), `date` (`YYYY-MM-DD`) und `boolean` (`1` = Ja, `0` = Nein) |
| `option_id` | INTEGER, optional, → `attribute_options.id` | Gewählter Wert bei `select` |

- `UNIQUE (entry_id, attribute_id)`: höchstens ein Wert pro Eintrag und Spalte.
- `ON DELETE CASCADE` an `entry_id` und `attribute_id`: Wird ein Eintrag oder eine Spalte gelöscht, verschwinden die Werte mit.
- `option_id` nutzt das Standardverhalten `NO ACTION` statt `RESTRICT`. Die Prüfung läuft dadurch erst am Ende der Anweisung: Beim Löschen einer Spalte werden ihre Auswahlwerte und die Werte der Einträge gemeinsam entfernt. Ein einzelner Auswahlwert, den noch ein Eintrag nutzt, lässt sich dagegen nicht löschen.
- Wechselt ein Eintrag die Art, entfernt das Backend alle Werte der alten Art.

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

## Migration 004: vom festen zum dynamischen Schema

Bis Version 003 hatte jeder Eintrag die festen Spalten Sorte, Gattung und Farbe. `004_dynamic_schema.sql` überführt die Daten ohne Verlust:

| Vorher | Nachher |
|---|---|
| `varieties` (Sorten) | `plant_types` mit denselben IDs und Namen. In der Spalte „Sorte“ standen fachlich die Arten (Tomate, Kartoffel, ...). |
| Einträge ohne Sorte | Art „Allgemein“ |
| `colors` (Farben) | Auswahl-Spalte „Farbe“ bei jeder Art, deren Einträge eine Farbe hatten, mit den dort verwendeten Farben als Auswahlwerten |
| `genera` (Gattungen) | Auswahl-Spalte „Gattung“, analog zur Farbe |

**Wichtig:** `entries` wird dabei nicht gelöscht und neu angelegt. Die Fremdschlüsselprüfung ist aktiv, und `images.entry_id` hat `ON DELETE CASCADE`: `DROP TABLE entries` würde alle Bildzeilen löschen. Beim nächsten Start würde `image.CleanupUnassigned` dann auch die Bilddateien entfernen. Die Spalten werden stattdessen per `ALTER TABLE … ADD COLUMN` und `… DROP COLUMN` geändert.

Mit dem echten Bestand getestet: 1.115 Einträge und 904 Bilder blieben vollständig erhalten, ebenso alle 503 Farb- und 120 Gattungswerte. Daraus entstanden 23 Arten, 12 Spalten und 101 Auswahlwerte.

## Migration 005: Verfügbarkeit

`005_entry_available.sql` ergänzt `entries` per `ALTER TABLE … ADD COLUMN` um `available`. Das Feld hat jeder Eintrag, unabhängig von seiner Art, und ist deshalb eine feste Spalte und kein dynamisches Attribut. Bestehende Einträge stehen danach auf „verfügbar“. Die Migration läuft wie alle anderen mit automatischem Backup davor.

## Migration 006: Nummer

`006_entry_number.sql` ergänzt `entries` per `ALTER TABLE … ADD COLUMN` um `number` (`TEXT NOT NULL DEFAULT ''`). Wie `name` und `available` gehört die Nummer fest zu jedem Eintrag und lässt sich nicht über „Arten & Schema“ verändern. Sie ist ein optionaler Freitext ohne Eindeutigkeitszwang. Bestehende Einträge starten mit leerer Nummer.

## Sicherungen

Bevor eine Migration eine bestehende Datenbank verändert, schreibt `database.Open` automatisch eine Sicherung (`VACUUM INTO`). Ohne erfolgreiche Sicherung läuft keine Migration. Details stehen in [backend/struktur.md](backend/struktur.md).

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
├── backups\       # Automatische Sicherungen vor Migrationen
└── images\        # Bilddateien
```

**Warum Local statt Roaming:** `AppData\Roaming` wird in Domänenumgebungen zwischen Rechnern synchronisiert und ist für kleine Konfigurationsdateien gedacht. Eine Datenbank mit Bildern kann groß werden und gehört daher nach `Local`.

Unter Linux entspricht das `~/.local/share/gemuese-db/`.
