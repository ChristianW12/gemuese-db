# Architektur

Dieses Dokument beschreibt, wie der Go-Code aufgebaut ist und welcher Code wohin gehört. Das Datenmodell steht in [datenmodell.md](datenmodell.md).

## Grundprinzipien

- **Ein Paket, eine Aufgabe.** Jeder Ordner in `internal/` ist ein eigenes Go-Paket mit klar abgegrenzter Verantwortung.
- **Aufteilung nach Fachthema, nicht nach Technik.** Model, Repository und Service eines Themas liegen zusammen, z. B. in `entry/`. Es gibt keine Sammelordner wie `models/` oder `repositories/`.
- **Abhängigkeiten zeigen nur nach unten.** Ein Service ruft ein Repository auf, nie umgekehrt.
- **`internal/` kennt Wails nicht.** Kein Paket in `internal/` importiert `github.com/wailsapp/wails`. Nur `main.go` kennt Wails.
- **`main.go` verbindet nur.** Dort werden die Pakete beim Start einmal zusammengesteckt, ohne eigene Logik.
- **Interfaces nur bei Bedarf.** Ein Interface entsteht erst, wenn es gebraucht wird, z. B. für Tests. Es gilt die Go-Regel „accept interfaces, return structs“.

## Ordnerstruktur

```
gemuese-db/
├── main.go                  # Einstiegspunkt: Pakete verbinden, Wails starten
└── internal/
    ├── paths/               # Speicherorte ermitteln und anlegen
    │   └── paths.go
    ├── database/            # SQLite öffnen und Migrationen ausführen
    │   ├── database.go
    │   ├── migrate.go
    │   └── migrations/
    │       ├── 001_catalog.sql
    │       ├── 002_entries.sql
    │       └── 003_images.sql
    ├── catalog/             # Sorten, Gattungen, Farben
    │   ├── model.go
    │   ├── repository.go
    │   ├── repository_test.go
    │   └── service.go
    ├── entry/               # Obst- und Gemüse-Einträge
    │   ├── model.go
    │   ├── repository.go
    │   ├── repository_test.go
    │   └── service.go
    └── image/               # Bilder
        ├── model.go
        ├── repository.go
        ├── storage.go
        └── service.go
```

## Pakete

### `paths` – Speicherorte

Ermittelt beim Start, wo Datenbank und Bilder liegen, und legt fehlende Ordner an.

```go
type Paths struct {
    DataDir  string // %LOCALAPPDATA%\gemuese-db
    Database string // %LOCALAPPDATA%\gemuese-db\gemuese.db
    Images   string // %LOCALAPPDATA%\gemuese-db\images
}
```

Ohne dieses Paket müsste jedes andere Paket selbst herausfinden, wo die Daten liegen.

### `database` – Datenbankverbindung

| Datei | Aufgabe |
|---|---|
| `database.go` | `Open()` öffnet die SQLite-Datei, setzt Einstellungen (z. B. Fremdschlüssel aktivieren) und führt die Migrationen aus |
| `migrate.go` | Führt alle noch nicht angewendeten Migrationen aus |
| `migrations/*.sql` | Nummerierte SQL-Dateien, per `embed` in die Binary eingebunden |

Das Paket enthält keine Fachlogik. Es weiß nichts von Gemüse, nur von SQLite.

#### Migrationen

- Jede Änderung am Schema ist eine neue, fortlaufend nummerierte Datei, z. B. `004_add_harvest_date.sql`.
- Bereits ausgelieferte Migrationen werden **nie nachträglich geändert**.
- Die Nummer der zuletzt angewendeten Migration steht in `PRAGMA user_version`.
- Beim Start werden nur Migrationen mit höherer Nummer ausgeführt, jede in einer eigenen Transaktion.

So funktioniert die App auch mit einer Datenbank aus einer älteren Version. Dafür ist keine zusätzliche Bibliothek nötig.

### `catalog` – Sorten, Gattungen, Farben

Die drei Nachschlagetabellen `varieties`, `genera` und `colors` sind gleich aufgebaut (`id`, `name`) und liegen deshalb in einem gemeinsamen Paket. Typische Funktionen: auflisten, anlegen, umbenennen, löschen.

### `entry` – Einträge

Der Kern der Anwendung. Das Repository liest Einträge mit einem `JOIN` auf `varieties`, `genera` und `colors`, damit das Frontend direkt die Namen statt nur der IDs bekommt. Typische Funktionen: `List`, `Get`, `Create`, `Update`, `Delete`.

### `image` – Bilder

Das einzige Paket, das neben der Datenbank auch mit dem Dateisystem arbeitet.

| Datei | Aufgabe |
|---|---|
| `storage.go` | Datei in den Bilderordner verschieben, eindeutig benennen, löschen |
| `repository.go` | SQL für die Tabelle `images` |
| `service.go` | Verbindet beides und sorgt dafür, dass Datei und Datensatz zusammenpassen |

## Aufbau eines Fachpakets

`catalog`, `entry` und `image` folgen demselben Muster:

| Datei | Aufgabe | Kennt |
|---|---|---|
| `model.go` | Wie sieht ein Datensatz in Go aus? | nichts |
| `repository.go` | Wie kommt er in die Datenbank und wieder heraus? Hier steht das SQL. | `*sql.DB` |
| `service.go` | Was darf das Frontend tun? Prüft Eingaben, steuert Abläufe. | das Repository |

```
Frontend ──► Service ──► Repository ──► SQLite
```

- **Repository:** Enthält nur Datenzugriff, keine Prüfungen wie „Name darf nicht leer sein“.
- **Service:** Enthält kein SQL. Seine öffentlichen Methoden sind die API, die Wails dem Frontend bereitstellt.

## `main.go`

`main.go` verbindet die Pakete in fester Reihenfolge:

1. Speicherorte ermitteln (`paths`)
2. Datenbank öffnen und migrieren (`database`)
3. Repositories erzeugen
4. Services erzeugen und bei Wails registrieren
5. Fenster öffnen und die App starten

```go
p, err := paths.Resolve()
if err != nil {
    log.Fatal(err)
}

db, err := database.Open(p.Database)
if err != nil {
    log.Fatal(err)
}
defer db.Close()

app := application.New(application.Options{
    Services: []application.Service{
        application.NewService(catalog.NewService(catalog.NewRepository(db))),
        application.NewService(entry.NewService(entry.NewRepository(db))),
        application.NewService(image.NewService(image.NewRepository(db), p.Images)),
    },
    // ...
})
```

Die Funktionsnamen sind ein Entwurf und können bei der Umsetzung angepasst werden.

## Frontend

- Wails erzeugt aus den registrierten Services TypeScript-Funktionen in `frontend/bindings/`. Diese Dateien werden nicht von Hand bearbeitet.
- Pro Backend-Service gibt es einen Angular-Service, der die Bindings kapselt. Komponenten rufen nie direkt die Bindings auf.
- Die Feature-Ordner im Frontend spiegeln die Pakete im Backend (`catalog`, `entry`, `image`).

## Beispielablauf: Bild per Drag and Drop

1. **Frontend:** Der Nutzer zieht `tomate.jpg` ins Fenster. Angular ruft über die Bindings den Import im Bild-Service auf.
2. **`image/service.go`:** Prüft, ob die Datei ein erlaubtes Bildformat hat.
3. **`image/storage.go`:** Verschiebt die Datei in den Bilderordner und vergibt einen eindeutigen Namen.
4. **`image/repository.go`:** Legt den Datensatz mit `path`, `is_cover` und `updated_at` an.
5. **Rückgabe:** Der Service gibt das neue Bild mit seiner ID an das Frontend zurück.

**Fehlerfall:** Schlägt Schritt 4 fehl, schiebt der Service die Datei aus Schritt 3 an ihren ursprünglichen Ort zurück. Datei und Datenbank bleiben so im Einklang.

Wie Wails v3 die Pfade der hineingezogenen Dateien an die Anwendung übergibt, wird bei der Umsetzung geprüft.

## Tests

- Repositories werden gegen eine echte SQLite-Datenbank im Arbeitsspeicher (`:memory:`) getestet, mit denselben Migrationen wie im Betrieb.
- Services werden getestet, sobald sie eigene Logik enthalten, z. B. Prüfungen oder den Fehlerfall beim Bildimport.
- Alle Tests laufen mit `go test ./...`.

## Umsetzungsreihenfolge

1. Grundgerüst: Modulname in `go.mod` ändern, Beispielcode der Wails-Vorlage entfernen
2. `paths`
3. `database` mit Migrationen
4. `catalog` als erstes Fachpaket, einmal komplett vom SQL bis zur Oberfläche
5. `entry`
6. `image`
