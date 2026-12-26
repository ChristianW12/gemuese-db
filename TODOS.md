# TODOS

Prioritäten: `PRIO1` = als Nächstes, `PRIO2` = danach, `PRIO3` = später oder optional.

## Offen

| Prio | Titel | Beschreibung |
| --- | --- | --- |
| PRIO2 | Updates: Benutzer-Installation | Installation pro Benutzer einrichten (`%LOCALAPPDATA%\Programs\gemuese-db`), damit sich die App ohne Adminrechte ersetzen kann |
| PRIO2 | Updates: Hinweis bei zu neuer Datenbank | Ist die Datenbank neuer als die App, beendet sich die App bisher nur mit einem Log-Eintrag; stattdessen einen sichtbaren Hinweis („Bitte die App aktualisieren“) anzeigen |
| PRIO2 | Daten-Export & -Import | Export und Import des kompletten Bestands (alle Datenbankdaten inkl. Arten, Spalten und Auswahlwerten sowie alle zugehörigen Bilder, z. B. als ZIP-Archiv) direkt in der App ermöglichen, um den gepflegten Datenbestand einfach sichern, weitergeben und beim eigentlichen Nutzer einspielen zu können |
| PRIO3 | Etiketten: Testdruck auf Papier unter Windows und Linux | Druckdialog in der Desktop-App öffnen (WebView2 und WebKitGTK), mit 100 % auf normalem Papier drucken und nachmessen, danach auf einem Etikettenbogen testen |
| PRIO3 | Windows-Startfenster prüfen | Kontrollieren, ob beim Start mit der hellen Hintergrundfarbe aus `main.go` nichts aufblitzt |
| PRIO3 | UI-Anpassungen: Kontextmenü | Eigenes Rechtsklick-Kontextmenü für echtes Desktop-App-Feeling einbauen (z. B. auf Eintragskarten zum Löschen, Bearbeiten oder für spätere Aktionen wie Etikett drucken), wiederverwendbar in `frontend/src/app/shared/` und leicht erweiterbar |
| PRIO3 | Backend-Caching für Startseite (`entry.List`) | Ergebnis von `entry.Service.List` im Backend im Speicher cachen (mit `sync.RWMutex`), damit beim Zurückkehren auf die Startseite nicht jedes Mal neu aus SQLite gelesen wird; Cache bei Schreibzugriffen in `entry.Service` (`Create`, `Update`, `Delete`) und bei Schema-Änderungen in `schema.Service` invalidieren |


- Etiketten müssen nicht ganzes Blatt ausfüllen
- Es soll auch Hochkant gehen
- weiteres Feld bei Art und Schema für Datum ändern (nur Monat), Erweitern für Zeitspanne (Start und Ende) kein Slider sondern zwei Felder für Start und Ende (weil Start kann im Vorjahr liegen und Ende im Folgejahr)
- weitere Werte speichern wie bei Gattung und auswählbar machen

Kannst du bitte einmal für folgendes ein Plan erstellen und ihn unter den Regeln im project root ablegen.  Es muss nicht so sein, dass die Etiketten das ganze Blatt einnehmen, es kann ein wenig Platz an den Seiten wie bisher gelassen werden, aber die Etiketten sollen dann einfach auf dem Blatt nach einander angeordnet werden. Wenn eins nicht mehr weiter auf die Reihe passt, weil es dann über die Seite hinweg gehen würde fängst du eine neue Seite an. Dementsprechend können auch hochkant Etiketten erstellt werden. Deswegen soll für den Fall, dass jemand etwas drucken möchte, nur die Etiketten von der selben Vorlage auf einer Seite akzeptiert werden. Heißt sobald jemand ein weiteres Etiketten drucken möchte, soll dafür eine neue Seite genommen werden. 
