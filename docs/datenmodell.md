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
    sheet_formats ||--o{ label_templates : "sheet_format_id"
    label_templates ||--o{ label_template_types : "template_id"
    plant_types ||--o{ label_template_types : "plant_type_id"
    label_templates ||--o{ label_template_fields : "template_id"
    label_template_fields ||--o{ label_field_attributes : "field_id"
    attribute_definitions ||--o{ label_field_attributes : "attribute_id"
    label_templates |o--o{ plant_types : "default_label_template_id"

    plant_types {
        INTEGER id PK
        TEXT name
        INTEGER default_label_template_id FK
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
| `field_type` | TEXT: `text`, `number`, `date`, `boolean`, `select`, `months` | Steuert Eingabefeld, Prüfung und Filterbarkeit |
| `sort_order` | INTEGER | Reihenfolge im Formular und in der Detailansicht |

- `UNIQUE (plant_type_id, name)` mit `COLLATE NOCASE`: Innerhalb einer Art gibt es jeden Spaltennamen nur einmal. Zwei Arten dürfen aber beide eine eigene Spalte „Farbe“ haben.
- Für die Liste aller Spalten über alle Arten gibt es bewusst keine eigene Tabelle. Sie ergibt sich aus dieser Tabelle, gruppiert nach Name und Feldtyp (`known-attributes.ts` im Frontend), und kann deshalb nie davon abweichen. Gleichnamige Spalten verschiedener Arten teilen sich nur die Vorschläge, nicht die Werte.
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
| `value` | TEXT, Standard `''` | Wert für `text`, `number` (z. B. `12.5`), `date` (`YYYY-MM-DD`), `boolean` (`1` = Ja, `0` = Nein) und `months` (sortierte Monatszahlen, z. B. `2,3,4` oder `1,11,12`) |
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

### Etiketten

Alle Maße sind Millimeter, das Papier ist immer A4 hoch. Bedienung und Entscheidungen: [etiketten.md](etiketten.md).

**`sheet_formats`** (Bogenformate)

| Spalte | Typ | Beschreibung |
|---|---|---|
| `id` | INTEGER, Primärschlüssel | ID des Formats |
| `name` | TEXT, eindeutig ohne Beachtung der Groß-/Kleinschreibung | Name (max. 100 Zeichen) |
| `label_width_mm`, `label_height_mm` | REAL, größer als 0 (Prüfregel: mind. 10 mm) | Größe eines Etiketts |
| `margin_top_mm`, `margin_left_mm`, `margin_right_mm`, `margin_bottom_mm` | REAL, Standard `0` | Seitenränder (rechts/unten sind Mindestränder) |
| `gap_x_mm`, `gap_y_mm` | REAL, Standard `0` | Abstand zwischen den Etiketten |
| `cut_marks` | INTEGER (`0` / `1`) | Schnittlinien drucken |

Spalten und Zeilen werden nicht mehr gespeichert, sondern aus Etikettgröße, Rändern und Abständen berechnet.

**`label_templates`** (Vorlagen)

| Spalte | Typ | Beschreibung |
|---|---|---|
| `id` | INTEGER, Primärschlüssel | ID der Vorlage |
| `name` | TEXT, eindeutig ohne Beachtung der Groß-/Kleinschreibung | Name (max. 100 Zeichen) |
| `sheet_format_id` | INTEGER, Pflicht, → `sheet_formats.id` | Bogenformat, `ON DELETE RESTRICT` |
| `applies_to_all` | INTEGER (`0` / `1`), Standard `1` | Gilt für alle Arten. Bei `0` zählen die Zeilen in `label_template_types`. |
| `padding_mm` | REAL, Standard `2` | Innenabstand des Etiketts |
| `image_position` | TEXT: `none`, `left`, `right`, `top`, Standard `none` | Cover-Bild links, rechts oder über dem Text |
| `image_size_mm` | REAL, 5 bis 200, Standard `20` | Kantenlänge des quadratischen Bilds |
| `image_hide_if_missing` | INTEGER (`0` / `1`), Standard `1` | Ohne Bild nutzt der Text die volle Breite, sonst bleibt der Platz frei |
| `small_image_count` | INTEGER, 0 bis 5, Standard `0` | Höchstzahl kleiner Zusatzbilder unter dem Cover (0 = aus) |
| `small_image_size_mm` | REAL, 4 bis 30, Standard `8` | Kantenlänge eines kleinen Zusatzbilds |
| `created_at`, `updated_at` | TEXT (ISO 8601) | Zeitpunkte der Anlage und letzten Änderung |

**`label_template_types`** ordnet Vorlagen Arten zu (`template_id`, `plant_type_id`, zusammen Primärschlüssel, beide `ON DELETE CASCADE`).

**`label_template_fields`** (Felder einer Vorlage, von oben nach unten)

| Spalte | Typ | Beschreibung |
|---|---|---|
| `id` | INTEGER, Primärschlüssel | ID des Felds |
| `template_id` | INTEGER, Pflicht, → `label_templates.id` | Vorlage, `ON DELETE CASCADE` |
| `sort_order` | INTEGER | Reihenfolge |
| `kind` | TEXT: `name`, `number`, `plant_type`, `available`, `description`, `attribute`, `text` | Was gedruckt wird |
| `text` | TEXT, Standard `''` | Fester Text, nur bei `text` (max. 200 Zeichen) |
| `show_label` | INTEGER (`0` / `1`) | Feldname vor dem Wert, z. B. „Farbe: Rot“ |
| `hide_if_missing` | INTEGER (`0` / `1`), Standard `1` | Zeile weglassen, wenn der Wert fehlt, sonst „–“ zeigen |
| `font_size_pt` | REAL, 4 bis 72 | Schriftgröße in Punkt |
| `bold` | INTEGER (`0` / `1`) | Fett |
| `align` | TEXT: `left`, `center`, `right` | Ausrichtung |
| `max_lines` | INTEGER, 1 bis 20 | Höchstzahl der Zeilen |

**`label_field_attributes`** verknüpft ein Feld der Sorte `attribute` mit Spalten (`field_id`, `attribute_id`, zusammen Primärschlüssel, beide `ON DELETE CASCADE`). Ein Feld „Farbe“ kann so die Spalten „Farbe“ mehrerer Arten zeigen.

**`plant_types.default_label_template_id`** (optional, → `label_templates.id`, `ON DELETE SET NULL`) ist die Vorlage, die beim Drucken von Einträgen der Art vorausgewählt wird.

### Datentypen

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

## Migration 007: Etiketten

`007_labels.sql` legt die fünf Etiketten-Tabellen an, fügt drei Bogenformate als Startpunkt ein und ergänzt `plant_types` per `ALTER TABLE … ADD COLUMN` um `default_label_template_id`. Bestehende Daten ändern sich nicht (geprüft in `TestMigrate007KeepsAllData`).

## Migration 008: Cover-Bild auf Etiketten

`008_label_image.sql` ergänzt `label_templates` per `ALTER TABLE … ADD COLUMN` um `image_position`, `image_size_mm` und `image_hide_if_missing`. Bestehende Vorlagen bleiben unverändert und haben zunächst kein Bild.

## Migration 009: Fortlaufende Etikettenanordnung und Hochkant-Bild

`009_label_flow.sql` ersetzt `columns` und `rows` in `sheet_formats` durch `margin_right_mm` und `margin_bottom_mm`. Der bisher ungenutzte Platz wird auf 0,01 mm gerundet zum Rand, sodass bestehende Formate ihr Raster exakt behalten. Außerdem wird `image_position = 'top'` in `label_templates` erlaubt (Spaltentausch per `ALTER TABLE`, um `ON DELETE CASCADE` nicht auszulösen).

## Migration 010: Kleine Zusatzbilder auf Etiketten

`010_label_small_images.sql` ergänzt `label_templates` per `ALTER TABLE … ADD COLUMN` um `small_image_count` (`0` bis `5`, Standard `0`) und `small_image_size_mm` (`4` bis `30`, Standard `8`). Bestehende Vorlagen bleiben unverändert.

## Migration 011: Feldtyp Monate

`011_months_field.sql` erlaubt in `attribute_definitions` den Feldtyp `months` (beliebig viele Monate, z. B. für Aussaatzeiten). Die geänderte `CHECK`-Regel braucht einen Spaltentausch per `ALTER TABLE`, um `ON DELETE CASCADE` nicht auszulösen. Bestehende Spalten, Auswahlwerte, Werte und Etiketten-Verknüpfungen bleiben unverändert.

Gespeichert wird nur die Menge der Monate, kein Start und Ende. Dadurch sind Zeiträume über den Jahreswechsel und Lücken ohne Sonderfall möglich.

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
