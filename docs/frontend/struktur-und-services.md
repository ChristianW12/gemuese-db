# Frontend: Struktur, Routing und Services

Dieses Dokument beschreibt den technischen Aufbau des Angular-Frontends, das Routing sowie die Services und Hilfsmodule. Alle Seiten, Komponenten und Bedienelemente im Detail findest du in [seiten-und-komponenten.md](seiten-und-komponenten.md).

## Tech-Stack & Konventionen im Frontend

- **Framework:** Angular 22 mit Standalone Components (`@Component` ohne `NgModule`) und reaktiven **Signals** (`signal`, `computed`, `effect`, `input`, `output`, `model`).
- **Styling:** Tailwind CSS 4. Ruhige `stone`-Grautöne für Flächen, Rahmen und Text; `green-700` ausschließlich für Primäraktionen und aktive Zustände; `red-700` für destruktive Bestätigungen und Fehlermeldungen.
- **Backend-Zugriff:** Ausschließlich über sechs Angular-Services (`EntryService`, `SchemaService`, `ImageService`, `ImportService`, `LabelService`, `UpdateService`), die die von Wails generierten Bindings unter `frontend/bindings/` kapseln.

## Ordnerstruktur

```
frontend/
├── bindings/                         # Von Wails generierte TS-Bindings (in .gitignore, nie manuell ändern)
└── src/app/
    ├── app.ts / app.html / app.css   # Root-Komponente (<app-header /> + <router-outlet />)
    ├── app.config.ts                 # Router-Konfiguration (Hash-Routing, Input-Binding)
    ├── app.routes.ts                 # Lazy-geladene Seitenrouten
    ├── layout/
    │   └── header/                   # Fixierte Kopfleiste mit Hauptnavigation
    ├── entry/
    │   ├── entry.service.ts          # Angular-Service für Einträge
    │   ├── entry-list/               # Seite „Alle Einträge“ (Kartenraster, Suche, Filter)
    │   │   ├── entry-list-state.ts   # App-weiter Zustand von Suche und Filtern (bleibt beim Seitenwechsel)
    │   │   ├── entry-filter.ts       # Reine Filterfunktionen (Art → Eigenschaften, ODER/UND-Abgleich)
    │   │   ├── active-filter-chips/  # Komponente: aktive Filter als Chips, bei Überlauf schwebendes Fenster
    │   │   └── entry-filter-sidebar/ # Komponente: Filter-Seitenleiste mit beliebigen Abschnitten
    │   ├── entry-table/              # Seite „Tabelle“ (eine einklappbare Tabelle je Art)
    │   │   ├── entry-table-state.ts  # Angezeigte und eingeklappte Arten (bleibt bis zum Schließen der App)
    │   │   └── entry-table-edit/     # Seite „Tabelle bearbeiten“ (alle Einträge einer Art)
    │   │       ├── edit-row.ts       # Zustand einer Zeile: Eingaben, geändert, gültig
    │   │       └── edit-row-cells.ts # Komponente: Eingabefelder einer Zeile
    │   ├── entry-detail/             # Seite „Detailansicht“
    │   └── entry-form/               # Seite „Neuer Eintrag“ & „Eintrag bearbeiten“
    │       └── attribute-values.ts   # Umrechnung Formularfelder ↔ Attributwerte
    ├── schema/
    │   ├── schema.service.ts         # Angular-Service + geteilter Signal-State für Arten und Spalten
    │   ├── schema-messages.ts        # Texte für Löschdialoge und Ausfüll-Angaben
    │   ├── known-attributes.ts       # Reine Funktionen: Spalten und Auswahlwerte über alle Arten
    │   └── schema-page/              # Seite „Arten & Schema“ (Generator)
    ├── label/
    │   ├── label.service.ts          # Angular-Service + geteilter Signal-State für Vorlagen und Bogenformate
    │   ├── label-fields.ts           # Reine Funktionen: Feldauswahl, Spalten verknüpfen, Werte auflösen
    │   ├── label-layout.ts           # Reine Funktionen: Raster, Seitenaufteilung, Maße
    │   ├── number-field.ts           # Zahlen aus Eingabefeldern lesen und begrenzen
    │   ├── label-print-state.ts      # Druckauswahl (bleibt bis zum Schließen der App)
    │   ├── label-view/               # Komponente: ein Etikett in echter Größe
    │   ├── label-sheets/             # Komponente: A4-Bögen für Vorschau und Druck
    │   ├── template-list/            # Seite „Etiketten“
    │   ├── template-builder/         # Seite „Neue Vorlage“ & „Vorlage bearbeiten“
    │   ├── sheet-format-page/        # Seite „Bogenformate“
    │   └── label-print/              # Seite „Etiketten drucken“
    ├── import/
    │   ├── import.service.ts         # Angular-Service: Vorlage speichern, Datei wählen, importieren
    │   ├── import-mapping.ts         # Reine Funktionen: Bedeutung der Spalten ab der fünften
    │   └── import-page/              # Seite „Import“
    ├── update/
    │   └── update.service.ts         # Angular-Service: Update prüfen und installieren
    ├── image/
    │   ├── image.service.ts          # Angular-Service für Bildimport, Dateidialog & File-Drop-Event
    │   └── image-drop-zone/          # Komponente: Drag-and-Drop-Fläche + Dateiauswahl-Button
    └── shared/
        ├── availability-icon/        # Grüner Haken bzw. rotes Kreuz für „verfügbar“
        ├── combobox/                 # Wiederverwendbares Auswahlfeld mit Fuzzy-Suche & Neuanlage
        ├── confirm-dialog/           # Wiederverwendbarer Bestätigungsdialog (<dialog>)
        ├── context-menu.ts           # Rechtsklick-Regeln (nur in Eingabefeldern oder bei Textauswahl)
        ├── delayed-loading.ts        # Verzögerte Ladeanzeige (150 ms) gegen kurzes Aufblitzen
        ├── desktop-behavior.ts       # Globale WebView-Schutzregeln (Shortcuts, Drag, Wheel, Klicks)
        ├── drag-reorder.ts           # Pointer-basiertes Drag-and-Drop zum Sortieren von Listen
        ├── popup-menu/               # Wiederverwendbares Kontextmenü an der Cursor-Position
        ├── step-slider/              # Slider mit festen Stufen (runde Schiene, Punkte an den Stufen)
        ├── toast/                    # App-weite Speicher-/Änderungsmeldungen unten rechts
        ├── month-picker/             # Zwölf Kästchen zur Auswahl von Monaten
        ├── suggest-input/            # Freies Textfeld mit Vorschlägen (Fuzzy-Suche), auch als Tabellenzelle
        ├── focus.ts                  # Fokus behalten beim Sortieren und beim Speichern per Ctrl+S
        ├── fuzzy.ts / fuzzy.spec.ts  # Eigene Fuzzy-Suche
        ├── format.ts                 # Datums-, Zahlen- und Textformatierung
        └── errors.ts                 # Fehlertext-Extraktion aus Backend-Fehlern
```

## Routing (`app.config.ts` & `app.routes.ts`)

In `app.config.ts` ist der Angular-Router mit zwei Optionen konfiguriert:
- **`withHashLocation()`:** Alle Routen laufen über `#/...` (z. B. `#/eintraege/5`). Dadurch fordert die Webview beim eingebetteten Wails-Asset-Server immer `/` an und vermeidet 404-Fehler bei Unterpfaden.
- **`withComponentInputBinding()`:** Routenparameter wie `:id` werden automatisch an ein gleichnamiges `input()`-Signal der Zielkomponente übergeben (genutzt in `EntryDetail`, `EntryForm` und `TemplateBuilder`). Query-Parameter kommen auf demselben Weg an (`SchemaPage`, `LabelPrint`).

Alle Seitenkomponenten werden über `loadComponent` erst bei Bedarf (lazy) geladen:

| Route | Geladene Komponente | Seitentitel |
|---|---|---|
| `''` (Start) | Weiterleitung auf `eintraege` | – |
| `#/eintraege` | `EntryList` | Alle Einträge |
| `#/eintraege/neu` | `EntryForm` | Neuer Eintrag |
| `#/eintraege/:id` | `EntryDetail` | Eintrag |
| `#/eintraege/:id/bearbeiten` | `EntryForm` | Eintrag bearbeiten |
| `#/tabelle` | `EntryTable` | Tabelle |
| `#/tabelle/:id/bearbeiten` | `EntryTableEdit` (`:id` ist die Art) | Tabelle bearbeiten |
| `#/schema` | `SchemaPage` (optional `?art=<id>` öffnet eine bestimmte Art) | Arten & Schema |
| `#/import` | `ImportPage` | Import |
| `#/etiketten` | `TemplateList` | Etiketten |
| `#/etiketten/formate` | `SheetFormatPage` | Bogenformate |
| `#/etiketten/drucken` | `LabelPrint` (optional `?eintrag=<id>[,<id>…]&vorlage=<id>&anzahl=<n>&start=<n>`) | Etiketten drucken |
| `#/etiketten/neu` | `TemplateBuilder` | Neue Vorlage |
| `#/etiketten/:id` | `TemplateBuilder` | Vorlage bearbeiten |
| `#/verwalten` | Weiterleitung auf `schema` (frühere Seite „Einträge verwalten“) | – |
| `**` (Unbekannt) | Weiterleitung auf `eintraege` | – |

Wichtig: `eintraege/neu` steht vor `eintraege/:id`, damit `"neu"` nicht als Eintrags-ID interpretiert wird. Dasselbe gilt für die festen Pfade vor `etiketten/:id`. Das Eintragsformular (`eintraege/neu`, `eintraege/:id/bearbeiten`), `tabelle/:id/bearbeiten`, `etiketten/formate` und die beiden Builder-Routen haben einen `canDeactivate`-Guard, der bei ungespeicherten Änderungen nachfragt.

---

## Angular-Services und ihre Verbindung zum Backend

### 1. `EntryService` (`entry/entry.service.ts`)
Verbindet die UI mit `gemuese-db/internal/entry.Service`:
- `list()` → `EntryApi.List()`: Liefert `Summary[]` mit Art und ausgefüllten Attributwerten (wandelt `null` aus Go in `[]` um).
- `listByType(typeId)` → `EntryApi.ListByType(typeId)`: Liefert alle Einträge einer Art mit allen Feldern für die Tabelle.
- `updateRows(typeId, rows)` → `EntryApi.UpdateRows(typeId, rows)`: Speichert geänderte Tabellenzeilen gemeinsam, alle oder keine.
- `get(id)` → `EntryApi.Get(id)`: Liefert einen `Entry` mit allen Spalten der Art (normalisiert `attributes` und `images` auf `[]`).
- `create(input)` → `EntryApi.Create(input)`: Legt einen neuen Eintrag samt Attributwerten und Bildzuordnung an.
- `update(id, input)` → `EntryApi.Update(id, input)`: Aktualisiert Eintrag, Art, Attributwerte, Bildzuordnung und Cover.
- `delete(id)` → `EntryApi.Delete(id)`: Löscht Eintrag und zugehörige Bilder.

### 2. `SchemaService` (`schema/schema.service.ts`)
Verbindet die UI mit `gemuese-db/internal/schema.Service` und hält einen **zentralen reaktiven Zustand**:
- Besitzt ein privates `state`-Signal mit allen Arten (inkl. Spalten und Auswahlwerten) und gibt es schreibgeschützt als `types` frei.
- `load()` → `SchemaApi.ListTypes()`: Lädt alles und normalisiert leere Go-Slices auf `[]`.
- `createType` / `renameType` / `deleteType`, `createAttribute` / `renameAttribute` / `reorderAttributes` / `deleteAttribute` und `createOption` / `renameOption` / `deleteOption` rufen jeweils die gleichnamige Backend-Methode auf und danach automatisch `load()`.
- Exportiert `FieldType`, `FIELD_TYPE_LABELS` (deutsche Namen wie „Auswahl“) und `FIELD_TYPES` (Reihenfolge im Auswahlfeld).
- **Wirkung:** Generator-Seite, Formular und Startseite lesen dasselbe `types`-Signal. Eine im Formular neu angelegte Art oder ein neuer Auswahlwert ist dadurch sofort überall vorhanden.

### 3. `UpdateService` (`update/update.service.ts`)
Verbindet die UI mit `gemuese-db/internal/update.Service` (Aufbau und Regeln: [backend/fachpakete.md](../backend/fachpakete.md)):
- Signale: `info` (Ergebnis der Prüfung, anfangs `null`), `state` (`idle`, `installing`, `installed`, `error`) und `error` (deutsche Meldung).
- `check()` → `UpdateApi.Check()`: Läuft einmal beim Start aus dem `Header`. Ein Fehler (z. B. keine Verbindung) wird nur in die Konsole geschrieben und stört die App nicht.
- `install()` → `UpdateApi.Install()`: Setzt `state` auf `installing`, danach `installed` oder `error`. Ein zweiter Klick während des Downloads wird ignoriert.
- **Wirkung:** Die Kopfleiste zeigt den Button nur, wenn `info().available` wahr ist.

### 4. `ImageService` (`image/image.service.ts`)
Verbindet die UI mit `gemuese-db/internal/image.Service` sowie der `@wailsio/runtime`:
- `import(paths)` → `ImageApi.Import(paths)`: Kopiert die übergebenen Dateipfade in den App-Bilderordner und gibt `{ images, errors }` zurück.
- `discard(ids)` → `ImageApi.Discard(ids)`: Verwirft noch nicht gespeicherte Bilder (überspringt den Backend-Aufruf, wenn `ids` leer ist).
- `onFilesDropped(handler)` → `Events.On('files-dropped', ...)`: Lauscht auf Dateipfade, die `main.go` beim Drag-and-Drop ins Fenster emittiert, und gibt eine Unsubscribe-Funktion zurück.
- `pickFiles()` → `Dialogs.OpenFile(...)`: Öffnet den nativen Betriebssystem-Dateidialog mit Mehrfachauswahl und Bildfilter (`*.jpg;*.jpeg;*.png;*.webp;*.gif`).

### 5. `LabelService` (`label/label.service.ts`)
Verbindet die UI mit `gemuese-db/internal/label.Service` und hält Vorlagen und Bogenformate als Signale (`templates`, `formats`):
- `load()` → `LabelApi.ListTemplates()` und `ListSheetFormats()`: Lädt beides und normalisiert leere Go-Slices auf `[]`.
- `createTemplate` / `updateTemplate` / `duplicateTemplate` / `deleteTemplate`, `setDefaultTemplate` und `createFormat` / `updateFormat` / `deleteFormat` rufen die passende Backend-Methode auf und danach automatisch `load()`.

---

## Hilfsmodule in `shared/`

- **`fuzzy.ts`:** Eigene Fuzzy-Suche ohne externe Abhängigkeit. `normalize()` vereinheitlicht Kleinschreibung und löst Umlaute/Akzente auf; `fuzzyFilter()` bewertet exakte Teilstrings, Zeichen in Reihenfolge (Subsequence, z. B. `"tmt"` → `"Tomate"`) sowie kleine Tippfehler (Edit-Distanz) und sortiert die Ergebnisse nach Relevanz.
- **`format.ts`:**
  - `formatDate(iso)`: Formatiert ISO-8601-Zeitstempel auf Deutsch (z. B. `9. Dezember 2026`).
  - `formatNumber(n)`: Zahl mit deutschem Tausenderpunkt (z. B. `1.115`).
  - `formatAttributeValue(fieldType, value)`: Attributwert für die Anzeige. Datum deutsch, Monate als Zeiträume (`months.ts`), Ja/Nein, Zahlen mit Komma, leere Werte als `–`.
- **`errors.ts`:** `errorMessage(err)` liest aus Wails-/JavaScript-Fehlerobjekten zuverlässig den deutschen Fehlertext des Go-Backends aus.
