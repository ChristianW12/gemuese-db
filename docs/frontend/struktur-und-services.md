# Frontend: Struktur, Routing und Services

Dieses Dokument beschreibt den technischen Aufbau des Angular-Frontends, das Routing sowie die Services und Hilfsmodule. Alle Seiten, Komponenten und Bedienelemente im Detail findest du in [seiten-und-komponenten.md](seiten-und-komponenten.md).

## Tech-Stack & Konventionen im Frontend

- **Framework:** Angular 22 mit Standalone Components (`@Component` ohne `NgModule`) und reaktiven **Signals** (`signal`, `computed`, `effect`, `input`, `output`, `model`).
- **Styling:** Tailwind CSS 4. Ruhige `stone`-Grautöne für Flächen, Rahmen und Text; `green-700` ausschließlich für Primäraktionen und aktive Zustände; `red-700` für destruktive Bestätigungen und Fehlermeldungen.
- **Backend-Zugriff:** Ausschließlich über drei Angular-Services (`EntryService`, `CatalogService`, `ImageService`), die die von Wails generierten Bindings unter `frontend/bindings/` kapseln.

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
    │   │   ├── entry-filter.ts       # Reine Filterfunktionen (Optionen, ODER/UND-Abgleich)
    │   │   └── entry-filter-sidebar/ # Komponente: Filter-Seitenleiste für Sorte, Gattung, Farbe
    │   ├── entry-detail/             # Seite „Detailansicht“
    │   ├── entry-form/               # Seite „Neuer Eintrag“ & „Eintrag bearbeiten“
    │   └── entry-table/              # Komponente: Eintrags-Tabelle auf der Verwaltungsseite
    ├── catalog/
    │   ├── catalog.service.ts        # Angular-Service + geteilter Signal-State für Katalogwerte
    │   └── catalog-manager/          # Komponente: 3-Spalten-Pflege für Sorten, Gattungen, Farben
    ├── image/
    │   ├── image.service.ts          # Angular-Service für Bildimport, Dateidialog & File-Drop-Event
    │   └── image-drop-zone/          # Komponente: Drag-and-Drop-Fläche + Dateiauswahl-Button
    ├── manage/
    │   └── manage-page.ts            # Seite „Einträge verwalten“ (Container für Tabelle + Katalogpflege)
    └── shared/
        ├── combobox/                 # Wiederverwendbares Auswahlfeld mit Fuzzy-Suche & Neuanlage
        ├── confirm-dialog/           # Wiederverwendbarer Bestätigungsdialog (<dialog>)
        ├── fuzzy.ts / fuzzy.spec.ts  # Eigene Fuzzy-Suche
        ├── format.ts                 # Datums-, Zahlen- und Textformatierung
        └── errors.ts                 # Fehlertext-Extraktion aus Backend-Fehlern
```

## Routing (`app.config.ts` & `app.routes.ts`)

In `app.config.ts` ist der Angular-Router mit zwei Optionen konfiguriert:
- **`withHashLocation()`:** Alle Routen laufen über `#/...` (z. B. `#/eintraege/5`). Dadurch fordert die Webview beim eingebetteten Wails-Asset-Server immer `/` an und vermeidet 404-Fehler bei Unterpfaden.
- **`withComponentInputBinding()`:** Routenparameter wie `:id` werden automatisch an ein gleichnamiges `input()`-Signal der Zielkomponente übergeben (genutzt in `EntryDetail` und `EntryForm`).

Alle Seitenkomponenten werden über `loadComponent` erst bei Bedarf (lazy) geladen:

| Route | Geladene Komponente | Seitentitel |
|---|---|---|
| `''` (Start) | Weiterleitung auf `eintraege` | – |
| `#/eintraege` | `EntryList` | Alle Einträge |
| `#/eintraege/neu` | `EntryForm` | Neuer Eintrag |
| `#/eintraege/:id` | `EntryDetail` | Eintrag |
| `#/eintraege/:id/bearbeiten` | `EntryForm` | Eintrag bearbeiten |
| `#/verwalten` | `ManagePage` | Einträge verwalten |
| `**` (Unbekannt) | Weiterleitung auf `eintraege` | – |

Wichtig: `eintraege/neu` steht vor `eintraege/:id`, damit `"neu"` nicht als Eintrags-ID interpretiert wird.

---

## Angular-Services und ihre Verbindung zum Backend

### 1. `EntryService` (`entry/entry.service.ts`)
Verbindet die UI mit `gemuese-db/internal/entry.Service`:
- `list()` → `EntryApi.List()`: Liefert `Summary[]` (wandelt `null` aus Go in `[]` um).
- `get(id)` → `EntryApi.Get(id)`: Liefert einen `Entry` (normalisiert `images` auf `[]`).
- `create(input)` → `EntryApi.Create(input)`: Legt einen neuen Eintrag samt Bildzuordnung an.
- `update(id, input)` → `EntryApi.Update(id, input)`: Aktualisiert Eintrag, Bildzuordnung und Cover.
- `delete(id)` → `EntryApi.Delete(id)`: Löscht Eintrag und zugehörige Bilder.

### 2. `CatalogService` (`catalog/catalog.service.ts`)
Verbindet die UI mit `gemuese-db/internal/catalog.Service` und hält einen **zentralen reaktiven Zustand**:
- Besitzt ein privates `state`-Signal (`{ varieties, genera, colors }`) und gibt es schreibgeschützt als `catalog` frei.
- `load()` → `CatalogApi.All()`: Lädt alle drei Listen und normalisiert leere Go-Slices auf `[]`.
- `create(kind, name)` → `CatalogApi.Create(...)`, danach automatisches `load()`.
- `rename(kind, id, name)` → `CatalogApi.Rename(...)`, danach automatisches `load()`.
- `delete(kind, id)` → `CatalogApi.Delete(...)`, danach automatisches `load()`.
- **Wirkung:** Weil alle Komponenten dasselbe `catalog`-Signal lesen, erscheinen neu angelegte, umbenannte oder gelöschte Werte sofort ohne manuellen Reload.

### 3. `ImageService` (`image/image.service.ts`)
Verbindet die UI mit `gemuese-db/internal/image.Service` sowie der `@wailsio/runtime`:
- `import(paths)` → `ImageApi.Import(paths)`: Kopiert die übergebenen Dateipfade in den App-Bilderordner und gibt `{ images, errors }` zurück.
- `discard(ids)` → `ImageApi.Discard(ids)`: Verwirft noch nicht gespeicherte Bilder (überspringt den Backend-Aufruf, wenn `ids` leer ist).
- `onFilesDropped(handler)` → `Events.On('files-dropped', ...)`: Lauscht auf Dateipfade, die `main.go` beim Drag-and-Drop ins Fenster emittiert, und gibt eine Unsubscribe-Funktion zurück.
- `pickFiles()` → `Dialogs.OpenFile(...)`: Öffnet den nativen Betriebssystem-Dateidialog mit Mehrfachauswahl und Bildfilter (`*.jpg;*.jpeg;*.png;*.webp;*.gif`).

---

## Hilfsmodule in `shared/`

- **`fuzzy.ts`:** Eigene Fuzzy-Suche ohne externe Abhängigkeit. `normalize()` vereinheitlicht Kleinschreibung und löst Umlaute/Akzente auf; `fuzzyFilter()` bewertet exakte Teilstrings, Zeichen in Reihenfolge (Subsequence, z. B. `"tmt"` → `"Tomate"`) sowie kleine Tippfehler (Edit-Distanz) und sortiert die Ergebnisse nach Relevanz.
- **`format.ts`:**
  - `formatDate(iso)`: Formatiert ISO-8601-Zeitstempel auf Deutsch (z. B. `9. Dezember 2026`).
  - `joinNames(...)`: Verbindet gesetzte Katalogwerte mit ` · ` (z. B. `San Marzano · Tomate · Rot`) und überspringt leere Felder.
- **`errors.ts`:** `errorMessage(err)` liest aus Wails-/JavaScript-Fehlerobjekten zuverlässig den deutschen Fehlertext des Go-Backends aus.
