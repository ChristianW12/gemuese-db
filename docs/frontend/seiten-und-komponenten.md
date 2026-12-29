# Frontend: Seiten, Komponenten und Bedienung

Dieses Dokument beschreibt alle Seiten und wiederverwendbaren Komponenten der Oberfläche: wie sie bedient werden, was jeder Button und jedes Feld auslöst, welche Logik dahinterliegt und welche Services miteinander interagieren.

---

## 1. Rahmen & Navigation: `App` und `Header`

- **Dateien:** `app.ts` / `app.html` sowie `layout/header/header.ts` / `header.html`
- **Verbundene Services:** Angular `Router` (`RouterLink`, `RouterLinkActive`), `UpdateService`

### Aufbau und Bedienelemente
Die Anwendung nutzt eine feste Fenster-Shell (`h-screen overflow-hidden flex flex-col`; im A4-Druck zurückgesetzt auf `block`/`auto`/`visible`). Die Kopfleiste (`<app-header />`) bleibt strukturell oben stehen, darunter füllt `<main>` den restlichen Bereich und jede Seite verwaltet ihre eigenen Scroll-Panes mit `overscroll-behavior: contain` und fixierten Toolbars.

Im Dokument selbst ist kein Scrollen aktiv (`html, body { overflow: hidden; overscroll-behavior: none }`). Textmarkierung ist auf UI-Chrom deaktiviert (`select-none`) und in Eingabefeldern sowie Inhaltsbereichen der Detailansicht/Fehlermeldungen aktiviert. `desktop-behavior.ts` unterdrückt typische Browser-Aktionen (`F5`, `Ctrl+R`, `Ctrl+F`, `Ctrl+P`, `Ctrl+S`, Zoom, `Ctrl+Mausrad`, Mittelklick-Autoscroll, `Ctrl/Shift+Klick` auf Links, Drag-Ghost auf `<a>`/`<img>` und Mausrad-Änderungen bei fokussierten `type="number"`-Feldern).

Tastaturkürzel: `Ctrl+N` öffnet „Neuer Eintrag“, `Ctrl+F`/`Ctrl+K` fokussiert die Suche auf „Alle Einträge“ und „Etiketten drucken“, `Escape` leert/verlässt die Suche, `Ctrl+S` speichert in Formularen (Eintrag, Tabelle, Bogenformat, Vorlage) samt der gerade getippten Eingabe (`leaveField`), `Ctrl+P` druckt auf der Druckseite, ebenfalls samt der gerade getippten Eingabe, und `←`/`→` blättert Bilder in der Detailansicht.

In der Kopfleiste stehen links **Gemüse-DB** und die Hauptnavigation, rechts der optionale Update-Bereich sowie **Neuer Eintrag**. Unten rechts blendet `<app-toast-container />` (über `ToastService`) nach dem Speichern, Anlegen, Umbenennen oder Löschen kurze Rückmeldungen ein, die auch einen Seitenwechsel überleben. „Speichern“-Buttons in Formularen bleiben ausgegraut, bis tatsächlich Änderungen vorliegen.

| Element in der Kopfleiste | Typ | Aktion & Logik |
|---|---|---|
| **Gemüse-DB** (links) | Link (`routerLink="/eintraege"`) | Springt jederzeit zurück zur Startseite mit allen Einträgen. |
| **Update herunterladen** | Button (links vor den Nav-Links) | Erscheint nur, wenn beim Start ein neueres Release gefunden wurde (`UpdateService.info().available`). Der Tooltip nennt die neue und die aktuelle Version. Ein Klick ruft `UpdateService.install()` auf: Der Button zeigt „Wird heruntergeladen ...“, danach „Update installiert. Es ist beim nächsten Start der App aktiv.“ Die laufende App wird nicht neu gestartet. Bei einem Fehler steht die Meldung (z. B. falsche Prüfsumme) rot daneben und der Button bleibt für einen neuen Versuch. Ohne Internet oder bei lokalen `dev`-Builds erscheint nichts. |
| **Alle Einträge** | Nav-Link (`routerLink="/eintraege"`) | Öffnet die Kartenübersicht. Durch `[routerLinkActiveOptions]="{ exact: true }"` ist der Link nur auf `#/eintraege` grün hinterlegt, nicht auf Unterseiten wie `#/eintraege/neu`. |
| **Tabelle** | Nav-Link (`routerLink="/tabelle"`) | Öffnet die Tabellenansicht; auch beim Bearbeiten grün hervorgehoben. |
| **Arten & Schema** | Nav-Link (`routerLink="/schema"`) | Öffnet den Generator für Arten und Spalten; aktiv grün hervorgehoben. Alte Links auf `#/verwalten` leiten hierher weiter. |
| **Import** | Nav-Link (`routerLink="/import"`) | Öffnet den Import: Vorlage speichern (auf Wunsch mit den Eigenschaften einer vorhandenen Art), Datei wählen, Spalten prüfen, Vorschau, importieren. Dateiaufbau und Regeln: [backend/fachpakete.md](../backend/fachpakete.md). |
| **Etiketten** | Nav-Link (`routerLink="/etiketten"`) | Öffnet die Etikettenvorlagen; auch auf den Unterseiten grün hervorgehoben. |
| **Neuer Eintrag** | Primär-Button (`routerLink="/eintraege/neu"`) | Öffnet direkt das leere Eintragsformular. |

---

## 2. Seite „Alle Einträge“ (`EntryList`)

- **Route:** `#/eintraege`
- **Dateien:** `entry/entry-list/entry-list.ts`, `entry-list.html`, `entry-filter.ts`
- **Eingebundene Kind-Komponenten:** `EntryFilterSidebar` (`entry-list/entry-filter-sidebar/`)
- **Verbundene Services:** `EntryService` (`list()`), `SchemaService` (`types`, `load()`), Hilfsfunktionen `fuzzyFilter` und `formatNumber`

### Layout
- Oben über die volle Breite eine fixierte Toolbar mit Überschrift/Trefferzahl („Alle Einträge 1.116“), Filter-Chips, Verfügbarkeits-Slider, Suchfeld (mit eigenem `×`-Button) und (nur unterhalb `lg`) dem Button „Filter“. Sie scrollt nicht mit.
- Darunter ab `lg` zwei unabhängig scrollende Panes: links die angedockte Filter-Seitenleiste (`w-64`, `overscroll-contain`), rechts das Kartenraster (`scrollbar-gutter: stable`). Die Scrollposition bleibt in `EntryListState` erhalten und wird bei Such-/Filteränderungen auf 0 gesetzt.
- Unterhalb `lg` öffnet der Button „Filter“ die Seitenleiste als Overlay über dem Raster.
- Ein Rechtsklick auf eine Eintragskarte öffnet das Kontextmenü (`PopupMenu`) mit „Öffnen“, „Bearbeiten“ und „Etikett drucken“. Es liegt immer vollständig im Fenster und schließt per `Escape`, beim Scrollen sowie bei Klick oder Rechtsklick daneben.
- Das Kartenraster nutzt `grid-cols-[repeat(auto-fill,minmax(200px,1fr))]` und zeigt so viele Spalten, wie in die verfügbare Breite passen (im Vollbild 6 bis 10).

### Funktionsweise & interne Logik
- Beim Öffnen (`ngOnInit`) lädt die Komponente parallel `EntryService.list()` (→ Go `entry.Service.List`) und `SchemaService.load()`. Die Einträge landen im Signal `all`, das Schema liefert Reihenfolge und Namen der Spalten für die Filterabschnitte. Währenddessen steht `loading` auf `true`.
- **Zweistufiger Filter:** Die Seitenleiste zeigt zuerst nur den Abschnitt **„Art“** mit allen verwendeten Arten (`typeSection`). Darunter steht der Hinweis „Art wählen, um nach deren Eigenschaften zu filtern“. Sobald Arten gewählt sind, erscheinen darunter deren Spalten aller Feldtypen (`attributeSections`), in der Spaltenreihenfolge der Art und nur mit tatsächlich vergebenen Werten. Eine Spalte ohne Werte erscheint nicht. Zahlen sind nach Größe, Datumsangaben zeitlich und Texte alphabetisch sortiert; Texte, die sich nur in Groß-/Kleinschreibung unterscheiden, zählen als ein Wert. Bei Monate-Spalten ist jeder Monat ein eigener Wert: „März“ findet auch Einträge mit `Februar–April`. Sind mehrere Arten gewählt, trägt der Titel die Art in Klammern, z. B. „Farbe (Tomate)“.
- **Zustand:** Das Signal `selection` enthält die gewählten Art-IDs und je Spalte die gewählten Werte (Auswahl-ID, sonst der gespeicherte Wert, Text in Kleinschreibung, siehe `filterValues`; bei Monaten die Monatszahl) samt der Art, zu der die Spalte gehört.
- **Verknüpfung:** Arten untereinander ODER. Ein Spaltenfilter gilt nur für Einträge seiner eigenen Art. Werte derselben Spalte sind ODER-verknüpft, verschiedene Spalten UND. Beispiel: Tomate und Paprika gewählt, „Farbe (Tomate): Rot“ zeigt alle roten Tomaten und alle Paprika (`matchesSelection`).
- Wird eine Art abgewählt, entfallen auch ihre Spaltenfilter (`toggleType`), damit kein unsichtbarer Filter aktiv bleibt.
- Das berechnete Signal `filtered` filtert zuerst nach `selection` und durchsucht das Ergebnis dann mit `fuzzyFilter` nach **Name, Nummer, Art und allen Attributwerten außer Ja/Nein** (`searchText`). Alles läuft im Frontend, das Backend ist nicht beteiligt.
- **Suche und Filter bleiben erhalten:** Suchbegriff, Seitenleisten-Auswahl und Slider-Stellung liegen im app-weiten Service `EntryListState`, nicht in der Seite. Öffnet man einen Eintrag und kehrt zurück, ist alles wieder angewendet. Gespeichert wird nichts: Beim Schließen der App ist alles zurückgesetzt. Nach dem Laden entfernt `pruneSelection` gemerkte Filter, deren Art oder Wert kein Eintrag mehr nutzt, damit kein unsichtbarer Filter Einträge versteckt.

### Bedienelemente & Zustände
| Element / Zustand | Aktion & Verhalten |
|---|---|
| **Trefferzahl** neben der Überschrift | Zeigt die Gesamtzahl (`1.115`) bzw. bei aktiver Suche oder Filtern `42 von 1.115`. |
| **Slider „Verfügbarkeit“** | Links neben der Suche: ein Feld mit der aktuellen Stufe und daneben der Slider (`StepSlider`). Er hat eine runde Schiene, die bis zum weißen Daumen grün gefüllt ist, und Punkte an den drei Stufen. Von links nach rechts: „Nicht verfügbar“ (nur nicht verfügbare Einträge), „Verfügbar“ (nur verfügbare) und „Alle“ (Standard). Der Daumen lässt sich ziehen, ein Klick auf die Schiene springt zur Stufe, und die Pfeiltasten wechseln sie. Der Slider wirkt zusätzlich zu Seitenleiste und Suche (UND) und wird von „Filter zurücksetzen“ auf „Alle“ gestellt (`matchesAvailability`). |
| **Suchfeld „Suchen“** | Erscheint oben rechts, sobald mindestens ein Eintrag existiert. Jede Eingabe aktualisiert `query` sofort ohne Speicher- oder Suchbutton. |
| **Button „Filter“** | Nur unterhalb `lg` sichtbar. Blendet die Seitenleiste ein oder aus und zeigt die Zahl aktiver Filter. |
| **Seitenleiste: Abschnitte („Art“, danach die Spalten der gewählten Arten)** | Per Klick auf den Kopf ein-/ausklappbar; der Kopf zeigt die Zahl der gewählten Werte. Jede Liste hat höchstens `max-h-52` und scrollt darüber. Ab mehr als 10 Werten erscheint ein Feld „Filtern“, das die Liste per Fuzzy-Suche eingrenzt. |
| **Seitenleiste: Wert mit Checkbox** | Klick fügt den Wert hinzu (grün hinterlegt), erneuter Klick entfernt ihn. Rechts steht die Anzahl der Einträge mit diesem Wert. |
| **Filter-Chips** (z. B. „Art: Tomate ×“, „Farbe: Rot ×“) | Erscheinen in der Kopfzeile zwischen Überschrift und Slider, sobald ein Filter aktiv ist (`ActiveFilterChips`). Klick entfernt genau diesen Filter; ein Art-Chip entfernt auch die Spaltenfilter dieser Art. Die Chips bleiben auf einer Zeile, damit das Raster beim Filtern nicht verrutscht. |
| **Button „Alle Filter (N)“** | Erscheint am Ende der Chips, sobald nicht mehr alle in die Zeile passen (gemessen nach jeder Änderung und bei jeder Größenänderung des Fensters). Öffnet ein schwebendes Fenster „Angewendete Filter“ mit allen Filtern, jeder mit eigenem ×. Schließt per Klick daneben, mit `Escape` oder sobald wieder alle Chips passen. |
| **Button „Filter zurücksetzen“** | Links vom Verfügbarkeits-Feld (vor Feld und Slider), nur sichtbar, solange ein Filter aktiv ist (Seitenleiste oder Slider). Leert alle Filter und stellt den Slider auf „Alle“, die Suche bleibt. Zusätzlich im Leerzustand. |
| **Button „Ersten Eintrag anlegen“** | Erscheint nur im Leerzustand (wenn `all()` leer ist) und navigiert zu `#/eintraege/neu`. |
| **Eintragskarte** | Zeigt Cover-Bild (`e.coverUrl`, Lazy-Loading) bzw. den Platzhalter „Kein Bild“, darunter Name (bei gesetzter Nummer als `Name \| Nummer`) sowie Art und die Werte der Auswahl-Spalten, z. B. `Tomate · Rot · Solanum` (`cardText`). Rechts neben dem Text steht ein grüner Haken (verfügbar) oder ein rotes Kreuz (nicht verfügbar), die Komponente `AvailabilityIcon`. Ein Klick auf die Karte führt zu `#/eintraege/:id`. |
| **Hinweis „Keine Einträge für die gewählten Filter gefunden.“** | Erscheint, wenn Filter aktiv sind und nichts passt, mit Button „Filter zurücksetzen“. |
| **Hinweis „Keine Treffer für …“** | Erscheint, wenn ohne Filter nur die Suche keinen Treffer liefert. |

---

## 3. Seite „Neuer Eintrag“ & „Eintrag bearbeiten“ (`EntryForm`)

- **Routen:** `#/eintraege/neu` (Anlegen) und `#/eintraege/:id/bearbeiten` (Bearbeiten)
- **Dateien:** `entry/entry-form/entry-form.ts`, `entry-form.html`, `attribute-values.ts`
- **Eingebundene Kind-Komponenten:** `Combobox` (Art und je Auswahl-Spalte eine), `SuggestInput` (je Text- und Zahl-Spalte), `ImageDropZone`
- **Verbundene Services:** `EntryService`, `SchemaService`, `ImageService`, Angular `Router`

### Funktionsweise & interne Logik
- **Modus-Erkennung:** Über das Routen-Input-Signal `id` erkennt `isEdit = computed(() => id() !== undefined)`, ob ein neuer Eintrag angelegt oder ein bestehender bearbeitet wird.
- **Initialisierung (`ngOnInit`):** Lädt zuerst über `SchemaService.load()` alle Arten mit ihren Spalten und über `EntryService.list()` die bereits gespeicherten Werte für die Vorschläge (`valueSuggestions`). Im Bearbeitungsmodus lädt sie zusätzlich über `EntryService.get(id)` den Eintrag, befüllt Name, Nummer, Beschreibung, Art, Verfügbarkeit und Attributwerte (`valuesFromEntry`) und setzt `coverId` auf das Bild mit `isCover === true`.
- **Dynamische Felder:** Das berechnete Signal `attributes` liefert die Spalten der gewählten Art in ihrer Reihenfolge. Die Werte stehen im Signal `values`: Auswahl-Spalten als gewählter Wert, alle anderen als Text. Beim Speichern macht `toValueInputs` daraus die `ValueInput`-Liste fürs Backend. Leere Felder werden weggelassen, Zahlen und Datumsangaben prüft und normalisiert das Backend.
- **Art-Wechsel:** Hatte der gespeicherte Eintrag schon Attributwerte und wählt der Nutzer eine andere Art, erscheint der Hinweis „Beim Wechsel der Art werden die bisherigen Attributwerte von „…“ beim Speichern entfernt.“ (`typeChangeWarning`). Zurück zur ursprünglichen Art blendet den Hinweis wieder aus.
- **Verwaltung ungespeicherter Bilder (`unsavedImageIds`):**
  - Jedes in diesem Formular frisch importierte Bild landet sofort als Kopie im Backend (`entry_id = NULL`), und seine ID wird im `Set` `unsavedImageIds` gemerkt.
  - Beim erfolgreichen **Speichern** wird `unsavedImageIds` geleert (die Bilder gehören jetzt zum Eintrag).
  - Verlässt der Nutzer die Seite ohne Speichern (z. B. über **Abbrechen** oder die Kopfleiste), feuert der `DestroyRef.onDestroy`-Hook und ruft `ImageService.discard([...unsavedImageIds])` auf — die ungenutzten Bildkopien werden im Backend sofort wieder gelöscht.

- **Verlassen mit Änderungen:** `canLeave()` prüft Änderungen gegen den Lade-/Speicherstand und öffnet ggf. den Bestätigungsdialog „Änderungen verwerfen?“.
- **Layout:** Fixierte Toolbar oben, scrollbarer Mittelbereich, fixierte Aktionsleiste („Abbrechen“ / „Speichern“) unten.

### Felder, Buttons und deren Aktionen
| Element | Was passiert bei Bedienung? |
|---|---|
| **Textfeld „Name“** | Pflichtfeld (max. 200 Zeichen). Verlässt man das Feld leer (`blur`), setzt `nameTouched` auf `true` und blendet unter dem Feld „Bitte einen Namen eingeben.“ ein. |
| **Textfeld „Nummer“** | Optionales festes Freitextfeld (max. 100 Zeichen, z. B. `T-01`) zur einfacheren Verwaltung im Alltag. Duplikate sind erlaubt. |
| **Combobox „Obst-/Gemüse-Art“** | Pflichtfeld. Durchsucht alle Arten. „… neu anlegen“ ruft `createType(name)` → `SchemaService.createType(...)` auf und wählt die neue Art direkt aus. Wird ohne Art gespeichert, erscheint „Bitte eine Art wählen.“ |
| **Checkbox „Verfügbar“** | Unter der Art. Neue Einträge starten als verfügbar. Der Wert gehört zum `Input` (`available`). |
| **Abschnitt „Eigenschaften (‹Art›)“** | Erscheint, sobald eine Art gewählt ist, mit einem Feld je Spalte. Hat die Art noch keine Spalten, steht dort ein Link auf „Arten & Schema“, der direkt diese Art öffnet (`#/schema?art=<id>`), mit dem Hinweis, dass ungespeicherte Eingaben dabei verloren gehen. |
| ↳ **Auswahl-Spalte** | Combobox über die Auswahlwerte der Spalte. „… neu anlegen“ ruft `createOption(attributeId, name)` → `SchemaService.createOption(...)` auf und wählt den neuen Wert aus. Zusätzlich erscheinen die Werte gleichnamiger Auswahl-Spalten anderer Arten (`selectItems`). Wird so ein Wert gewählt, legt `chooseOption` ihn in dieser Spalte an. **Speichern** wartet, bis neue Werte angelegt sind, und bricht ab, wenn das scheitert. |
| ↳ **Ja/Nein-Spalte** | Auswahlfeld mit drei Zuständen „–“, „Ja“, „Nein“, damit „Nein“ von „nicht ausgefüllt“ unterscheidbar bleibt. |
| ↳ **Monate-Spalte** | Zwölf Kästchen von Jan bis Dez (`MonthPicker`), beliebig viele wählbar. Darunter steht die Auswahl als Text, z. B. `Februar–April`, `November–Januar` oder `März–April, September`. |
| ↳ **Text-, Zahl-, Datum-Spalte** | Text: Eingabefeld (max. 1000 Zeichen). Datum: `type="date"`. Zahl: bewusst ein Textfeld mit `inputmode="decimal"` statt `type="number"`, weil der Browser ungültige Eingaben bei `type="number"` als leer meldet und sie dann still verloren gingen. So erreicht jede Eingabe das Backend, das `12,5` und `12.5` annimmt und Ungültiges mit „„…“ muss eine Zahl sein“ ablehnt. Gespeicherte Zahlen zeigt das Formular mit Komma an. Text- und Zahl-Felder schlagen beim Tippen Werte vor, die in gleichnamigen Spalten desselben Feldtyps schon gespeichert sind (alle Arten). Freie Eingaben bleiben möglich. |
| **Textbereich „Beschreibung“** | Optionaler Freitext für Notizen zum Eintrag, in einem eigenen Abschnitt. |
| **Drop-Zone (`<app-image-drop-zone>`)** | Nimmt gedroppte oder per Dialog gewählte Dateipfade entgegen und übergibt sie an `importFiles(paths)` → `ImageService.import(paths)`. Ist noch kein Cover gesetzt, wird das erste Bild automatisch zum Cover (`coverId`). Fehlerhafte Dateien (z. B. falsches Format, > 25 MB) werden in einer roten Box aufgelistet, gültige Dateien trotzdem übernommen. |
| **Button „Als Cover“** (unter Vorschaubild) | Erscheint bei allen Bildern außer dem aktuellen Cover. Setzt `coverId` auf dieses Bild (das aktive Cover erhält einen grünen Rahmen und die Beschriftung **Cover**). |
| **Button „Entfernen“** (unter Vorschaubild) | Nimmt das Bild aus `imageList`. War es das Cover, rückt automatisch das erste verbleibende Bild als Cover nach. Stammt das Bild aus der aktuellen Sitzung (`unsavedImageIds`), wird es sofort per `ImageService.discard([img.id])` gelöscht; gehörte es bereits zu einem gespeicherten Eintrag, löscht das Backend es erst beim Klick auf **Speichern** (`EntryService.update`). |
| **Link „Abbrechen“** | Führt beim Neuanlegen zurück zu `#/eintraege`, beim Bearbeiten zurück zur Detailansicht `#/eintraege/:id` (über `cancelLink()`). Ungespeicherte neue Bilder werden dabei über `onDestroy` verworfen. |
| **Button „Speichern“** | Deaktiviert während laufendem Speichern oder Bildimport (`saving() \|\| importing()`). Prüft die Pflichtfelder Name und Art, baut das `Input`-Objekt inkl. `plantTypeId`, `values`, `imageIds` und `coverImageId`, ruft `EntryService.create(...)` bzw. `EntryService.update(...)` auf, leert `unsavedImageIds` und navigiert zur Detailansicht `#/eintraege/<id>`. |

---

## 4. Seite „Detailansicht“ (`EntryDetail`)

- **Route:** `#/eintraege/:id`
- **Dateien:** `entry/entry-detail/entry-detail.ts`, `entry-detail.html`
- **Eingebundene Kind-Komponenten:** `ConfirmDialog`
- **Verbundene Services:** `EntryService` (`get`, `delete`), Angular `Router`, `formatDate`, `formatAttributeValue`

### Funktionsweise & interne Logik
- Lädt beim Start den Eintrag über `EntryService.get(Number(id()))`.
- **Eigenschaften:** Die Liste rechts zeigt zuerst die festen Felder **Art**, **Nummer** (oder „–“, wenn leer) und **Verfügbarkeit** (Haken bzw. Kreuz mit „Ja“ / „Nein“) und danach alle Spalten der Art in ihrer Reihenfolge. Leere Spalten zeigen „–“, Ja/Nein, Zahlen, Datum und Monate werden deutsch formatiert (`formatAttributeValue`).
- **Bildauswahl (`selectedImage`):** Das Backend liefert das Cover-Foto an erster Position von `e.images`. Solange `selectedImageId` noch `null` ist, zeigt `selectedImage` automatisch `imgs[0]` (das Cover) groß an; klickt der Nutzer auf ein Thumbnail, wechselt `selectedImageId` auf dessen ID.

### Bedienelemente
| Element | Aktion & Verhalten |
|---|---|
| **Link „← Alle Einträge“** | Navigiert zurück zur Kartenübersicht `#/eintraege`. |
| **Button „Etikett drucken“** | Navigiert zu `#/etiketten/drucken?eintrag=<id>`. |
| **Button „Bearbeiten“** | Navigiert zu `#/eintraege/:id/bearbeiten`. |
| **Button „Löschen“** | Ruft `confirmDelete.show()` auf und öffnet den modalen `ConfirmDialog`. Erst wenn dort bestätigt wird (`(confirmed)="delete()"`), ruft die Komponente `EntryService.delete(id)` auf und navigiert nach `#/eintraege`. |
| **Thumbnail-Buttons** (unter dem Hauptbild) | Werden nur eingeblendet, wenn der Eintrag mehr als 1 Bild besitzt. Ein Klick setzt `selectedImageId` und hebt das aktive Vorschaubild mit grünem Rahmen hervor. |

---

## 5. Seite „Arten & Schema“ (`SchemaPage`)

- **Route:** `#/schema` (`#/verwalten` leitet hierher weiter)
- **Dateien:** `schema/schema-page/schema-page.ts`, `schema-page.html`, `schema/schema-messages.ts`, `schema/known-attributes.ts`
- **Eingebundene Kind-Komponenten:** `ConfirmDialog` (ein gemeinsamer Dialog für alle Löschabfragen), `SuggestInput`
- **Verbundene Services:** `SchemaService` (`types`-Signal und alle Änderungsmethoden)
- **Zweck:** Generator für das dynamische Schema. Hier wird festgelegt, welche Obst-/Gemüse-Arten es gibt und welche Spalten (Attribute) die Einträge jeder Art haben.

### Layout
- Fixierte Kopfzeile oben; darunter ab `lg` zwei getrennt scrollende Panes: links die angedockte Artenliste (`w-72`, Neuanlage fixiert unten), rechts der Editor der gewählten Art. Unterhalb `lg` stehen beide untereinander und scrollen gemeinsam. Ohne Auswahl ist die erste Art gewählt. Mit dem Query-Parameter `?art=<id>` (z. B. vom Formular aus) öffnet die Seite direkt diese Art.
- Inline-Umbenennen-Felder erhalten automatisch Fokus und Textmarkierung.
- Alle Fehler aus dem Backend (z. B. Dubletten, Wert noch in Verwendung) erscheinen in einer roten Leiste direkt unter der Kopfzeile.

### Linke Spalte: Arten
| Element | Aktion & Logik |
|---|---|
| **Art in der Liste** | Zeigt Name und Zahl der Einträge. Klick wählt die Art aus (grün hinterlegt) und bricht ein laufendes Umbenennen ab. |
| **Feld „Neue Art anlegen“ + Button „Anlegen“** | Ruft `SchemaService.createType(name)` auf, leert das Feld und wählt die neue Art direkt aus. |

### Rechte Spalte: Editor der gewählten Art
| Element | Aktion & Logik |
|---|---|
| **Button „Umbenennen“** (Kopf) | Schaltet den Namen in ein Inline-Formular um. **Speichern** / `Enter` ruft `renameType` auf, **Abbrechen** / `Escape` verwirft. |
| **Button „Art löschen“** | Nur aktiv, wenn die Art keine Einträge hat. Sonst ausgegraut, mit Hinweis „„…“ wird noch von N Einträgen verwendet und kann daher nicht gelöscht werden.“ Ohne Einträge folgt eine Rückfrage, danach `deleteType` (die Spalten der Art werden mitgelöscht). |
| **Spaltenliste** | Jede Spalte zeigt Name, Feldtyp (z. B. „Auswahl“) und wie oft sie ausgefüllt ist („bei 480 von 612 Einträgen ausgefüllt“). |
| **Drag-Griff & ↑ / ↓** | Verschieben die Spalte per Drag-and-Drop (6-Punkte-Griff, auch per Pfeiltasten bei Fokus) oder über die bei Hover/Fokus eingeblendeten Pfeile ↑ / ↓ (`reorderAttributes` mit der neuen Reihenfolge aller Spalten). Griff oder Pfeil behalten den Fokus. Weitere Verschiebungen werden ignoriert, solange eine gespeichert wird, eine Meldung erscheint nicht. Die Reihenfolge gilt im Formular, in der Detailansicht und in der Filter-Seitenleiste. |
| **Button „Auswahlwerte (N)“** | Nur bei Auswahl-Spalten. Klappt die Liste der Auswahlwerte auf oder zu. |
| **Button „Umbenennen“** (Spalte) | Inline-Umbenennen wie bei der Art (`renameAttribute`). Der Feldtyp lässt sich nicht nachträglich ändern. |
| **Button „Löschen“** (Spalte) | Öffnet die Rückfrage mit einem Text je nach Füllstand (`attributeDeleteText`): bei ausgefüllten Werten „Diese Spalte ist bei 480 von 612 „Tomate“-Einträgen ausgefüllt. Beim Löschen gehen diese gespeicherten Werte unwiderruflich verloren.“, bei leerer Spalte nur „Die Spalte wird aus „Tomate“ entfernt.“ Nach Bestätigung `deleteAttribute`. |
| **Auswahlwerte: Zeile** | Name und Zahl der Einträge, die den Wert nutzen. **Umbenennen** und **Löschen** erscheinen bei Hover oder Tastaturfokus. Löschen ist nur aktiv, wenn der Wert nicht verwendet wird. |
| **Auswahlwerte: Feld „Auswahlwert hinzufügen“** | Ruft `createOption(attributeId, name)` auf und leert das Feld. Schlägt Werte gleichnamiger Auswahl-Spalten anderer Arten vor. Gibt es den Wert in dieser Spalte schon, erscheint ein Hinweis und der Button ist gesperrt. |
| **Formular „Spalte hinzufügen“** | Spaltenname und Feldtyp (Auswahl, Text, Zahl, Datum, Monate, Ja/Nein; Standard: Auswahl). Ruft `createAttribute` auf. Das Namensfeld schlägt Spalten anderer Arten samt Feldtyp und Arten vor; ein gewählter Vorschlag setzt auch den Feldtyp. Hat die Art die Spalte schon, erscheint ein Hinweis und der Button ist gesperrt. Kennt nur eine andere Art den Namen, nennt ein Hinweis Feldtyp und Arten (auch bei abweichendem Feldtyp), und die vorhandene Schreibweise wird übernommen. Eine neue Auswahl-Spalte klappt sofort auf, damit Werte angelegt werden können. Darunter der Hinweis, dass neue Spalten bei bestehenden Einträgen zunächst leer sind. |

---

## 6. Etiketten

Regeln und Entscheidungen stehen in [../etiketten.md](../etiketten.md).

### Seite „Etiketten“ (`TemplateList`, `#/etiketten`)

Liste aller Vorlagen mit Geltungsbereich („Alle Arten“, Namen der Arten oder „Keiner Art zugeordnet“), Bogenformat und den Arten, für die sie Standard ist.

| Element | Aktion & Logik |
|---|---|
| **Bogenformate**, **Etiketten drucken**, **Neue Vorlage** | Navigieren zu den Unterseiten. |
| **Drucken** (Zeile) | Öffnet die Druckseite mit dieser Vorlage (`?vorlage=<id>`). |
| **Bearbeiten** | Öffnet den Builder. |
| **Duplizieren** | `LabelService.duplicateTemplate(id)`, die Kopie erscheint sofort in der Liste. |
| **Löschen** | Rückfrage über `ConfirmDialog`, danach `deleteTemplate(id)`. |

### Seite „Bogenformate“ (`SheetFormatPage`, `#/etiketten/formate`)

Links die Formate, in der Mitte das Formular (Etikettgröße, vier Seitenränder, Abstände, Schnittlinien), rechts die A4-Vorschau. **„Hoch-/Querformat tauschen“** vertauscht Breite und Höhe. Unter dem Formular steht das berechnete Raster (z. B. `3 x 6 = 18 Etiketten pro Seite`). Neue Formate starten mit 60 x 40 mm, 10 mm Rand rundum und Schnittlinien. Maße sind Textfelder und nehmen Komma und Punkt an. `gridError` prüft bei jeder Eingabe dieselben Regeln wie das Backend und sperrt **Speichern**, solange kein Etikett auf A4 passt. Nutzen Vorlagen das Format, steht deren Zahl im Formular und **Löschen** ist gesperrt. Bei ungespeicherten Änderungen öffnet `canLeave()` die Rückfrage „Änderungen verwerfen?“, bevor man ein anderes Format wählt, ein neues beginnt oder die Seite verlässt.

### Builder (`TemplateBuilder`, `#/etiketten/neu` und `#/etiketten/:id`)

- **Verbundene Services:** `LabelService`, `SchemaService`, `EntryService` (Beispiel-Eintrag), Angular `Router`

| Element | Aktion & Logik |
|---|---|
| **Name, Bogenformat, Innenabstand** | Grunddaten der Vorlage. |
| **Gilt für** | „Alle Arten“ oder „Ausgewählte Arten“ mit Checkbox je Art. Jede Änderung ruft `syncFieldLinks` auf: Verknüpfungen zu abgewählten Arten entfallen, gleichnamige Spalten neuer Arten kommen dazu. |
| **Als Standard beim Drucken vorauswählen** | Checkbox je Art im Geltungsbereich. Hat eine Art schon eine andere Standardvorlage, steht deren Name dabei. |
| **Cover-Bild** | Position (kein Bild, links, rechts, über dem Text), Größe in mm und „Ausblenden, wenn nicht vorhanden“. Mit Cover zusätzlich „Kleine Bilder darunter“ (Keine, 1 bis 5) und „Größe klein (mm)“ (4 bis 30 mm). Ein Hinweis erscheint, wenn Cover oder kleine Bilder verkleinert werden (`imageLayout`). |
| **Felder hinzufügen** | Buttons für feste Felder, freien Text und Spalten. Bereits verwendete Felder verschwinden aus der Auswahl. |
| **Schalter „Nur Felder, die alle gewählten Arten haben“** | Blendet Spalten aus, die nicht jede gewählte Art hat, und nennt deren Zahl. |
| **Feldliste** | Reihenfolge per Drag-and-Drop-Griff (auch Pfeiltasten bei Fokus) sowie ↑ / ↓ bei Hover/Fokus, Entfernen, Schriftgröße, Fett, Ausrichtung, maximale Zeilen, „Feldname anzeigen“. |
| **Schalter „Ausblenden, wenn nicht vorhanden“** | Je Feld, nur bei Nummer, Beschreibung und Spalten. An: Die folgenden Felder rücken nach. Aus: Die Zeile zeigt „–“. |
| **Vorschau** | Vergrößertes Etikett und der ganze Bogen. Der Beispiel-Eintrag wird per Fuzzy-Suche gewählt (`Combobox` ohne Neuanlage). Ohne passenden Eintrag erscheinen Beispielwerte. Ist zu wenig Höhe frei, steht darunter eine Warnung. |
| **Speichern** | Legt die Vorlage an oder ändert sie, schreibt die geänderten Standard-Zuordnungen und kehrt zur Liste zurück. |
| **Verlassen mit Änderungen** | `canLeave()` öffnet die Rückfrage „Änderungen verwerfen?“. |

### Seite „Etiketten drucken“ (`LabelPrint`, `#/etiketten/drucken`)

- **Verbundene Services:** `LabelPrintState` (Auswahl mit `key` und `templateId` je Zeile sowie `preferredTemplateId`), `LabelService`, `SchemaService`, `EntryService`
- **Query-Parameter:** `eintrag` (eine oder kommagetrennte IDs), `vorlage`, `anzahl`, `start`. `?eintrag=` startet immer eine neue Auswahl und setzt Startposition sowie bevorzugte Vorlage zurück. `?vorlage=` ohne `eintrag` wirkt wie „Vorlage für alle setzen“. Nach dem Übernehmen werden die Parameter per `replaceUrl` aus der Adresse entfernt.

| Element | Aktion & Logik |
|---|---|
| **Suchfeld** | Fuzzy-Suche über alle Einträge (bereits gewählte bleiben auswählbar), höchstens 20 Treffer. Erneutes Hinzufügen mit derselben Vorlage erhöht die Anzahl (max. 500), sonst entsteht eine weitere Zeile. |
| **Anzahl** | 1 bis 500 je Zeile. „Anzahl für alle setzen“ übernimmt einen Wert für alle. |
| **Vorlage je Zeile** | Bietet nur passende Vorlagen (Standard: bevorzugte, sonst Standardvorlage der Art, sonst erste passende). Ohne passende Vorlage steht dort „Keine passende Vorlage“ und der Eintrag wird nicht gedruckt. |
| **Vorlage für alle setzen** | Ändert alle passenden Zeilen und merkt sich die Vorlage für neu hinzugefügte Einträge. Nicht passende behalten ihre, ein Hinweis nennt deren Zahl. |
| **Startposition** | Gilt nur für die erste Gruppe (erste Vorlage). Klick auf die kleine Bogenansicht oder Zahlenfeld. Positionen davor bleiben leer. |
| **Zusammenfassung & Gruppen** | Einträge werden nach Vorlage in der Reihenfolge ihres ersten Vorkommens gruppiert; ab der zweiten Gruppe trennt `print:break-before-page`. Verschiedene Bogenformate lösen einen Hinweis aus. |
| **Kleine Bilder je Zeile** | Nur bei Vorlagen mit Cover und `smallCount > 0`. Button „Kleine Bilder: X von Y“ klappt Vorschaubilder der weiteren Bilder (ohne Cover) auf. Auswahl in Klickreihenfolge, Sperre bei Höchstzahl, „Automatisch“ stellt die Vorauswahl wieder her. Die Auswahl bleibt bis zum Schließen der App erhalten. |
| **Drucken** | Wartet nur auf Bilder innerhalb von `app-label-sheets` (Vorschaubilder der Auswahl blockieren den Druck nicht) und ruft dann `window.print()` auf. Höchstens 2.000 Etiketten über alle Gruppen. |

### `LabelView` und `LabelSheets`

`LabelView` zeigt ein Etikett mit Text und Cover-Bild in echter Größe (`mm`), `LabelSheets` verteilt Etiketten auf A4-Bögen und zeichnet Schnittlinien. Beide dienen als Vorschau und als Druckausgabe. Beim Drucken gelten eigene Regeln (`@media print`): keine Verkleinerung, keine Umrisse, ein Bogen pro Seite. Bedienelemente und Kopfleiste sind mit `print:hidden` ausgeblendet. Elemente um die Bögen dürfen im Druck weder `flex` noch `grid` sein, sonst funktionieren die Seitenumbrüche nicht. `@page` steht in `styles.css`.

---

## 7. Tabelle

### Seite „Tabelle“ (`EntryTable`, `#/tabelle`)

- **Dateien:** `entry/entry-table/entry-table.ts`, `entry-table.html`, `entry-table-state.ts`
- **Verbundene Services:** `EntryTableState`, `EntryService` (`listByType`), `SchemaService`

Zeigt alle Einträge der gewählten Arten, eine Tabelle je Art in alphabetischer Reihenfolge. `EntryTableState` merkt sich die angezeigten und eingeklappten Arten bis zum Schließen der App, also auch über das Bearbeiten und das Öffnen eines Eintrags hinweg. Die Einträge werden bei jedem Öffnen der Seite neu geladen. Jede Tabelle scrollt für sich (höchstens 70 % der Fensterhöhe), Kopfzeile und Namensspalte bleiben dabei stehen.

| Element | Aktion & Logik |
|---|---|
| **Arten auswählen** | Öffnet ein Fenster mit Fuzzy-Suche und einem Häkchen je Art, dazu „Alle anzeigen“ und „Alle ausblenden“. Die Tabellen erscheinen sofort. |
| **Überschrift der Tabelle** | Klappt die Tabelle ein oder aus. |
| **Bearbeiten** | Öffnet `#/tabelle/:id/bearbeiten` für diese Art. Fehlt bei Arten ohne Einträge. |
| **×** | Blendet die Tabelle aus. |
| **Name in der Zeile** | Öffnet die Detailansicht des Eintrags. |

### Seite „Tabelle bearbeiten“ (`EntryTableEdit`, `#/tabelle/:id/bearbeiten`)

- **Dateien:** `entry/entry-table/entry-table-edit/` (`EditRow` hält den Zustand einer Zeile, `EditRowCells` zeigt ihre Felder)
- **Verbundene Services:** `EntryService` (`listByType`, `updateRows`), `SchemaService`, `ToastService`

Zeigt nur die Tabelle dieser einen Art, mit einem Eingabefeld je Zelle. Art und Bilder lassen sich hier nicht ändern, dafür gibt es das Formular des Eintrags.

| Element | Aktion & Logik |
|---|---|
| **Zellen** | Geänderte Zeilen sind grün hinterlegt. Leere Namen und ungültige Zahlen werden rot markiert und sperren das Speichern. |
| **Auswahl, Text, Zahl** | Freies Eingabefeld (`SuggestInput` mit `cellClass`), dessen Liste alle vorhandenen Werte der Spalte zeigt: Auswahlwerte, Werte gleichnamiger Spalten anderer Arten und Eingaben anderer Zeilen, auch ungespeicherte. Tippen filtert die Liste. Die Werte werden erst beim Betreten der Zelle gesammelt (`suggestionsFor`), damit auch große Tabellen schnell bleiben. |
| **Neuer Auswahlwert** | Ein unbekannter Text wird als „wird neu angelegt“ angekündigt und erst beim Speichern vom Backend angelegt. Groß-/Kleinschreibung zählt nicht als neuer Wert. |
| **Datum** | Datumsfeld des Browsers, das die vorhandenen Daten der Spalte über eine `datalist` anbietet. |
| **Monate** | Ein Klick öffnet den `MonthPicker` in einem Dialog, den sich alle Zeilen teilen. Darunter stehen die schon verwendeten Zeiträume zum Übernehmen. |
| **Beschreibung** | Zeigt die erste Zeile und wächst beim Bearbeiten. |
| **Speichern** (auch `Ctrl+S`) | Speichert nur die geänderten Zeilen, alle zusammen oder keine, und kehrt zu den vorher angezeigten Tabellen zurück. |
| **Verlassen mit Änderungen** | `canLeave()` öffnet die Rückfrage „Änderungen verwerfen?“. |

---

## 8. Gemeinsame UI-Komponenten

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
- **Inputs / Model / Outputs:** `label`, `items`, `placeholder`, `allowCreate` (Standard: `true`; bei `false` reines Suchfeld ohne „neu anlegen“, mit „Keine Treffer“ und markiertem Text beim Fokus), `[(value)]` (Two-Way-Model), `(create)` (Output für Neuanlage)
- **Elemente & Interaktionslogik:**
  - **Textfeld:** Öffnet bei Fokus oder Tipp-Eingabe die Vorschlagsliste (`open`) und zeigt maximal 8 Fuzzy-Treffer (`MAX_OPTIONS = 8`).
  - **Tastatursteuerung:** `ArrowDown` / `ArrowUp` bewegen die Markierung (`activeIndex`) zyklisch durch alle Treffer inkl. „neu anlegen“; `Enter` wählt den markierten Punkt (mit `preventDefault()`, damit nicht versehentlich das umgebende Eintragsformular abgeschickt wird); `Escape` schließt die Liste.
  - **Option „„…“ neu anlegen“:** Erscheint automatisch am Ende der Liste (`canCreate`), sobald Text eingegeben wurde und kein vorhandener Eintrag (unabhängig von Groß-/Kleinschreibung und Umlauten) exakt diesem Namen entspricht. Ein Klick oder `Enter` sendet den getrimmten Namen über `(create)` an das Elternformular.
  - **Button `×` („Auswahl entfernen“):** Erscheint rechts im Feld, sobald ein Wert ausgewählt ist. Nutzt `(mousedown)="$event.preventDefault(); clear()"`, damit das Feld den Fokus behält und die Auswahl sofort auf `null` zurückgesetzt wird.
  - **Verhalten beim Verlassen (`onBlur`):** Ist das Feld leer, wird die Auswahl gelöscht; stimmt der getippte Text exakt mit einem vorhandenen Eintrag überein, wird dieser übernommen; andernfalls springt der Feldtext auf den zuvor gewählten Wert zurück, damit kein halb getippter, ungültiger Text stehen bleibt.

### `ConfirmDialog` (`shared/confirm-dialog/confirm-dialog.ts`)
- **Verwendet in:** `EntryDetail`, `SchemaPage`, `TemplateList`, `TemplateBuilder` und `SheetFormatPage`
- **Inputs / Outputs:** `title`, `message`, `confirmLabel` (Standard: `'Löschen'`), `(confirmed)`, `(closed)` (nach jedem Schließen, auch per `Escape`)
- **Funktionsweise:** Kapselt ein natives HTML-`<dialog>`-Element (`showModal()`).
  - **Button „Abbrechen“** (oder `Escape`-Taste): Schließt den Dialog ohne Aktion.
  - **Roter Bestätigungs-Button (`confirmLabel`):** Schließt den Dialog und löst `(confirmed)` aus, woraufhin die Elternkomponente das eigentliche Löschen anstößt (`EntryService` bzw. `SchemaService`).
