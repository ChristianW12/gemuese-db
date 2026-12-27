# Gemüse-DB

Desktop-Anwendung zur Verwaltung des Bestands von selbst angebautem Obst und Gemüse. Jede Sorte bekommt einen Eintrag mit Bildern, Beschreibung und eigenen Eigenschaften, den man durchsuchen, filtern und als verfügbar oder nicht verfügbar markieren kann. Die App läuft lokal auf dem eigenen Rechner, ohne Konto und ohne Internetverbindung.

![Alle Einträge: Kartenübersicht mit Suche und Filtern](docs/screenshots/alle-eintraege.png)

## Aufbau

Die App besteht aus drei Bereichen, erreichbar über die Kopfleiste:

- **Alle Einträge:** Die Übersicht aller Einträge als Karten mit Cover-Foto. Mit Suche, Filtern und einem Schalter für die Verfügbarkeit. Ein Klick auf eine Karte öffnet die Detailansicht.
- **Neuer Eintrag:** Das Formular zum Anlegen und Bearbeiten eines Eintrags.
- **Arten & Schema:** Hier legst du fest, welche Obst- und Gemüse-Arten es gibt und welche Eigenschaften die Einträge jeder Art haben.

![Neuer Eintrag: Formular mit Art, Verfügbarkeit, Beschreibung und Bildern](docs/screenshots/neuer-eintrag.png)

## Was man damit machen kann

- Einträge mit Name, Art, Beschreibung und beliebig vielen Bildern anlegen, bearbeiten und löschen. Die Bilder lassen sich per Drag and Drop hineinziehen, eines davon ist das Cover.
- Festhalten, ob ein Eintrag verfügbar ist. Auf der Karte zeigt das ein grüner Haken oder ein rotes Kreuz.
- Pro Art eigene Eigenschaften definieren, z. B. Farbe oder Gattung, als Auswahl, Text, Zahl, Datum, Monate oder Ja/Nein.
- Den ganzen Bestand durchsuchen und nach Art und Eigenschaften filtern.

## Installation

### Windows (PowerShell)

Lädt das neueste Release herunter, prüft die SHA-256-Prüfsumme und installiert die App ohne Admin-Rechte nach `%LOCALAPPDATA%\Programs\Gemuese-DB` inklusive Startmenü-Verknüpfung:

```powershell
irm https://raw.githubusercontent.com/ChristianW12/gemuese-db/main/scripts/install.ps1 | iex
```

Optional zusätzlich mit Desktop-Verknüpfung:

```powershell
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/ChristianW12/gemuese-db/main/scripts/install.ps1))) -DesktopShortcut
```

### Linux (Bash)

Voraussetzung ist ein aktuelles 64-Bit-Linux (x86_64) mit `curl`, GTK4 und WebKitGTK 6.0. Ältere Distributionen ohne diese Pakete werden nicht unterstützt.

1. Bibliotheken installieren, falls sie noch fehlen:

   ```bash
   # Ubuntu/Debian
   sudo apt install libgtk-4-1 libwebkitgtk-6.0-4

   # Fedora
   sudo dnf install gtk4 webkitgtk6.0

   # Arch
   sudo pacman -S gtk4 webkitgtk-6.0
   ```

2. App installieren:

   ```bash
   curl -fsSL https://raw.githubusercontent.com/ChristianW12/gemuese-db/main/scripts/install.sh | bash
   ```

   Das Skript lädt das neueste Release herunter, prüft die SHA-256-Prüfsumme und installiert die App ohne Root-Rechte nach `~/.local/lib/gemuese-db` inklusive Eintrag im Anwendungsmenü. Fehlen Bibliotheken, bricht es ab und nennt die nötigen Pakete.

3. App über das Anwendungsmenü starten (Suche: „Gemüse-DB“).

### Manueller Download (Windows & Linux)

Die aktuellen Dateien stehen auch direkt in den [GitHub Releases](https://github.com/ChristianW12/gemuese-db/releases/latest) zum Download bereit. Unter Linux muss die Datei vor dem Start ausführbar gemacht werden:

```bash
chmod +x gemuese-db-linux-amd64
./gemuese-db-linux-amd64
```

## Dokumentation

Wie die App technisch aufgebaut ist und wie man sie weiterentwickelt, steht in [`docs/`](docs/):

- [Architektur](docs/architektur.md)
- [Datenmodell](docs/datenmodell.md)
- [Backend](docs/backend/struktur.md) und [Fachpakete](docs/backend/fachpakete.md)
- [Frontend: Struktur](docs/frontend/struktur-und-services.md) und [Seiten und Komponenten](docs/frontend/seiten-und-komponenten.md)
- [Geplante Auto-Updates](docs/updates.md)
