# Frontend: Seiten, Komponenten und Bedienung

Dieses Dokument beschreibt alle Seiten und wiederverwendbaren Komponenten der Oberfläche: wie sie bedient werden, was jeder Button und jedes Feld auslöst, welche Logik dahinterliegt und welche Services miteinander interagieren.

---

## 1. Rahmen & Navigation: `App` und `Header`

- **Dateien:** `app.ts` / `app.html` sowie `layout/header/header.ts` / `header.html`
- **Verbundene Services:** Angular `Router` (`RouterLink`, `RouterLinkActive`)

### Aufbau und Bedienelemente
Die Kopfleiste (`<app-header />`) ist per `sticky top-0` immer am oberen Fensterrand sichtbar; darunter rendert `<router-outlet />` die jeweils aktive Seite.

**Breite:** `<main>` ist nicht begrenzt (`w-full px-6 py-8`), weil die App meist maximiert genutzt wird. Jede Seite legt ihre Breite selbst fest: Die Kartenübersicht nutzt die volle Breite, die Verwaltungsseite höchstens `max-w-[1600px]`, die Detailansicht `max-w-6xl` und das Formular `max-w-3xl`, jeweils zentriert.

| Element in der Kopfleiste | Typ | Aktion & Logik |
|---|---|---|
| **Gemüse-DB** (links) | Link (`routerLink="/eintraege"`) | Springt jederzeit zurück zur Startseite mit allen Einträgen. |
| **Alle Einträge** | Nav-Link (`routerLink="/eintraege"`) | Öffnet die Kartenübersicht. Durch `[routerLinkActiveOptions]="{ exact: true }"` ist der Link nur auf `#/eintraege` grün hinterlegt, nicht auf Unterseiten wie `#/eintraege/neu`. |
| **Einträge verwalten** | Nav-Link (`routerLink="/verwalten"`) | Öffnet die Verwaltungsseite; aktiv grün hervorgehoben. |
| **Neuer Eintrag** | Primär-Button (`routerLink="/eintraege/neu"`) | Öffnet direkt das leere Eintragsformular. |

---

## 2. Seite „Alle Einträge“ (`EntryList`)

- **Route:** `#/eintraege`
- **Dateien:** `entry/entry-list/entry-list.ts`, `entry-list.html`, `entry-filter.ts`
- **Eingebundene Kind-Komponenten:** `EntryFilterSidebar` (`entry-list/entry-filter-sidebar/`)
- **Verbundene Services:** `EntryService` (`list()`), Hilfsfunktionen `fuzzyFilter`, `joinNames` und `formatNumber`

### Layout
- Oben über die volle Breite: Überschrift mit Trefferzahl, Suchfeld und (nur unterhalb `lg`) der Button „Filter“.
- Darunter ab `lg` zwei Spalten: links die Filter-Seitenleiste (`w-64`, `sticky top-20`, bei Bedarf eigener Scrollbereich), rechts Filter-Chips und Kartenraster.
- Das Kartenraster nutzt `grid-cols-[repeat(auto-fill,minmax(200px,1fr))]` und zeigt so viele Spalten, wie in die verfügbare Breite passen (im Vollbild 6 bis 10).

### Funktionsweise & interne Logik
- Beim Öffnen (`ngOnInit`) ruft die Komponente `EntryService.list()` → Go `entry.Service.List` auf und speichert das Ergebnis im Signal `all`. Währenddessen steht `loading` auf `true`.
- **Filter:** Das Signal `selection` enthält je Feld (`variety`, `genus`, `color`) ein `Set` der gewählten IDs. `options` leitet aus `all` alle tatsächlich verwendeten Werte samt Anzahl ab, alphabetisch sortiert (`filterOptions` in `entry-filter.ts`).
- **Verknüpfung:** Innerhalb eines Feldes gilt ODER (Rot oder Gelb), zwischen den Feldern UND (Tomate und Rot). Einträge ohne Wert fallen heraus, sobald das Feld gefiltert wird (`matchesSelection`).
- Das berechnete Signal `filtered` filtert zuerst nach `selection` und durchsucht das Ergebnis dann mit `fuzzyFilter` nach **Name, Sorte, Gattung und Farbe**. Alles läuft im Frontend, das Backend ist nicht beteiligt.
- Filter und Suche bleiben nur erhalten, solange die Seite geöffnet ist.

### Bedienelemente & Zustände
| Element / Zustand | Aktion & Verhalten |
|---|---|
| **Trefferzahl** neben der Überschrift | Zeigt die Gesamtzahl (`1.115`) bzw. bei aktiver Suche oder Filtern `42 von 1.115`. |
| **Suchfeld „Suchen“** | Erscheint oben rechts, sobald mindestens ein Eintrag existiert. Jede Eingabe aktualisiert `query` sofort ohne Speicher- oder Suchbutton. |
| **Button „Filter“** | Nur unterhalb `lg` sichtbar. Blendet die Seitenleiste ein oder aus und zeigt die Zahl aktiver Filter. |
| **Seitenleiste: Abschnitte „Sorte“, „Gattung“, „Farbe“** | Per Klick auf den Kopf ein-/ausklappbar; der Kopf zeigt die Zahl der gewählten Werte. Jede Liste hat höchstens `max-h-52` und scrollt darüber. Ab mehr als 10 Werten erscheint ein Feld „Filtern“, das die Liste per Fuzzy-Suche eingrenzt. |
| **Seitenleiste: Wert mit Checkbox** | Klick fügt den Wert hinzu (grün hinterlegt), erneuter Klick entfernt ihn. Rechts steht die Anzahl der Einträge mit diesem Wert. |
| **Filter-Chips** (z. B. „Farbe: Rot ×“) | Erscheinen über dem Raster, sobald ein Filter aktiv ist. Klick entfernt genau diesen Filter. |
| **Button „Filter zurücksetzen“** | Neben den Chips und im Leerzustand. Leert alle Filter, die Suche bleibt. |
| **Button „Ersten Eintrag anlegen“** | Erscheint nur im Leerzustand (wenn `all()` leer ist) und navigiert zu `#/eintraege/neu`. |
| **Eintragskarte** | Zeigt Cover-Bild (`e.coverUrl`, Lazy-Loading) bzw. den Platzhalter „Kein Bild“, darunter Name und `Sorte · Gattung · Farbe`. Ein Klick auf die Karte führt zu `#/eintraege/:id`. |
| **Hinweis „Keine Einträge für die gewählten Filter gefunden.“** | Erscheint, wenn Filter aktiv sind und nichts passt, mit Button „Filter zurücksetzen“. |
| **Hinweis „Keine Treffer für …“** | Erscheint, wenn ohne Filter nur die Suche keinen Treffer liefert. |

---

## 3. Seite „Neuer Eintrag“ & „Eintrag bearbeiten“ (`EntryForm`)

- **Routen:** `#/eintraege/neu` (Anlegen) und `#/eintraege/:id/bearbeiten` (Bearbeiten)
- **Dateien:** `entry/entry-form/entry-form.ts`, `entry-form.html`
- **Eingebundene Kind-Komponenten:** `Combobox` (3×), `ImageDropZone`
- **Verbundene Services:** `EntryService`, `CatalogService`, `ImageService`, Angular `Router`

### Funktionsweise & interne Logik
- **Modus-Erkennung:** Über das Routen-Input-Signal `id` erkennt `isEdit = computed(() => id() !== undefined)`, ob ein neuer Eintrag angelegt oder ein bestehender bearbeitet wird.
- **Initialisierung (`ngOnInit`):** Lädt zuerst über `CatalogService.load()` alle Sorten, Gattungen und Farben. Im Bearbeitungsmodus lädt sie zusätzlich über `EntryService.get(id)` den Eintrag, befüllt alle Feld-Signals und setzt `coverId` auf das Bild mit `isCover === true`.
- **Verwaltung ungespeicherter Bilder (`unsavedImageIds`):**
  - Jedes in diesem Formular frisch importierte Bild landet sofort als Kopie im Backend (`entry_id = NULL`), und seine ID wird im `Set` `unsavedImageIds` gemerkt.
  - Beim erfolgreichen **Speichern** wird `unsavedImageIds` geleert (die Bilder gehören jetzt zum Eintrag).
  - Verlässt der Nutzer die Seite ohne Speichern (z. B. über **Abbrechen** oder die Kopfleiste), feuert der `DestroyRef.onDestroy`-Hook und ruft `ImageService.discard([...unsavedImageIds])` auf — die ungenutzten Bildkopien werden im Backend sofort wieder gelöscht.

### Felder, Buttons und deren Aktionen
| Element | Was passiert bei Bedienung? |
|---|---|
| **Textfeld „Name“** | Pflichtfeld (max. 200 Zeichen). Verlässt man das Feld leer (`blur`), setzt `nameTouched` auf `true` und blendet unter dem Feld „Bitte einen Namen eingeben.“ ein. |
| **Comboboxen „Sorte“, „Gattung“, „Farbe“** | Durchsuchen jeweils `catalog().varieties`, `genera` bzw. `colors`. Wählt der Nutzer in der Combobox „… neu anlegen“, feuert das `(create)`-Event → `createCatalogItem(kind, name)` ruft `CatalogService.create(...)` im Backend auf und wählt den neuen Wert direkt im Feld aus. |
| **Textbereich „Beschreibung“** | Optionaler Freitext für Notizen zum Eintrag. |
| **Drop-Zone (`<app-image-drop-zone>`)** | Nimmt gedroppte oder per Dialog gewählte Dateipfade entgegen und übergibt sie an `importFiles(paths)` → `ImageService.import(paths)`. Ist noch kein Cover gesetzt, wird das erste Bild automatisch zum Cover (`coverId`). Fehlerhafte Dateien (z. B. falsches Format, > 25 MB) werden in einer roten Box aufgelistet, gültige Dateien trotzdem übernommen. |
| **Button „Als Cover“** (unter Vorschaubild) | Erscheint bei allen Bildern außer dem aktuellen Cover. Setzt `coverId` auf dieses Bild (das aktive Cover erhält einen grünen Rahmen und die Beschriftung **Cover**). |
| **Button „Entfernen“** (unter Vorschaubild) | Nimmt das Bild aus `imageList`. War es das Cover, rückt automatisch das erste verbleibende Bild als Cover nach. Stammt das Bild aus der aktuellen Sitzung (`unsavedImageIds`), wird es sofort per `ImageService.discard([img.id])` gelöscht; gehörte es bereits zu einem gespeicherten Eintrag, löscht das Backend es erst beim Klick auf **Speichern** (`EntryService.update`). |
| **Link „Abbrechen“** | Führt beim Neuanlegen zurück zu `#/eintraege`, beim Bearbeiten zurück zur Detailansicht `#/eintraege/:id` (über `cancelLink()`). Ungespeicherte neue Bilder werden dabei über `onDestroy` verworfen. |
| **Button „Speichern“** | Deaktiviert während laufendem Speichern oder Bildimport (`saving() \|\| importing()`). Prüft das Pflichtfeld Name, baut das `Input`-Objekt inkl. `imageIds` und `coverImageId`, ruft `EntryService.create(...)` bzw. `EntryService.update(...)` auf, leert `unsavedImageIds` und navigiert zur Detailansicht `#/eintraege/<id>`. |

---

## 4. Seite „Detailansicht“ (`EntryDetail`)

- **Route:** `#/eintraege/:id`
- **Dateien:** `entry/entry-detail/entry-detail.ts`, `entry-detail.html`
- **Eingebundene Kind-Komponenten:** `ConfirmDialog`
- **Verbundene Services:** `EntryService` (`get`, `delete`), Angular `Router`, `formatDate`

### Funktionsweise & interne Logik
- Lädt beim Start den Eintrag über `EntryService.get(Number(id()))`.
- **Bildauswahl (`selectedImage`):** Das Backend liefert das Cover-Foto an erster Position von `e.images`. Solange `selectedImageId` noch `null` ist, zeigt `selectedImage` automatisch `imgs[0]` (das Cover) groß an; klickt der Nutzer auf ein Thumbnail, wechselt `selectedImageId` auf dessen ID.

### Bedienelemente
| Element | Aktion & Verhalten |
|---|---|
| **Link „← Alle Einträge“** | Navigiert zurück zur Kartenübersicht `#/eintraege`. |
| **Button „Bearbeiten“** | Navigiert zu `#/eintraege/:id/bearbeiten`. |
| **Button „Löschen“** | Ruft `confirmDelete.show()` auf und öffnet den modalen `ConfirmDialog`. Erst wenn dort bestätigt wird (`(confirmed)="delete()"`), ruft die Komponente `EntryService.delete(id)` auf und navigiert nach `#/eintraege`. |
| **Thumbnail-Buttons** (unter dem Hauptbild) | Werden nur eingeblendet, wenn der Eintrag mehr als 1 Bild besitzt. Ein Klick setzt `selectedImageId` und hebt das aktive Vorschaubild mit grünem Rahmen hervor. |

---

## 5. Seite „Einträge verwalten“ (`ManagePage`)

- **Route:** `#/verwalten`
- **Datei:** `manage/manage-page.ts`
- **Aufbau:** Schlanke Container-Seite, die untereinander `<app-entry-table />` und `<app-catalog-manager />` einbindet.

### 5a. Komponente `EntryTable` (`entry/entry-table/`)
- **Verbundene Services:** `EntryService` (`list`, `delete`), `ConfirmDialog`, `fuzzyFilter`, `formatDate`, `joinNames`
- **Darstellung:** Tabelle aller Einträge mit den Spalten *Name*, *Sorte*, *Gattung*, *Farbe*, *Bilder* (Anzahl), *Geändert* und *Aktionen*.

| Element | Aktion & Logik |
|---|---|
| **Suchfeld „Suchen“** | Filtert die Tabellenzeilen live per `fuzzyFilter` über Name, Sorte, Gattung und Farbe. |
| **Eintragsname (Link)** | Öffnet die Detailansicht `#/eintraege/:id`. |
| **Link „Bearbeiten“** | Öffnet direkt `#/eintraege/:id/bearbeiten`. |
| **Button „Löschen“** | Merkt sich die Zeile im Signal `toDelete` und öffnet den gemeinsamen `ConfirmDialog`. Bei Bestätigung ruft `delete()` `EntryService.delete(entry.id)` auf und lädt die Tabelle über `reload()` neu. |

### 5b. Komponente `CatalogManager` (`catalog/catalog-manager/`)
- **Verbundene Services:** `CatalogService` (`catalog`-Signal, `load`, `create`, `rename`, `delete`)
- **Darstellung:** Drei gleich aufgebaute Spalten nebeneinander für **Sorten**, **Gattungen** und **Farben**, jeweils mit aktuellem Zähler im Spaltenkopf und eigener Fehleranzeige pro Spalte.

| Element | Aktion & Logik |
|---|---|
| **Formular unten („… hinzufügen“ + Button „Hinzufügen“)** | Liest den eingetippten Text der jeweiligen Spalte (`newNames()[kind]`), ruft `CatalogService.create(kind, name)` auf und leert bei Erfolg das Eingabefeld. Bei Dubletten zeigt die Spalte darunter die Fehlermeldung aus dem Backend an. |
| **Button „Umbenennen“** (erscheint bei Hover / Tastaturfokus) | Schaltet die Zeile über das Signal `editing` in ein Inline-Formular um. |
| **Inline-Formular: „Speichern“ / `Enter` & „Abbrechen“ / `Escape`** | **Speichern** ruft `CatalogService.rename(kind, id, name)` auf und beendet den Edit-Modus; **Abbrechen** oder die `Escape`-Taste verwirft die Änderung (`editing.set(null)`). |
| **Button „Löschen“** (erscheint bei Hover / Tastaturfokus) | Ruft `CatalogService.delete(kind, item.id)` auf. Wird der Wert noch von mindestens einem Eintrag genutzt, lehnt das Backend das Löschen ab und die Spalte zeigt z. B. an, dass der Wert noch verwendet wird. |

---

## 6. Gemeinsame UI-Komponenten

### `ImageDropZone` (`image/image-drop-zone/image-drop-zone.ts`)
- **Verbundene Services:** `ImageService` (`onFilesDropped`, `pickFiles`)
- **Inputs / Outputs:** `busy` (Boolean-Input), `files` (`string[]`-Output)
- **Funktionsweise:**
  - Das `<div>` trägt das Attribut `data-file-drop-target`. Zieht man Dateien darüber, fügt Wails automatisch die CSS-Klasse `file-drop-target-active` hinzu (grüner Rahmen und hellgrüner Hintergrund).
  - Im Konstruktor abonniert die Komponente `ImageService.onFilesDropped(...)` und meldet sich über `DestroyRef.onDestroy` automatisch wieder ab, sobald man das Formular verlässt.
  - **Button „Dateien auswählen“:** Ruft `ImageService.pickFiles()` (nativer Wails-Dateidialog) auf und gibt die gewählten Pfade ebenfalls über das Output-Event `(files)` an `EntryForm` weiter.
  - Solange `busy()` aktiv ist, blendet die Zone den Button aus und zeigt „Bilder werden importiert ...“.

### `Combobox` (`shared/combobox/combobox.ts` & `combobox.html`)
- **Verbundene Module:** `fuzzyFilter` und `normalize` aus `shared/fuzzy.ts`
- **Inputs / Model / Outputs:** `label`, `items`, `placeholder`, `[(value)]` (Two-Way-Model), `(create)` (Output für Neuanlage)
- **Elemente & Interaktionslogik:**
  - **Textfeld:** Öffnet bei Fokus oder Tipp-Eingabe die Vorschlagsliste (`open`) und zeigt maximal 8 Fuzzy-Treffer (`MAX_OPTIONS = 8`).
  - **Tastatursteuerung:** `ArrowDown` / `ArrowUp` bewegen die Markierung (`activeIndex`) zyklisch durch alle Treffer inkl. „neu anlegen“; `Enter` wählt den markierten Punkt (mit `preventDefault()`, damit nicht versehentlich das umgebende Eintragsformular abgeschickt wird); `Escape` schließt die Liste.
  - **Option „„…“ neu anlegen“:** Erscheint automatisch am Ende der Liste (`canCreate`), sobald Text eingegeben wurde und kein vorhandener Eintrag (unabhängig von Groß-/Kleinschreibung und Umlauten) exakt diesem Namen entspricht. Ein Klick oder `Enter` sendet den getrimmten Namen über `(create)` an das Elternformular.
  - **Button `×` („Auswahl entfernen“):** Erscheint rechts im Feld, sobald ein Wert ausgewählt ist. Nutzt `(mousedown)="$event.preventDefault(); clear()"`, damit das Feld den Fokus behält und die Auswahl sofort auf `null` zurückgesetzt wird.
  - **Verhalten beim Verlassen (`onBlur`):** Ist das Feld leer, wird die Auswahl gelöscht; stimmt der getippte Text exakt mit einem vorhandenen Eintrag überein, wird dieser übernommen; andernfalls springt der Feldtext auf den zuvor gewählten Wert zurück, damit kein halb getippter, ungültiger Text stehen bleibt.

### `ConfirmDialog` (`shared/confirm-dialog/confirm-dialog.ts`)
- **Verwendet in:** `EntryDetail` und `EntryTable`
- **Inputs / Outputs:** `title`, `message`, `confirmLabel` (Standard: `'Löschen'`), `(confirmed)`
- **Funktionsweise:** Kapselt ein natives HTML-`<dialog>`-Element (`showModal()`).
  - **Button „Abbrechen“** (oder `Escape`-Taste): Schließt den Dialog ohne Aktion.
  - **Roter Bestätigungs-Button (`confirmLabel`):** Schließt den Dialog und löst `(confirmed)` aus, woraufhin die Elternkomponente das eigentliche Löschen im `EntryService` anstößt.
