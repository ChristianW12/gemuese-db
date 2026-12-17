# Releases und Auto-Updater

Neue Versionen baut GitHub Actions. Die App prüft beim Start selbst, ob es eine neuere Version gibt (`internal/update`).

## Ablauf im Überblick

- Der Workflow `.github/workflows/release.yml` läuft bei jedem Push auf `main`.
- Zuerst liest er die Datei `VERSION`. Gibt es das Release `v<VERSION>` schon, endet der Lauf nach wenigen Sekunden. Es wird nichts gebaut.
- Bei einer neuen Version laufen zuerst die Go- und Frontend-Tests. Nur wenn sie bestehen, werden Windows (`.exe`) und Linux gebaut.
- Das Ergebnis ist ein GitHub Release mit beiden Programmen und der Datei `checksums.sha256`. Es bleiben nur die letzten zwei Releases erhalten. Git-Tags bleiben bestehen.
- Der Updater lädt immer das komplette neue Programm herunter und prüft die Prüfsumme. Einen Delta-Patch gibt es nicht.

## Voraussetzungen

- Das Repository ist öffentlich, sonst findet der Updater keine Releases (die GitHub-API wird ohne Anmeldung abgefragt).
- Die Release-Datei heißt `gemuese-db-windows-amd64.exe` bzw. `gemuese-db-linux-amd64`. Die Namen sind in `internal/update/release.go` (`assetName`) festgelegt und dürfen im Workflow nicht abweichen.
- Lokale Builds haben die Version `dev` und aktualisieren sich nie.

## Neue Version veröffentlichen

1. Trage in `VERSION` die neue Nummer ein, ohne `v`:
   - Fehlerbehebung: `0.1.0` auf `0.1.1`
   - Neue Funktion: `0.1.1` auf `0.2.0`
   - Großer Umbau: `0.2.0` auf `1.0.0`
   Jede Nummer muss höher sein als die vorherige, sonst gilt sie nicht als Update.
2. Committen und auf `main` pushen:
   ```
   git add VERSION
   git commit -m "chore: bump version to 0.1.1"
   git push origin main
   ```
3. Unter GitHub im Tab Actions läuft der Workflow „Release“. Danach erscheint das Release unter „Releases“.

Die Version in den Windows-Dateieigenschaften setzt der Workflow selbst aus `VERSION`. `build/windows/info.json` und `build/config.yml` musst du dafür nicht anfassen.

Normale Änderungen ohne neue Version einfach pushen. Sie lösen keinen Build aus.

## Ersten Lauf prüfen

- **Windows:** `.exe` herunterladen und starten. Die Datei ist nicht signiert, SmartScreen zeigt „Unbekannter Herausgeber“. Mit „Weitere Informationen“ und „Trotzdem ausführen“ startet sie.
- **Linux:** Datei herunterladen, mit `chmod +x gemuese-db-linux-amd64` ausführbar machen und starten. Es müssen GTK4 und WebKitGTK 6.0 installiert sein (Ubuntu/Debian: `libwebkitgtk-6.0-4`). Gebaut wird auf dem aktuellen Ubuntu, auf älteren Distributionen ohne diese Pakete läuft das Programm nicht.
- **Updater:** Installiere v0.1.0, veröffentliche `0.1.1` und starte die alte Version. Sie sollte das Update anbieten.

## Einstellungen auf GitHub

- Der Workflow fordert `contents: write` selbst an. Eine Umstellung unter Settings, Actions, General, Workflow permissions ist nicht nötig.
- Bei öffentlichen Repos sind Actions-Minuten für Standard-Runner nicht begrenzt. Artefakte der Builds werden nach einem Tag gelöscht.

## Alternative: getrenntes Release-Repo

Soll der Code wieder privat werden, muss ein zweites, öffentliches Repo die Releases aufnehmen:

- Im Workflow bei den `gh release`-Befehlen `--repo <owner>/<release-repo>` ergänzen und `GH_TOKEN` auf ein Secret `RELEASE_REPO_TOKEN` setzen (Token mit Schreibrecht auf das Release-Repo).
- In `internal/update/service.go` die Konstante `repo` anpassen.
