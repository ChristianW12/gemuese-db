# Backend: Fachpakete und Services

Dieses Dokument beschreibt die fachlichen Go-Pakete `schema`, `entry`, `image`, `label`, `importer` und `update`, ihre Service-Methoden (die Wails als Frontend-Bindings bereitstellt) und ihr Zusammenspiel. Das zugrunde liegende Datenbankschema steht in [../datenmodell.md](../datenmodell.md).

---

## `schema` – Arten, Spalten und Auswahlwerte

Verwaltet die Obst-/Gemüse-Arten (`plant_types`), die Spalten jeder Art (`attribute_definitions`) und die Auswahlwerte von Auswahl-Spalten (`attribute_options`). Es ersetzt das frühere Paket `catalog`.

- **Modelle:** `PlantType` (mit `EntryCount` und `Attributes`), `Attribute` (mit `FieldType`, `SortOrder`, `FilledCount` und `Options`), `Option` (mit `UsageCount`). `FieldType` ist `text`, `number`, `date`, `boolean`, `select` oder `months`.
- **Kennzahlen für das Frontend:** `EntryCount` (Einträge der Art), `FilledCount` (Einträge mit einem Wert in der Spalte) und `UsageCount` (Einträge mit diesem Auswahlwert) kommen direkt mit `ListTypes`. Daraus baut die Oberfläche die Bestätigungstexte beim Löschen.
- **Validierung:** Namen werden getrimmt, dürfen nicht leer sein und höchstens **100 Zeichen** lang sein. Doppelte Namen (ohne Beachtung der Groß-/Kleinschreibung) lehnt die Datenbank ab, der Service übersetzt das in eine deutsche Meldung.

### Exportierte Service-Methoden (`schema.Service`)

| Methode | Aufgerufen von (Frontend) | Ablauf & Logik |
|---|---|---|
| `ListTypes(ctx)` | `SchemaService.load()` | Alle Arten alphabetisch, jeweils mit Spalten in `sort_order`, Auswahlwerten und den Kennzahlen. |
| `CreateType(ctx, name)` | Generator-Seite, Combobox „Art“ im Formular | Legt eine Art ohne Spalten an. |
| `RenameType(ctx, id, name)` | Generator-Seite | Benennt die Art um. |
| `DeleteType(ctx, id)` | Generator-Seite | Lehnt ab, solange Einträge die Art nutzen (`„<Art>“ wird noch von N Einträgen verwendet …`). Sonst werden Art und Spalten gelöscht. |
| `CreateAttribute(ctx, typeID, name, fieldType)` | Generator-Seite | Hängt die Spalte hinten an. Bestehende Einträge bleiben unverändert, die Spalte ist bei ihnen leer. |
| `RenameAttribute(ctx, id, name)` | Generator-Seite | Benennt die Spalte um. Der Feldtyp ist nach dem Anlegen fest. |
| `ReorderAttributes(ctx, typeID, orderedIDs)` | Generator-Seite (Nach oben / Nach unten) | Speichert die neue Reihenfolge in einer Transaktion. Die Liste muss genau die Spalten der Art enthalten, sonst wird nichts geändert. |
| `DeleteAttribute(ctx, id)` | Generator-Seite (nach Bestätigung) | Löscht die Spalte. `ON DELETE CASCADE` entfernt Auswahlwerte und alle gespeicherten Werte mit. |
| `CreateOption(ctx, attributeID, name)` | Generator-Seite, Combobox „… neu anlegen“ im Formular | Nur bei Auswahl-Spalten erlaubt. |
| `RenameOption(ctx, id, name)` | Generator-Seite | Wirkt sofort bei allen Einträgen, weil sie nur die ID speichern. |
| `DeleteOption(ctx, id)` | Generator-Seite | Lehnt ab, solange Einträge den Wert nutzen. |

`Repository.Attributes(ctx, typeID)` und `Repository.TypeName(ctx, id)` nutzt außerdem `entry.Service` zur Prüfung der Werte.

---

## `image` – Bildimport, Dateispeicher und Auslieferung

Speichert Bilder als Dateikopien im lokalen Bilderordner und verwaltet deren Metadaten in der Tabelle `images`.

### Bausteine im Paket

- **`Storage` (`storage.go`):**
  - Erlaubt nur `.jpg`, `.jpeg`, `.png`, `.webp` und `.gif` bis maximal **25 MB** pro Datei.
  - Kopiert die Quelldatei unter einem zufälligen Namen aus **32 Hex-Zeichen + Dateiendung** in den Bilderordner (Originaldatei des Nutzers wird nie verändert oder gelöscht).
  - Prüft bei allen Lese- und Löschoperationen per strengem Musterabgleich, dass der Dateiname exakt diesem Format entspricht (Schutz vor Path-Traversal).
- **`Repository` (`repository.go`):** Verwaltet Zeilen in `images` (anfangs mit `entry_id = NULL`, später Zuordnung zu einem Eintrag sowie `is_cover`).
- **`Handler` (`handler.go`):** `http.Handler`, der `GET /images/<dateiname>` aus dem Bilderordner ausliefert (eingebunden über `imageMiddleware` in `main.go`).
- **`CleanupUnassigned` (`service.go`):** Reine Go-Funktion (bewusst **keine** Methode auf `Service`, damit sie nicht als Frontend-Binding exponiert wird). Räumt beim App-Start alle `images`-Zeilen mit `entry_id IS NULL` sowie verwaiste Dateien ohne DB-Eintrag auf.

### Exportierte Service-Methoden (`image.Service`)

| Methode | Aufgerufen von (Frontend) | Ablauf & Logik |
|---|---|---|
| `Import(ctx, paths)` | `ImageService.import()` (nach Drag & Drop oder Dateidialog im Formular) | Geht alle übergebenen Pfade einzeln durch: kopiert die Datei über `Storage.Copy` und legt per `InsertUnassigned` einen DB-Eintrag mit `entry_id = NULL` an. Schlägt der DB-Insert fehl, wird die Kopie sofort wieder gelöscht. Einzelne fehlerhafte Dateien brechen nicht den gesamten Import ab, sondern landen als deutsche Meldungen in `ImportResult.Errors`. |
| `Discard(ctx, ids)` | `ImageService.discard()` (Beim Entfernen neuer Bilder oder Abbrechen des Formulars) | Löscht ausschließlich noch **nicht zugeordnete** Bilder (`entry_id IS NULL`) aus Datenbank und Dateisystem. Bereits gespeicherte Bilder bestehender Einträge bleiben unberührt. |

---

## `entry` – Obst- und Gemüse-Einträge

Verwaltet die Haupteinträge (`entries`) mit ihren Attributwerten (`entry_attribute_values`) und koordiniert beim Speichern und Löschen die Verknüpfung mit `image.Repository` und `image.Storage`.

- **Modelle:** `Entry` und `Summary` enthalten `PlantType` (`{ id, name }`) und `Attributes []AttributeValue`. Bei `Entry` sind das **alle** Spalten der Art in `sort_order`, auch leere (für Formular und Detailansicht). Bei `Summary` sind es nur die ausgefüllten Spalten (für Karten, Suche und Filter). `AttributeValue.Value` enthält bei Auswahl-Spalten den Namen des Auswahlwerts, `OptionID` dessen ID.
- **Verfügbarkeit:** `Entry`, `Summary` und `Input` haben das Feld `Available` (Wahrheitswert). Das Formular sendet es immer mit, der Importer setzt es auf `true`.
- **Eingabe:** `Input` enthält `PlantTypeID` (Pflicht) und `Values []ValueInput` (`{ attributeId, value, optionId }`).
- **Validierung:** `Name` wird getrimmt, ist Pflicht und maximal **200 Zeichen** lang. `Description` ist optional und maximal **25.000 Zeichen** lang. Die Art muss existieren, und jede Spalte muss zu genau dieser Art gehören. Die Werte werden je Feldtyp geprüft:
  - `text`: höchstens 1.000 Zeichen
  - `number`: gültige Zahl, ein Dezimalkomma wird als Punkt gespeichert
  - `date`: `YYYY-MM-DD`
  - `boolean`: `1` oder `0`
  - `months`: Monatszahlen von 1 bis 12 mit Komma getrennt, sortiert und ohne Dubletten gespeichert
  - `select`: ein Auswahlwert genau dieser Spalte

  Leere Felder werden nicht gespeichert.
- **Werte speichern:** `Repository.ReplaceValues` löscht beim Speichern alle Werte des Eintrags und legt die neuen an, in derselben Transaktion wie der Eintrag selbst. Dadurch verschwinden beim Wechsel der Art automatisch die Werte der alten Art.
- **Cover-Regel:** Hat ein Eintrag Bilder, wird entweder das gewünschte `CoverImageID` als Cover markiert oder — falls keines gesetzt bzw. nicht in `ImageIDs` enthalten ist — automatisch das erste Bild der Liste.

### Exportierte Service-Methoden (`entry.Service`)

| Methode | Aufgerufen von (Frontend) | Ablauf & Logik |
|---|---|---|
| `List(ctx)` | `EntryService.list()` (`EntryList`) | Lädt alle Einträge als `Summary`-Liste mit Art, ausgefüllten Attributwerten, Cover-URL und Bildanzahl. Die Werte kommen in einer zweiten Abfrage für alle Einträge zugleich. |
| `ListByType(ctx, typeID)` | `EntryService.listByType()` (`EntryTable`, `EntryTableEdit`) | Alle Einträge einer Art als `Row`: alle Felder samt Beschreibung und ausgefüllten Attributwerten, ohne Bilder. |
| `UpdateRows(ctx, typeID, rows)` | `EntryService.updateRows()` (`EntryTableEdit`) | Speichert geänderte Tabellenzeilen in **einer Transaktion**: Ist eine Zeile ungültig, wird keine gespeichert, und die Meldung nennt den Eintrag. Jede Zeile muss zur Art `typeID` gehören. Bei Auswahl-Spalten darf statt der `OptionID` der Name im `Value` stehen: Gibt es ihn schon (unabhängig von Groß-/Kleinschreibung), wird er verwendet, sonst in derselben Transaktion angelegt. Art und Bilder bleiben unberührt. |
| `Get(ctx, id)` | `EntryService.get()` (`EntryDetail`, `EntryForm` im Edit-Modus) | Lädt einen vollständigen `Entry` mit allen Spalten der Art (`LEFT JOIN` auf die Werte) und allen Bildern (Cover zuerst). Existiert die ID nicht, kommt `Der Eintrag existiert nicht mehr`. |
| `Create(ctx, in)` | `EntryService.create()` (`EntryForm`) | Prüft die Eingaben und speichert in **einer Transaktion** (`database.WithTx`) Eintrag, Attributwerte und die Zuordnung der `ImageIDs` inkl. Cover. |
| `Update(ctx, id, in)` | `EntryService.update()` (`EntryForm`) | Aktualisiert in **einer Transaktion** Eintragsfelder und Art, ersetzt alle Attributwerte, verknüpft neue Bilder, aktualisiert das Cover und löscht die DB-Zeilen entfernter Bilder. Die Bilddateien werden erst **nach erfolgreichem Commit** gelöscht. |
| `Delete(ctx, id)` | `EntryService.delete()` (`EntryDetail`) | Liest vorab die Dateinamen der Bilder, löscht den Eintrag (`ON DELETE CASCADE` entfernt Bild- und Wertzeilen) und danach die Bilddateien. |

### Warum Datei-Löschungen immer nach dem DB-Commit passieren

Würde eine Bilddatei vor dem Commit gelöscht und die Transaktion schlüge danach fehl, stünde in der Datenbank ein Verweis auf ein fehlendes Bild. Durch das Löschen **nach** dem Commit bleibt die Datenbank immer konsistent — sollte das Löschen der Datei im Ausnahmefall scheitern, räumt `image.CleanupUnassigned` die verwaiste Datei beim nächsten App-Start automatisch weg.

---

## `label` – Etikettenvorlagen und Bogenformate

Verwaltet, wie Etiketten aussehen: Bogenformate (`sheet_formats`) und Vorlagen (`label_templates`) mit Arten, Feldern und verknüpften Spalten. Die Werte der Einträge kommen erst im Frontend dazu. Bedienung und Entscheidungen stehen in [../etiketten.md](../etiketten.md).

- **Modelle:** `SheetFormat` (mit `TemplateCount`), `Template` (mit `AppliesToAll`, `PlantTypeIDs`, `Image`, `Fields`, `DefaultForTypeIDs`) und `Field` (mit `Kind`, `AttributeIDs`, `HideIfMissing` und Schriftangaben). `Kind` ist `name`, `number`, `plant_type`, `available`, `description`, `attribute` oder `text`.
- **Validierung (`validate.go`):**
  - Bogenformat: Etikett mindestens 10 x 10 mm, Ränder und Abstände nicht negativ, mindestens ein Etikett passt samt Rändern auf A4 (210 x 297 mm, Toleranz 0,02 mm).
  - Vorlage: Der Innenabstand lässt Platz für Inhalt, mindestens eine Art oder „alle Arten“, 1 bis 30 Felder, feste Felder höchstens einmal, Cover-Bild (`left`, `right`, `top`) 5 bis 200 mm, kleine Zusatzbilder 0 bis 5 Stück zu 4 bis 30 mm (ohne Cover auf 0 und 8 zurückgesetzt).
  - Spaltenfeld: Alle Spalten gehören zu Arten der Vorlage, pro Art höchstens eine, und keine Spalte steckt in zwei Feldern.
- **Speichern:** Vorlage, Arten und Felder werden in **einer Transaktion** geschrieben, Felder dabei komplett ersetzt (`ReplaceContent`). Die Prüfung liest in derselben Transaktion.

### Exportierte Service-Methoden (`label.Service`)

| Methode | Aufgerufen von (Frontend) | Ablauf & Logik |
|---|---|---|
| `ListSheetFormats(ctx)` | `LabelService.load()` | Alle Bogenformate nach Name, mit der Zahl der Vorlagen, die sie nutzen. |
| `CreateSheetFormat(ctx, in)` / `UpdateSheetFormat(ctx, id, in)` | Seite „Bogenformate“ | Prüft und speichert. Beim Ändern muss der Innenabstand aller Vorlagen des Formats weiter passen. |
| `DeleteSheetFormat(ctx, id)` | Seite „Bogenformate“ | Lehnt ab, solange Vorlagen das Format nutzen, und nennt deren Zahl. |
| `ListTemplates(ctx)` | `LabelService.load()` | Alle Vorlagen mit Arten, Feldern und den Arten, für die sie Standard sind. |
| `GetTemplate(ctx, id)` | derzeit nur im Backend genutzt | Eine einzelne Vorlage. |
| `CreateTemplate(ctx, in)` | Builder | Legt eine Vorlage an. |
| `UpdateTemplate(ctx, id, in)` | Builder | Ersetzt den Inhalt. Gilt die Vorlage für eine Art nicht mehr, verliert diese Art sie als Standard. |
| `DuplicateTemplate(ctx, id)` | Seite „Etiketten“ | Kopie als „… (Kopie)“ bzw. „… (Kopie 2)“, ohne Standard-Zuordnung. |
| `DeleteTemplate(ctx, id)` | Seite „Etiketten“ | Löscht die Vorlage. Arten mit dieser Standardvorlage haben danach keine mehr. |
| `SetDefaultTemplate(ctx, plantTypeID, templateID)` | Builder | Setzt oder leert (`nil`) die Standardvorlage einer Art. Die Vorlage muss für die Art gelten. |

---

## `importer` – Import aus Excel und CSV

Legt Einträge aus einer `.xlsx`- oder `.csv`-Datei an oder ergänzt sie. Das Paket hängt von `database`, `schema` und `entry` ab und liest beide Formate nur mit der Standardbibliothek.

### Aufbau der Datei

| Spalte | Überschrift | Regel |
|---|---|---|
| 1 | `Art` | Fest. Jede Zeile braucht einen Wert, eine unbekannte Art wird angelegt. |
| 2 | `Name` | Fest. Jede Zeile braucht einen Wert. |
| 3 | `Nummer` | Fest. Der Wert darf leer sein, wie im Formular. |
| 4 | `Beschreibung` | Fest. Der Wert darf leer sein. |
| ab 5 | frei | Eine Eigenschaft der Art je Spalte, die Überschrift ist ihr Name. |

- Stimmen die ersten vier Überschriften oder ihre Reihenfolge nicht, wird die Datei abgelehnt (Groß-/Kleinschreibung ist egal).
- Eine Spalte ab der fünften namens `Verfügbar` schlägt das Frontend für das gleichnamige feste Feld vor. Sie wirkt nur bei neuen Einträgen.
- Leere Zeilen werden ignoriert. Eine Spalte mit Werten, aber ohne Überschrift, ist ein Fehler.
- **CSV:** Trennzeichen `;`, `,` oder Tabulator. UTF-8 und Windows-1252 (Standard von Excel unter Windows) werden erkannt.
- **Excel:** Gelesen wird das erste Tabellenblatt. Datumszellen werden zu `TT.MM.JJJJ`, Wahrheitswerte zu `wahr`/`falsch`. Monate wie `2,3` brauchen eine als Text formatierte Zelle, sonst macht Excel daraus eine Zahl.

### Regeln

- **Zuordnung:** Der Name entscheidet. Bei mehreren gleichnamigen Einträgen muss die Nummer genau einen davon treffen, sonst wird die Zeile übersprungen.
- **Bestehende Einträge:** Ausgefüllte Zellen überschreiben Nummer, Beschreibung und Eigenschaften, leere Zellen ändern nichts. Die Art muss übereinstimmen.
- **Eigenschaften:** Gibt es die Spalte bei der Art schon, gilt ihr Feldtyp. Sonst wird sie als Text, Zahl, Datum oder Ja/Nein angelegt, in der Reihenfolge der Datei. Neue Auswahlwerte entstehen nie automatisch.

### Exportierte Service-Methoden (`importer.Service`)

| Methode | Aufgerufen von (Frontend) | Ablauf & Logik |
|---|---|---|
| `SaveTemplate(ctx, path, format, typeID)` | `ImportService.saveTemplate()` | Schreibt eine leere Vorlage (`xlsx` oder `csv`). Mit einer Art bekommt sie ab Spalte 5 deren Eigenschaften, mit `0` nur die festen Spalten. Eine fehlende Dateiendung wird ergänzt. In der Excel-Vorlage sind die festen Spalten sowie Text-, Auswahl- und Monatsspalten als Text formatiert, damit führende Nullen und Monate wie `2,3` erhalten bleiben. |
| `Analyze(ctx, path)` | `ImportService.analyze()` | Prüft den Aufbau und liefert die Spalten ab der fünften mit erkanntem Feldtyp. |
| `Preview(ctx, path, mapping)` | `ImportService.preview()` | Trockenlauf mit derselben Logik wie `Apply`. |
| `Apply(ctx, path, mapping)` | `ImportService.apply()` | Legt eine Sicherung an und importiert alles in **einer Transaktion**. |

---

## `update` – Neue Version prüfen und installieren

Prüft, ob GitHub ein neueres Release der App anbietet, und tauscht auf Wunsch die Programmdatei aus. Das Repository ist öffentlich, deshalb braucht die Abfrage keinen Token. Das Paket hängt von keinem anderen Paket unter `internal/` ab und benutzt nur die Standardbibliothek.

### Vertrag mit dem Release-Workflow

Der Workflow `.github/workflows/release.yml` veröffentlicht je Version ein Release mit diesen Dateien. Der Updater verlässt sich auf genau diese Namen:

| Datei im Release | Inhalt |
|---|---|
| `gemuese-db-windows-amd64.exe` | Programm für Windows |
| `gemuese-db-linux-amd64` | Programm für Linux |
| `checksums.sha256` | Je Programmdatei eine Zeile `<SHA-256>  <Dateiname>` |

- Das Tag heißt `v<Version>` (aus der Datei `VERSION`) und wird beim Bauen als `main.version` in die Programmdatei geschrieben. Lokale Builds tragen `dev` und prüfen nie auf Updates.
- Für andere Systeme oder Architekturen wird kein Programm gebaut. Dort ist die Update-Funktion aus.
- Unter Windows ist der Weg getestet. Unter Linux gilt dieselbe Logik, sie wurde dort aber noch nicht ausprobiert.

### Exportierte Service-Methoden (`update.Service`)

| Methode | Aufgerufen von (Frontend) | Ablauf & Logik |
|---|---|---|
| `Check(ctx)` | `UpdateService.check()` (`Header`, einmal beim Start) | Fragt `releases/latest` ab (15 Sekunden Zeitlimit) und vergleicht das Tag mit der eigenen Version. Liefert `Info { available, version, current, notes }`. Bei `dev`, nach einer Installation und ohne veröffentlichtes Release ist `available` false und es gibt keinen Fehler. |
| `Install(ctx)` | `UpdateService.install()` (Button „Update herunterladen“) | Lädt die Prüfsummen und das Programm, prüft die Summe und tauscht die Programmdatei aus (siehe unten). Läuft nie ungefragt, nur nach dem Klick. |

### Ablauf von `Install`

1. Das neueste Release erneut abfragen. Es muss neuer sein als die eigene Version.
2. `checksums.sha256` laden und die Zeile für die eigene Programmdatei suchen. Fehlt sie, bricht der Vorgang ab.
3. Das Programm neben die laufende Datei laden (`<Programm>.new`, gleicher Ordner, weil ein Umbenennen nur auf demselben Laufwerk geht). Die SHA-256-Summe wächst beim Schreiben mit (`io.MultiWriter`), die Datei wird nur einmal gelesen. Stimmt sie nicht, wird die `.new`-Datei gelöscht.
4. Tauschen (`swap`): Die laufende Datei wird in `<Programm>.old` umbenannt, die neue nimmt ihren Namen an. Unter Windows lässt sich eine laufende `.exe` nicht überschreiben, aber umbenennen. Schlägt der zweite Schritt fehl, kommt die alte Datei zurück. Die App bleibt so nie ohne Programmdatei.
5. Die laufende App wird **nicht** neu gestartet und läuft unverändert weiter. Die neue Version startet beim nächsten Öffnen. Dabei laufen auch neue Datenbank-Migrationen, mit automatischem Backup davor.

### Weitere Regeln

- **Aufräumen:** `update.CleanupLeftovers()` löscht beim Start in `main.go` übrig gebliebene `.old`- und `.new`-Dateien. Ein Fehler wird nur geloggt.
- **Nur ein Update pro Sitzung:** Nach einer Installation melden `Check` und `Install` nichts Neues mehr, bis die App neu gestartet wurde. Sonst würde ein zweiter Tausch die noch laufende `.old`-Datei überschreiben wollen.
- **Eine Installation gleichzeitig:** Ein zweiter Aufruf während des Downloads wird abgelehnt.
- **Größenlimit:** Der Download wird bei 300 MB abgebrochen.
- **Fehlermeldungen** sind deutsch, weil das Frontend sie direkt anzeigt.

### Testbarkeit

Die Adresse der GitHub-API, die Programmdatei und der Dateiname im Release sind Felder des Service. Die Tests (`service_test.go`) setzen dafür einen `httptest.Server` ein, der GitHub nachspielt, und eine Programmdatei in einem Temp-Ordner. Geprüft werden unter anderem das Erkennen neuerer, gleicher und älterer Versionen, `dev`, ein fehlendes Release, ein erfolgreicher Tausch samt `.old`-Datei, eine falsche Prüfsumme (nichts darf sich ändern) und der Rollback.
