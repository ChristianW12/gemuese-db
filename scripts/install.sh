#!/usr/bin/env bash
set -euo pipefail

REPO='ChristianW12/gemuese-db'
ASSET='gemuese-db-linux-amd64'
SUMS='checksums.sha256'

INSTALL_DIR="$HOME/.local/lib/gemuese-db"
EXE="$INSTALL_DIR/gemuese-db"
ICON="$INSTALL_DIR/gemuese-db.png"
MENU_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"

step() { printf '\033[32m==> %s\033[0m\n' "$1"; }
die() { printf '\033[31mFehler: %s\033[0m\n' "$1" >&2; exit 1; }

[ "$(uname -s)-$(uname -m)" = 'Linux-x86_64' ] || die 'Dieses Programm gibt es nur für 64-Bit-Linux (x86_64).'
command -v curl >/dev/null || die 'curl fehlt. Bitte installieren.'
command -v sha256sum >/dev/null || die 'sha256sum fehlt (Paket coreutils).'

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP" "$EXE.new"' EXIT

step 'Suche die neueste Version ...'
curl -fsSL "https://api.github.com/repos/$REPO/releases/latest" -o "$TMP/release.json" \
    || die 'Keine Verbindung zu GitHub oder noch kein Release vorhanden.'
TAG="$(grep -m1 -o '"tag_name": *"[^"]*"' "$TMP/release.json" | awk -F'"' 'NR == 1 { print $4 }' || true)"
[ -n "$TAG" ] || die 'Keine Version in der Antwort von GitHub gefunden.'
echo "Version: $TAG"

step 'Lade herunter ...'
BASE="https://github.com/$REPO/releases/download/$TAG"
curl -fsSL "$BASE/$ASSET" -o "$TMP/$ASSET" || die 'Das Programm konnte nicht geladen werden.'
curl -fsSL "$BASE/$SUMS" -o "$TMP/$SUMS" || die 'Die Prüfsummen konnten nicht geladen werden.'
curl -fsSL "https://raw.githubusercontent.com/$REPO/main/build/appicon.png" -o "$TMP/icon.png" || rm -f "$TMP/icon.png"

step 'Prüfe die Prüfsumme ...'
EXPECTED="$(awk -v f="$ASSET" '{ sub(/\r$/, "", $2); sub(/^\*/, "", $2); if ($2 == f) { print $1; exit } }' "$TMP/$SUMS")"
[ -n "$EXPECTED" ] || die "In $SUMS steht kein Eintrag für $ASSET."
[ "$EXPECTED" = "$(sha256sum "$TMP/$ASSET" | cut -d' ' -f1)" ] \
    || die 'Die Prüfsumme stimmt nicht. Die Datei wurde nicht installiert.'

step "Installiere nach $INSTALL_DIR ..."
mkdir -p "$INSTALL_DIR" "$MENU_DIR"
install -m 0755 "$TMP/$ASSET" "$EXE.new"

# Check the new file before it replaces a working installation.
# Force C locale so ldd always prints English "not found" messages.
LDD_OUT="$(LC_ALL=C ldd "$EXE.new" 2>&1 || true)"
MISSING_LIBS="$(printf '%s\n' "$LDD_OUT" | awk '/=> not found/ { print $1 }')"
MISSING_VERSIONS="$(printf '%s\n' "$LDD_OUT" | awk '/version .* not found/ { print }')"
if [ -n "$MISSING_LIBS" ] || [ -n "$MISSING_VERSIONS" ]; then
    if [ -n "$MISSING_LIBS" ]; then
        echo
        echo 'Es fehlen Bibliotheken, ohne die das Programm nicht startet:' >&2
        printf '%s\n' "$MISSING_LIBS" | sed 's/^/  /' >&2
        echo 'Benötigt werden GTK4 und WebKitGTK 6.0, zum Beispiel:' >&2
        echo '  Ubuntu/Debian: sudo apt install libgtk-4-1 libwebkitgtk-6.0-4' >&2
        echo '  Fedora:        sudo dnf install gtk4 webkitgtk6.0' >&2
        echo '  Arch:          sudo pacman -S gtk4 webkitgtk-6.0' >&2
    fi
    if [ -n "$MISSING_VERSIONS" ]; then
        echo
        echo 'Systembibliotheken sind zu alt, das Programm startet auf dieser Linux-Version nicht:' >&2
        printf '%s\n' "$MISSING_VERSIONS" | sed 's/^/  /' >&2
    fi
    echo >&2
    echo 'Es wurde nichts installiert oder ersetzt.' >&2
    if [ -n "$MISSING_LIBS" ]; then
        echo 'Installiere die Pakete und starte dieses Skript danach erneut.' >&2
    fi
    exit 1
fi

mv -f "$EXE.new" "$EXE"
[ ! -f "$TMP/icon.png" ] || install -m 0644 "$TMP/icon.png" "$ICON"

cat > "$MENU_DIR/gemuese-db.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Gemüse-DB
Comment=Bestand von selbst angebautem Obst und Gemüse verwalten
Exec="$EXE"
Icon=$ICON
Terminal=false
Categories=Utility;
StartupWMClass=gemuese-db
EOF
update-desktop-database "$MENU_DIR" 2>/dev/null || true

echo
printf '\033[32mFertig. Gemüse-DB %s ist installiert.\033[0m\n' "$TAG"
echo 'Starten über das Anwendungsmenü (Suche: Gemüse-DB).'
