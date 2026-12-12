# TODOS

Prioritäten: `PRIO1` = als Nächstes, `PRIO2` = danach, `PRIO3` = später oder optional.

## Offen

| Prio | Titel | Beschreibung |
| --- | --- | --- |
| PRIO1 | Aktuellen Stand testen & committen | App mit `wails3 dev` neu starten, Einträge, Bilder per Drag and Drop, Cover, Verwalten und Löschen durchgehen (Checkliste siehe Abschlussbericht), danach die Änderungen committen |
| PRIO1 | Updates: Release-Zugriff festlegen | Weg A (öffentliches Release-Repo, ohne Token) oder Weg B (privates Repo mit Token) wählen und Entscheidung in `docs/updates.md` eintragen |
| PRIO1 | Updates: Versionsnummer einbauen | Per `-ldflags "-X main.version=…"` setzen und in der Oberfläche anzeigen; ohne Tag gebaute Versionen heißen `dev` und suchen nicht nach Updates |
| PRIO1 | Updates: Release-Workflow anlegen | GitHub-Actions-Workflow `.github/workflows/release.yml` einrichten: bei Tag `v*` für Windows bauen, SHA-256-Prüfsumme erzeugen und als Release veröffentlichen |
| PRIO2 | Updates: Benutzer-Installation | Installation pro Benutzer einrichten (`%LOCALAPPDATA%\Programs\gemuese-db`), damit sich die App ohne Adminrechte ersetzen kann |
| PRIO2 | Updates: Auto-Updater umsetzen | Paket `internal/update/` bauen: beim Start neuestes Release prüfen, Hinweis „Version X verfügbar“ im Frontend anzeigen, nach Bestätigung herunterladen, Prüfsumme prüfen, ersetzen und neu starten (vorher entscheiden: selbst schreiben oder `go-selfupdate`) |
| PRIO2 | Updates: DB-Backup vor Migration | Backup der Datenbank vor jeder Migration anlegen (z. B. `gemuese.db.bak-v0.2.0`), alte Backups nach einer festen Anzahl löschen |
| PRIO2 | Weitere Eintragsfelder | Zusätzliche Felder festlegen (z. B. Menge, Einheit, Erntedatum, Lagerort) und per neuer Migration ergänzen |
| PRIO2 | Beziehung Sorte und Gattung | Entscheiden, ob eine Sorte auf ihre Gattung verweisen soll (`varieties.genus_id`) und ob `entries.genus_id` dann entfällt |
| PRIO2 | Daten-Export & -Import | Export und Import des kompletten Bestands (alle Datenbankdaten inkl. Sorten, Gattungen, Farben sowie alle zugehörigen Bilder, z. B. als ZIP-Archiv) direkt in der App ermöglichen, um den gepflegten Datenbestand einfach sichern, weitergeben und beim eigentlichen Nutzer einspielen zu können |
| PRIO3 | Etiketten: Druck-Prototyp | Festes Bogenformat mit fester Vorlage über den Druckdialog ausprobieren (CSS in `mm`) und Druckverhalten in Wails v3 unter Windows und Linux prüfen |
| PRIO3 | Etiketten: Datenmodell & Paket | Bogenformate und Vorlagen in der Datenbank speichern (Tabellen `sheet_formats` und `label_templates`) und neues Paket `internal/label/` anlegen |
| PRIO3 | Etiketten-Builder | Formular für Bogenformat, Felder, Reihenfolge und Schriftgröße mit Live-Vorschau; Anzahl pro Eintrag und Startposition auf dem Bogen einplanen (Drag-and-Drop-Designer erst später) |
| PRIO3 | Etiketten: Dokumentation | Doku zu Etiketten in `docs/etiketten.md` festhalten |
| PRIO3 | Windows-Startfenster prüfen | Kontrollieren, ob beim Start mit der hellen Hintergrundfarbe aus `main.go` nichts aufblitzt |
| PRIO3 | UI-Anpassungen: Kontextmenü | Eigenes Rechtsklick-Kontextmenü für echtes Desktop-App-Feeling einbauen (z. B. auf Eintragskarten zum Löschen, Bearbeiten oder für spätere Aktionen wie Etikett drucken), wiederverwendbar in `frontend/src/app/shared/` und leicht erweiterbar |

## Erledigt

| Titel | Beschreibung |
| --- | --- |
| Navigation | Header mit Navigation umgesetzt |
| Backend-Grundgerüst | Datenmodell, Migrationen und Go-Pakete `paths`, `database`, `catalog`, `image`, `entry` angelegt |
| Eintrags-CRUD | Einträge anlegen, anzeigen, bearbeiten und löschen umgesetzt |
| Bildverwaltung | Bilder per Drag and Drop, Cover-Foto und Aufräumen ungenutzter Bilder umgesetzt |
| Verwaltungsseite | Seite „Einträge verwalten“ mit Tabelle sowie Pflege von Sorten, Gattungen und Farben |
| Fuzzy-Suche | Fuzzy-Suche für Sorte, Gattung, Farbe und Eintragsliste eingebaut |

