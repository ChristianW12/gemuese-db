# Backend: Fachpakete und Services

Dieses Dokument beschreibt die drei fachlichen Go-Pakete `catalog`, `entry` und `image`, ihre Service-Methoden (die Wails als Frontend-Bindings bereitstellt) und ihr Zusammenspiel. Das zugrunde liegende Datenbankschema steht in [../datenmodell.md](../datenmodell.md).

---

## `catalog` – Sorten, Gattungen und Farben

Verwaltet die drei gleich aufgebauten Nachschlagetabellen `varieties` (Sorten), `genera` (Gattungen) und `colors` (Farben) in einem gemeinsamen Paket.

- **Tabellenauswahl (`Kind`):** Der Typ `Kind` (`variety`, `genus`, `color`) bestimmt, auf welcher Tabelle gearbeitet wird. Das Repository übersetzt `Kind` per festem `switch` (Whitelist) in Tabellen- und Fremdschlüsselnamen — SQL wird nie aus Benutzereingaben zusammengesetzt.
- **Validierung:** Namen werden getrimmt, dürfen nicht leer sein und maximal **100 Zeichen** lang sein. Durch `UNIQUE COLLATE NOCASE` sind Namen unabhängig von Groß-/Kleinschreibung eindeutig.

### Exportierte Service-Methoden (`catalog.Service`)

| Methode | Aufgerufen von (Frontend) | Ablauf & Logik |
|---|---|---|
| `All(ctx)` | `CatalogService.load()` | Lädt Sorten, Gattungen und Farben alphabetisch sortiert in einem Aufruf (`Catalog`-Struct). |
| `Create(ctx, kind, name)` | `CatalogService.create()` (Combobox „neu anlegen“ & Verwaltungsseite) | Prüft den Namen und legt den Datensatz an. Existiert der Name bereits, kommt der deutsche Fehler `„<Name>“ gibt es bereits`. |
| `Rename(ctx, kind, id, name)` | `CatalogService.rename()` (Verwaltungsseite) | Prüft den neuen Namen und benennt den Eintrag um. Da Einträge nur die ID speichern, wirkt die Umbenennung sofort bei allen zugeordneten Einträgen. |
| `Delete(ctx, kind, id)` | `CatalogService.delete()` (Verwaltungsseite) | Prüft zuerst über `repo.UsageCount`, wie viele Einträge diesen Wert referenzieren. Bei `n > 0` wird das Löschen mit einer deutschen Meldung abgelehnt (zusätzlich abgesichert durch `ON DELETE RESTRICT` in SQLite). |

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

Verwaltet die Haupteinträge (`entries`) und koordiniert beim Speichern und Löschen die Verknüpfung mit `image.Repository` und `image.Storage`.

- **Validierung:** `Name` wird getrimmt, ist Pflicht und maximal **100 Zeichen** lang. `Description` ist optional und maximal **10.000 Zeichen** lang.
- **Cover-Regel:** Hat ein Eintrag Bilder, wird entweder das gewünschte `CoverImageID` als Cover markiert oder — falls keines gesetzt bzw. nicht in `ImageIDs` enthalten ist — automatisch das erste Bild der Liste.

### Exportierte Service-Methoden (`entry.Service`)

| Methode | Aufgerufen von (Frontend) | Ablauf & Logik |
|---|---|---|
| `List(ctx)` | `EntryService.list()` (`EntryList`, `EntryTable`) | Lädt alle Einträge als kompakte `Summary`-Liste inkl. Katalognamen (`LEFT JOIN`), Cover-URL und Bildanzahl (`imageCount`). |
| `Get(ctx, id)` | `EntryService.get()` (`EntryDetail`, `EntryForm` im Edit-Modus) | Lädt einen vollständigen `Entry` inkl. Katalogwerten und allen zugehörigen Bildern (Cover-Bild steht an erster Stelle). Existiert die ID nicht, kommt `Der Eintrag existiert nicht mehr`. |
| `Create(ctx, in)` | `EntryService.create()` (`EntryForm`) | Prüft die Eingaben und führt in **einer Transaktion** (`database.WithTx`) das Einfügen des Eintrags sowie die Zuordnung der übergebenen `ImageIDs` inkl. Cover-Flag aus. Gibt den gespeicherten Eintrag zurück. |
| `Update(ctx, id, in)` | `EntryService.update()` (`EntryForm`) | Aktualisiert in **einer Transaktion** die Eintragsfelder, verknüpft neu hinzugefügte Bilder, aktualisiert das Cover und ermittelt Bilder, die vorher zum Eintrag gehörten, aber nicht mehr in `ImageIDs` stehen. Deren DB-Zeilen werden in der Transaktion gelöscht; die Bilddateien auf der Festplatte werden erst **nach erfolgreichem Commit** entfernt. |
| `Delete(ctx, id)` | `EntryService.delete()` (`EntryDetail`, `EntryTable`) | Liest vorab die Dateinamen der zugehörigen Bilder, löscht den Eintrag aus `entries` (`ON DELETE CASCADE` entfernt die `images`-Zeilen automatisch) und löscht anschließend die Bilddateien aus dem Bilderordner. |

### Warum Datei-Löschungen immer nach dem DB-Commit passieren

Würde eine Bilddatei vor dem Commit gelöscht und die Transaktion schlüge danach fehl, stünde in der Datenbank ein Verweis auf ein fehlendes Bild. Durch das Löschen **nach** dem Commit bleibt die Datenbank immer konsistent — sollte das Löschen der Datei im Ausnahmefall scheitern, räumt `image.CleanupUnassigned` die verwaiste Datei beim nächsten App-Start automatisch weg.
