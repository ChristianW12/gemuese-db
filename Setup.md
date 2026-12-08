# Setup & Entwicklungsleitfaden

## 1. Dev-Anwendung starten (Live-Reload)

### Einmalige Konfiguration für Wails v3 + Angular
Vor dem ersten Start müssen vier Dateien angepasst werden:

1. **`frontend/angular.json`** – unter `projects.frontend.architect.build.options` das `outputPath` ergänzen, damit Angular direkt nach `frontend/dist` baut:

   ```json
   "outputPath": {
     "base": "dist",
     "browser": ""
   }
   ```

2. **`frontend/package.json`** – unter `scripts` die von Wails genutzten Skripte ergänzen:

   ```json
   "dev": "ng serve --host 127.0.0.1",
   "build:dev": "ng build --configuration development"
   ```

3. **`build/Taskfile.yml`** – beim Task `frontend:dev:npm` das Vite-spezifische Flag `--strictPort` entfernen:

   ```yaml
   - npm run dev -- --port {{.VITE_PORT}}
   ```

4. **`frontend/src/app/app.config.ts`** – Hash-Routing aktivieren:

   ```ts
   provideRouter(routes, withHashLocation())
   ```

### Starten im Entwicklungsmodus
Im Projekt-Root ausführen:

```powershell
wails3 dev
```

- **Frontend-Änderungen (`frontend/`):** Werden vom Angular-Dev-Server direkt per Live-Reload im offenen Fenster aktualisiert.
- **Backend-Änderungen (`*.go`):** Werden über `build/config.yml` erkannt; Wails generiert die TypeScript-Bindings neu, kompiliert geänderte Go-Pakete inkrementell und startet die App automatisch neu.

---

## 2. Einstiegspunkte & Kommunikation

### Backend (Go)
- **Einstieg:** `main()` in `main.go` erstellt die Wails-Anwendung, öffnet das Fenster und registriert alle Services im Feld `Services`.
- **Services:** Backend-Logik wird in Go-Structs mit exportierten (großgeschriebenen) Methoden umgesetzt (Beispiel: `GreetService.Greet` in `greetservice.go`, später z. B. unter `internal/services/`).

### Frontend (Angular)
- **Einstieg:** `frontend/src/main.ts` mit `appConfig` (`frontend/src/app/app.config.ts`) und den Routen (`frontend/src/app/app.routes.ts`).
- **Root-Komponente:** `App` in `frontend/src/app/app.ts` und `frontend/src/app/app.html`.

### Interaktion zwischen Frontend und Backend
- **Frontend → Backend (Bindings):** Wails generiert aus allen registrierten Go-Services und Structs automatisch TypeScript-Funktionen und Interfaces unter `frontend/bindings/`. Diese werden direkt in Angular-Services oder -Komponenten importiert und per `async`/`await` (Promise) aufgerufen – ohne HTTP/REST.
- **Backend → Frontend (Events):** Für Push-Nachrichten sendet Go Events per `app.Event.Emit(...)` (siehe `main.go`), die im Frontend über `Events.On(...)` aus `@wailsio/runtime` empfangen werden.

---

## 3. Datenbank-Integration & Verschlüsselung

### Lokale SQLite-Datenbank
- **Treiber:** `modernc.org/sqlite` (Pure Go, kein C-Compiler/CGO unter Windows erforderlich).
- **Speicherort:** Die `.db`-Datei immer im Benutzerverzeichnis über `os.UserConfigDir()` ablegen (unter Windows `%APPDATA%\gemuese-db\`), nicht neben der `.exe`, damit Daten bei App-Updates erhalten bleiben.
- **Einbindung:** Vor `application.New(...)` in `main.go` die SQLite-Verbindung über `database/sql` öffnen, eingebettete SQL-Migrationen (z. B. via `goose` und `//go:embed`) ausführen und die `*sql.DB`-Instanz per Konstruktor an die Go-Services übergeben.
- **Optionale Helfer-CLIs:** `sqlc` (typsicherer Go-Code aus SQL-Dateien) und `goose` (Schema-Migrationen).

### Verschlüsselung
- **Feld-/Applikationsebene (Pure Go):** Go Standardbibliothek `crypto/aes` + `crypto/cipher` (AES-256-GCM) sowie `golang.org/x/crypto/argon2` für die Schlüsselableitung. Sensible Felder werden im Go-Service vor dem Speichern in `modernc.org/sqlite` verschlüsselt.
- **Komplette Datenbankdatei:** Transparente Vollverschlüsselung über `github.com/ncruces/go-sqlite3` (CGO-frei mit Verschlüsselungs-VFS) oder SQLCipher (CGO-basiert).
- **Schlüsselverwaltung:** Schlüssel beim Start aus einem Benutzerpasswort ableiten oder sicher im Windows Credential Manager über `github.com/zalando/go-keyring` speichern.
