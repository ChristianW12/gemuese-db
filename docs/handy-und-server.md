# Handy-UI und Server-Betrieb (Planung, noch nicht umgesetzt)

Dieses Dokument hält fest, was nötig ist, damit die App zusätzlich auf dem Handy (Android) läuft und die Daten zwischen Geräten geteilt werden.

## Ausgangslage

- Wails v3 ist für Desktop gebaut. Mobile-Unterstützung ist höchstens experimentell und wird nicht als Grundlage genutzt.
- Das Go-Backend läuft im Desktop-Prozess. Auf dem Handy gibt es diesen Prozess nicht.
- Daten liegen lokal in SQLite, Bilder als Dateien im lokalen Ordner.
- Das Frontend greift nur über die Wails-Bindings auf das Backend zu. Das ist eine gute Vorbereitung.

## Entscheidung: Server statt Cloud-Sync

Genutzt wird nur von einer weiteren Person, daher wird ein kleiner Server als einzige Datenquelle bevorzugt.

| Variante | Bewertung |
|---|---|
| Eigener Server (Go-Backend mit SQLite und Bildern) | Gewählt. Kein Sync, kein Merge, ein Datenbestand, Teilen ohne Mehraufwand. |
| Google Drive oder OneDrive als Speicher | Nicht gewählt. Die DB muss lokal bleiben, dazu kommen Sync mit Merge, UUIDs, Zeitstempel, Löschmarker und OAuth. Deutlich mehr Aufwand. |
| SQLite-Datei direkt in einem Drive-Ordner | Nicht verwenden. Risiko von Beschädigung und Konfliktkopien. |
| Wails auf Android | Nicht verwenden, nicht stabil. |

Nachteil des Servers: Ohne Netz funktioniert die App nicht. Ein Offline-Cache kann später nachgerüstet werden.

## Zielbild

```
Handy (PWA im Browser)  ──┐
Desktop (Wails oder Browser) ──┼──HTTPS──>  Server: Go-API + SQLite + Bilder
```

Der Server liefert auch das Angular-Frontend aus. Auf dem Handy wird es als PWA installiert (Symbol auf dem Startbildschirm, Kamera für Fotos). Eine native App oder Capacitor ist zunächst nicht nötig.

## Offene Entscheidungen

1. Gemeinsamer Bestand für beide Personen oder getrennte Bestände (gemeinsam ist am einfachsten).
2. Gemieteter Server (VPS, etwa 4 bis 6 Euro im Monat) oder Raspberry Pi zu Hause (kostenlos, per Tailscale erreichbar).
3. Desktop-App behalten (Wails) oder nur noch Browser/PWA.

## Phasen

### Phase 1: Backend als HTTP-Server

- Neues Paket `internal/api` mit REST-Endpunkten für Arten, Spalten, Auswahlwerte, Einträge und Bilder (Upload und Auslieferung).
- Bestehende Services in `internal/schema`, `internal/entry` und `internal/image` wiederverwenden, nur eine HTTP-Schicht davorsetzen.
- Neuer Einstiegspunkt `cmd/server/main.go`. Die bestehende `main.go` für Wails bleibt schlank.
- Anmeldung: Benutzername und Passwort oder ein Token pro Person, Sitzung per Cookie.
- SQLite bleibt (ein Serverprozess reicht). Migrationen und Backup vor Migration bleiben bestehen.
- Der Server liefert das gebaute Frontend aus.

### Phase 2: Frontend vom Wails-Binding lösen

- Schnittstelle für den Datenzugriff in den Angular-Services mit zwei Implementierungen: Wails-Bindings (lokal) und HTTP (Server).
- Einstellung für Server-URL und Anmeldeseite.
- Bilder per URL laden statt aus dem lokalen Dateisystem.
- Hash-basiertes Routing bleibt.

### Phase 3: UI für das Handy

- Responsives Layout mit Tailwind: Filter-Seitenleiste wird Drawer oder Bottom-Sheet, untere Navigationsleiste.
- Größere Touch-Ziele, Slider für die Verfügbarkeit touchtauglich machen.
- Fotos per Kamera oder Galerie statt Drag and Drop.
- Seite „Arten & Schema“ ist am Handy unbequem und kann dem Desktop vorbehalten bleiben.
- PWA-Manifest und Service Worker.
- Stil bleibt: neutrale `stone`-Töne, Grün (`green-700`) nur für Hauptaktionen.

### Phase 4: Betrieb

- Server einrichten (Docker oder systemd), HTTPS mit Caddy, dazu Domain oder Tailscale.
- Tägliche Backups von DB und Bildern auf einen zweiten Speicher.
- Updates des Servers per Skript.
- Sicherheit: HTTPS Pflicht, Anmeldung für alle Endpunkte, Begrenzung der Anmeldeversuche, Größenlimit für Uploads.

### Phase 5 (optional, später)

- Offline-Cache oder Capacitor-App für Android, falls die PWA nicht reicht.
- Der Auto-Updater (siehe [updates.md](updates.md)) betrifft dann nur noch die Desktop-App.

## Alternative bei Verzicht auf Server

Falls kein Server betrieben werden soll, bleibt nur ein Sync über Google Drive (`drive.appdata`) oder OneDrive mit lokaler DB auf jedem Gerät. Dafür nötig:

- UUIDs statt Integer-IDs, Änderungszeitstempel und Löschmarker (neue Migration).
- Sync-Ablauf mit Konfliktregeln und Versionsnummer des Schemas.
- OAuth-Anmeldung (Desktop über Browser mit lokalem Rückruf, Android über Google Sign-In).
- Offline-fähige lokale DB auf dem Handy (zum Beispiel Capacitor mit SQLite) und damit doppelte Fachlogik in TypeScript.

Dieser Weg ist deutlich aufwendiger als Phase 1 bis 4 und nur sinnvoll, wenn ein Server ausgeschlossen ist.
