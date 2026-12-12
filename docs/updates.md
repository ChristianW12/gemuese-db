# Updates

Die App aktualisiert sich selbst. Die Nutzerin oder der Nutzer muss sie nicht bei jeder neuen Version manuell herunterladen.

## Grundprinzip

Die App lädt **fertig gebaute Versionen** aus GitHub Releases herunter, keinen Quellcode vom `main`-Branch.

**Warum nicht direkt von `main`?**
- Auf `main` liegt nur Quellcode. Um daraus eine App zu bauen, bräuchte der Zielrechner Go, Node.js, npm und Wails.
- Jeder halbfertige Commit würde sofort ausgeliefert.

Mit einem Tag entscheidest du bewusst, wann eine Version fertig ist.

## Ablauf

```
git tag v0.3.0 && git push --tags
        │
        ▼
GitHub Actions baut die App und erstellt ein GitHub Release
        │
        ▼
Die App prüft beim Start, ob es ein neueres Release gibt
        │
        ▼
Die App lädt die neue Version, prüft sie, ersetzt sich selbst und startet neu
```

## Bausteine

### 1. Versionsnummer

- Versionen folgen SemVer, z. B. `v0.3.0`.
- Die Version wird beim Bauen in die Binary geschrieben:

  ```bash
  go build -ldflags "-X main.version=v0.3.0"
  ```

- Die App zeigt ihre Version an, z. B. in den Einstellungen.
- Ohne Tag gebaute Versionen tragen die Version `dev` und suchen nicht nach Updates.

### 2. Release-Build mit GitHub Actions

Ein Workflow unter `.github/workflows/release.yml` startet bei jedem Tag `v*` und

1. baut die App für Windows (bei Bedarf auch für Linux),
2. erzeugt für jede Datei eine SHA-256-Prüfsumme,
3. lädt App und Prüfsummen als Dateien in ein GitHub Release hoch.

### 3. Updater in der App

Der Updater ist ein eigenes Paket `internal/update/` nach dem Muster aus [architektur.md](architektur.md). Sein Service wird bei Wails registriert, damit das Frontend Updates anzeigen und starten kann.

| Schritt | Beschreibung |
|---|---|
| Prüfen | Beim Start das neueste Release über die GitHub-API abfragen und mit der eigenen Version vergleichen |
| Anzeigen | Ist es neuer, zeigt das Frontend einen Hinweis: „Version 0.3.0 verfügbar – jetzt aktualisieren“ |
| Herunterladen | Erst nach Bestätigung die neue Version herunterladen |
| Prüfen | Die SHA-256-Prüfsumme vergleichen. Bei Abweichung abbrechen. |
| Ersetzen | Laufende `.exe` umbenennen, neue Datei an ihren Platz legen |
| Neustart | Neue Version starten, alte App beenden. Die umbenannte alte Datei beim nächsten Start löschen. |

**Regeln:**
- Updates werden **nie ungefragt** installiert, sondern immer erst nach Bestätigung.
- Fehlt die Internetverbindung oder schlägt die Prüfung fehl, läuft die App normal weiter.
- Hintergrund zum Ersetzen: Unter Windows lässt sich eine laufende `.exe` nicht überschreiben, aber umbenennen.

**Umsetzung:** Entweder selbst geschrieben (`net/http`, `crypto/sha256`, Dateioperationen) oder mit einer Bibliothek wie `github.com/creativeprojects/go-selfupdate`. Eine Bibliothek ist eine neue Abhängigkeit und muss vorher abgestimmt werden.

## Zugriff auf die Releases

Das Repository `gemuese-db` ist privat. Grundsätzlich gilt: **Ein Token in der App ist nicht geheim.** Er lässt sich aus der Binary oder der Konfiguration auslesen.

### Weg A: Öffentliches Release-Repo (empfohlen)

- Der Code bleibt im privaten Repo `gemuese-db`.
- Die Action veröffentlicht die fertigen Dateien in einem zweiten, öffentlichen Repo, z. B. `gemuese-db-releases`, das nur Releases enthält.
- Die App braucht **keinen Token**. Es gibt nichts, das ablaufen oder durchsickern kann.
- Nachteil: Wer das Repo findet, kann die App herunterladen. Der Quellcode bleibt privat.
- Die Action braucht zum Veröffentlichen einen Token mit Schreibrecht auf das Release-Repo. Er liegt nur als Secret in GitHub Actions, nie in der App.

### Weg B: Privates Repo mit Token

- Ein **Fine-grained Personal Access Token**, beschränkt auf das Repo `gemuese-db` mit der Berechtigung **Contents: Read-only**.
- Der Token wird **nicht** in die Binary eingebaut. Er wird einmalig in den Einstellungen eingegeben und im Windows-Anmeldeinformationsspeicher abgelegt.
- Risiko: Wer den Token erhält, kann den Quellcode lesen, aber nichts ändern.
- Nachteil: Fine-grained Tokens laufen ab. Danach funktionieren Updates erst wieder, wenn ein neuer Token eingetragen ist. Die App sollte einen abgelaufenen Token verständlich melden.

**Entscheidung:** offen

## Installation

Programme unter `C:\Program Files` lassen sich ohne Adminrechte nicht ersetzen. Jedes Update würde dann eine Windows-Rückfrage auslösen oder fehlschlagen.

Die App wird daher **pro Benutzer** installiert:

```
%LOCALAPPDATA%\Programs\gemuese-db\gemuese-db.exe
```

Möglich ist das über den Wails-Installer (NSIS), eingestellt auf Installation pro Benutzer, oder als einzelne `.exe` ohne Installer.

Programm und Daten liegen getrennt. Die Daten bleiben in `%LOCALAPPDATA%\gemuese-db\` (siehe [datenmodell.md](datenmodell.md)) und werden bei einem Update nicht angefasst.

## Datenbank bei Updates

Neue Versionen können das Schema ändern. Das erledigen die Migrationen aus [architektur.md](architektur.md). Zusätzlich gilt:

- **Backup vor jeder Migration (umgesetzt):** Bevor neue Migrationen laufen, sichert die App die Datenbank per `VACUUM INTO` nach `%LOCALAPPDATA%\gemuese-db\backups\gemuese.db.bak-v<Schema-Version>-<Zeitstempel>`. Die zehn neuesten Backups bleiben erhalten. Schlägt das Backup fehl, startet die App nicht und migriert nichts. Details und Wiederherstellung in [backend/struktur.md](backend/struktur.md).
- **Keine Downgrades (teilweise umgesetzt):** Ist die Schema-Version der Datenbank höher, als die App kennt, öffnet die App sie nicht. Bisher beendet sie sich dann nur mit einem Log-Eintrag; ein sichtbarer Hinweis für den Nutzer fehlt noch.

## Signierung

Ohne Code-Signing-Zertifikat warnt Windows SmartScreen bei der **ersten** Installation. Für eine private App ist das vertretbar: einmal „Trotzdem ausführen“ wählen. Bei Updates, die die App selbst herunterlädt, tritt die Warnung normalerweise nicht auf.

## Umsetzungsreihenfolge

1. Versionsnummer per `-ldflags` einbauen und in der App anzeigen
2. GitHub-Actions-Workflow, der bei einem Tag ein Release erstellt
3. Installation pro Benutzer einrichten
4. `internal/update/`: neuestes Release prüfen, Hinweis im Frontend anzeigen
5. Herunterladen, Prüfsumme prüfen, ersetzen, neu starten
6. Backup vor Migrationen (erledigt) und Schutz vor Downgrades (fehlt nur noch der sichtbare Hinweis)

Schritt 1 bis 3 lohnen sich früh, damit die App von Anfang an über Releases verteilt wird.

## Offen

- Weg A oder Weg B für den Zugriff auf die Releases
- Eigene Umsetzung des Updaters oder Bibliothek
- Wie oft nach Updates gesucht wird: nur beim Start oder zusätzlich regelmäßig während die App läuft
- Ob auch Linux-Versionen gebaut und aktualisiert werden
