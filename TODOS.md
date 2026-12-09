# TODOS

Format: `[PRIO1]` = als Nächstes, `[PRIO2]` = danach, `[PRIO3]` = später oder optional.

## Offen

- [ ] [PRIO1] Aktuellen Stand manuell testen und committen: App mit `wails3 dev` neu starten, Einträge, Bilder per Drag and Drop, Cover, Verwalten und Löschen durchgehen (Checkliste siehe Abschlussbericht), danach die Änderungen committen
- [ ] [PRIO1] Updates: Zugriff auf die Releases festlegen: Weg A (öffentliches Release-Repo, ohne Token) oder Weg B (privates Repo mit Token), Entscheidung in `docs/updates.md` eintragen
- [ ] [PRIO1] Updates: Versionsnummer in die App einbauen: per `-ldflags "-X main.version=…"` setzen und in der Oberfläche anzeigen. Ohne Tag gebaute Versionen heißen `dev` und suchen nicht nach Updates
- [ ] [PRIO1] Updates: GitHub-Actions-Workflow `.github/workflows/release.yml` anlegen: bei einem Tag `v*` die App für Windows bauen, SHA-256-Prüfsumme erzeugen und als Release veröffentlichen
- [ ] [PRIO2] Updates: Installation pro Benutzer einrichten (`%LOCALAPPDATA%\Programs\gemuese-db`), damit sich die App ohne Adminrechte ersetzen kann
- [ ] [PRIO2] Updates: Paket `internal/update/` bauen: beim Start das neueste Release prüfen, Hinweis „Version X verfügbar“ im Frontend anzeigen, nach Bestätigung herunterladen, Prüfsumme prüfen, ersetzen und neu starten. Vorher entscheiden: selbst schreiben oder Bibliothek `go-selfupdate`
- [ ] [PRIO2] Updates: Backup der Datenbank vor jeder Migration anlegen (z. B. `gemuese.db.bak-v0.2.0`), alte Backups nach einer festen Anzahl löschen
- [ ] [PRIO2] Weitere Felder für Einträge festlegen (z. B. Menge, Einheit, Erntedatum, Lagerort) und per neuer Migration ergänzen
- [ ] [PRIO2] Entscheiden, ob eine Sorte auf ihre Gattung verweisen soll (`varieties.genus_id`) und ob `entries.genus_id` dann entfällt
- [ ] [PRIO3] Etiketten drucken: erst ein festes Bogenformat mit fester Vorlage über den Druckdialog ausprobieren (CSS in `mm`), dabei prüfen, wie gut Drucken in Wails v3 unter Windows und Linux funktioniert
- [ ] [PRIO3] Etiketten: Bogenformate und Vorlagen in der Datenbank speichern (Tabellen `sheet_formats` und `label_templates`) und neues Paket `internal/label/` anlegen
- [ ] [PRIO3] Etiketten-Builder: Nutzer wählt Bogenformat, Felder, Reihenfolge und Schriftgröße per Formular, mit Live-Vorschau. Anzahl pro Eintrag und Startposition auf dem Bogen einplanen. Ein freier Drag-and-Drop-Designer wäre ein späterer Ausbau
- [ ] [PRIO3] Doku zu Etiketten in `docs/etiketten.md` festhalten
- [ ] [PRIO3] Windows-Fenster beim Start prüfen: Hintergrundfarbe in `main.go` ist auf das helle Seitengrau gesetzt, kontrollieren, ob beim Start nichts aufblitzt

## Erledigt

- [x] Header mit Navigation
- [x] Datenmodell, Migrationen und Go-Pakete `paths`, `database`, `catalog`, `image`, `entry`
- [x] Einträge anlegen, anzeigen, bearbeiten und löschen
- [x] Bilder per Drag and Drop, Cover-Foto, Aufräumen ungenutzter Bilder
- [x] Seite „Einträge verwalten“ mit Tabelle und Pflege von Sorten, Gattungen und Farben
- [x] Fuzzy-Suche für Sorte, Gattung und Farbe sowie für die Eintragsliste
