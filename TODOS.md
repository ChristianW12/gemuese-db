# TODOS

Prioritäten: `PRIO1` = als Nächstes, `PRIO2` = danach, `PRIO3` = später oder optional.

## Offen

| Prio | Titel | Beschreibung |
| --- | --- | --- |
| PRIO2 | Updates: Benutzer-Installation | Installation pro Benutzer einrichten (`%LOCALAPPDATA%\Programs\gemuese-db`), damit sich die App ohne Adminrechte ersetzen kann |
| PRIO2 | Updates: Hinweis bei zu neuer Datenbank | Ist die Datenbank neuer als die App, beendet sich die App bisher nur mit einem Log-Eintrag; stattdessen einen sichtbaren Hinweis („Bitte die App aktualisieren“) anzeigen |
| PRIO2 | Daten-Export & -Import | Export und Import des kompletten Bestands (alle Datenbankdaten inkl. Arten, Spalten und Auswahlwerten sowie alle zugehörigen Bilder, z. B. als ZIP-Archiv) direkt in der App ermöglichen, um den gepflegten Datenbestand einfach sichern, weitergeben und beim eigentlichen Nutzer einspielen zu können |
| PRIO3 | Etiketten: Druck-Prototyp | Festes Bogenformat mit fester Vorlage über den Druckdialog ausprobieren (CSS in `mm`) und Druckverhalten in Wails v3 unter Windows und Linux prüfen |
| PRIO3 | Etiketten: Datenmodell & Paket | Bogenformate und Vorlagen in der Datenbank speichern (Tabellen `sheet_formats` und `label_templates`) und neues Paket `internal/label/` anlegen |
| PRIO3 | Etiketten-Builder | Formular für Bogenformat, Felder, Reihenfolge und Schriftgröße mit Live-Vorschau; Anzahl pro Eintrag und Startposition auf dem Bogen einplanen (Drag-and-Drop-Designer erst später) |
| PRIO3 | Etiketten: Dokumentation | Doku zu Etiketten in `docs/etiketten.md` festhalten |
| PRIO3 | Windows-Startfenster prüfen | Kontrollieren, ob beim Start mit der hellen Hintergrundfarbe aus `main.go` nichts aufblitzt |
| PRIO3 | UI-Anpassungen: Kontextmenü | Eigenes Rechtsklick-Kontextmenü für echtes Desktop-App-Feeling einbauen (z. B. auf Eintragskarten zum Löschen, Bearbeiten oder für spätere Aktionen wie Etikett drucken), wiederverwendbar in `frontend/src/app/shared/` und leicht erweiterbar |
| PRIO3 | Backend-Caching für Startseite (`entry.List`) | Ergebnis von `entry.Service.List` im Backend im Speicher cachen (mit `sync.RWMutex`), damit beim Zurückkehren auf die Startseite nicht jedes Mal neu aus SQLite gelesen wird; Cache bei Schreibzugriffen in `entry.Service` (`Create`, `Update`, `Delete`) und bei Schema-Änderungen in `schema.Service` invalidieren |

