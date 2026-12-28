# TODOS

Prioritäten: `PRIO1` = als Nächstes, `PRIO2` = danach, `PRIO3` = später oder optional.

## Offen

| Prio | Titel | Beschreibung |
| --- | --- | --- |
| PRIO2 | Updates: Benutzer-Installation | Installation pro Benutzer einrichten (`%LOCALAPPDATA%\Programs\gemuese-db`), damit sich die App ohne Adminrechte ersetzen kann |
| PRIO2 | Daten-Export & -Import | Export und Import des kompletten Bestands (alle Datenbankdaten inkl. Arten, Spalten und Auswahlwerten sowie alle zugehörigen Bilder, z. B. als ZIP-Archiv) direkt in der App ermöglichen, um den gepflegten Datenbestand einfach sichern, weitergeben und beim eigentlichen Nutzer einspielen zu können |
| PRIO3 | Etiketten: Testdruck auf Papier unter Windows und Linux | Druckdialog in der Desktop-App öffnen (WebView2 und WebKitGTK), mit 100 % auf normalem Papier drucken und nachmessen, danach auf einem Etikettenbogen testen |
| PRIO3 | Windows-Startfenster prüfen | Kontrollieren, ob beim Start mit der hellen Hintergrundfarbe aus `main.go` nichts aufblitzt |
| PRIO3 | UI-Anpassungen: Kontextmenü erweitern | Das wiederverwendbare `PopupMenu` in `frontend/src/app/shared/popup-menu/` bietet auf Eintragskarten bereits „Öffnen“, „Bearbeiten“ und „Etikett drucken“; optional noch „Löschen“ (mit Bestätigungsdialog) ergänzen |
| PRIO3 | Backend-Caching für Startseite (`entry.List`) | Ergebnis von `entry.Service.List` im Backend im Speicher cachen (mit `sync.RWMutex`), damit beim Zurückkehren auf die Startseite nicht jedes Mal neu aus SQLite gelesen wird; Cache bei Schreibzugriffen in `entry.Service` (`Create`, `Update`, `Delete`) und bei Schema-Änderungen in `schema.Service` invalidieren |
| PRIO3 | CI: GitHub Actions und Node.js aktualisieren | In `.github/workflows/release.yml` die Actions `checkout`, `setup-go`, `setup-node`, `upload-artifact` und `download-artifact` auf Hauptversionen für Node.js 24 heben, weil GitHub vor dem veralteten Node.js 20 warnt; dabei `node-version` von `22` anheben (Support endet im April 2027). Vorher die Release Notes prüfen, vor allem bei den Artifact-Actions. Am besten vor dem nächsten Release erledigen, weil Tests und Builds nur bei einer neuen Version laufen |


