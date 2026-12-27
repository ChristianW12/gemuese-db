# Etiketten

Aus den Einträgen lassen sich Etiketten auf A4 drucken, auf Etikettenbögen oder auf normalem Papier zum Ausschneiden. Dieses Dokument beschreibt Bedienung, Regeln und Entscheidungen. Tabellen stehen in [datenmodell.md](datenmodell.md), die Go-Methoden in [backend/fachpakete.md](backend/fachpakete.md), die Seiten in [frontend/seiten-und-komponenten.md](frontend/seiten-und-komponenten.md).

## Begriffe

- **Bogenformat:** Größe der Etiketten, Seitenränder (oben, unten, links, rechts), Abstände und optionale Schnittlinien auf einem A4-Blatt (hoch). Wie viele Etiketten auf das Blatt passen, wird daraus berechnet. Hochkant-Etiketten sind möglich. Mehrere Vorlagen können dasselbe Format nutzen.
- **Vorlage:** Legt fest, für welche Arten sie gilt und welche Felder in welcher Reihenfolge und Schrift auf dem Etikett stehen.
- **Standardvorlage:** Wird beim Drucken von Einträgen einer Art vorausgewählt.

## Ablauf

1. Unter **Etiketten → Bogenformate** ein passendes Format wählen oder anlegen. Drei Startformate sind vorhanden.
2. Unter **Etiketten → Neue Vorlage** die Arten und Felder festlegen. Die Vorschau zeigt sofort das Ergebnis.
3. Beim Eintrag auf **Etikett drucken** klicken oder unter **Etiketten → Etiketten drucken** mehrere Einträge zusammenstellen.
4. Anzahl und Startposition einstellen und **Drucken** wählen.

## Arten und Felder

- Eine Vorlage gilt für **alle Arten** oder für **ausgewählte Arten**.
- **Gleichnamige Spalten** verschiedener Arten (z. B. „Farbe“ bei Tomate und Kartoffel) erscheinen als ein Feld. Gespeichert werden die IDs aller verknüpften Spalten. Beim Drucken zählt die Spalte der Art des Eintrags.
- Spalten, die nicht jede gewählte Art hat, tragen einen Hinweis wie „nur bei Tomate“. Der Schalter **„Nur Felder, die alle gewählten Arten haben“** blendet sie aus der Auswahl aus.
- Der Schalter **„Ausblenden, wenn nicht vorhanden“** gilt pro Feld. Er greift, wenn die Art die Spalte nicht hat oder der Wert beim Eintrag leer ist:
  - an (Standard): Das Feld entfällt, die folgenden rücken nach oben.
  - aus: Die Zeile bleibt stehen und zeigt „–“.
- Name, Art, Verfügbarkeit und freier Text haben immer einen Wert und deshalb keinen Schalter.

### Cover-Bild und kleine Zusatzbilder

- Im Abschnitt **„Cover-Bild“** des Builders lässt sich das Cover links, rechts oder über dem Text anzeigen. Ohne Auswahl enthält das Etikett nur Text.
- Unter dem Cover lässt sich eine Reihe von **1 bis 5 kleinen Zusatzbildern** (Standard: 0 / aus, Größe 4 bis 30 mm, Standard 8 mm) aktivieren. Alle Bilder sind quadratisch und mittig zugeschnitten.
- Neben dem Text bleibt die Bildreihe innerhalb des Covers und der Innenhöhe; über dem Text innerhalb der Innenbreite und der halben Innenhöhe. Werden Cover oder kleine Bilder verkleinert, weist der Builder darauf hin.
- **„Ausblenden, wenn nicht vorhanden“** an: Ohne Cover nutzt der Text den vollen Platz. Aus: Der Platz bleibt frei.
- Welche Bilder in der kleinen Reihe stehen, wählt man beim Drucken pro Zeile aus den übrigen Bildern des Eintrags (Standard: erste weitere Bilder in Import-Reihenfolge). Das Cover steht nie zusätzlich in der kleinen Reihe.
- Der Druckdialog öffnet sich erst, wenn alle Bilder auf den Etiketten geladen sind (Vorschaubilder der Auswahl blockieren den Druck nicht).

### Wenn sich das Schema ändert

| Änderung | Wirkung auf Vorlagen |
|---|---|
| Spalte oder Auswahlwert umbenannt | Wirkt sofort, weil nur IDs gespeichert sind |
| Spalte gelöscht | Verknüpfung verschwindet. War es die letzte, markiert der Builder das Feld als nicht mehr vorhanden. Gedruckt wird es wie ein fehlender Wert. |
| Art gelöscht | Zuordnung verschwindet. War es die letzte, gilt die Vorlage für keine Art mehr („Keiner Art zugeordnet“), nicht plötzlich für alle. |
| Neue Art mit gleichnamiger Spalte | Bei Vorlagen für alle Arten ergänzt der Builder die Verknüpfung beim nächsten Öffnen. Sie gilt erst nach dem Speichern. |

## Drucken

- Etiketten werden fortlaufend Reihe für Reihe von links nach rechts angeordnet. Passt keine Reihe mehr, beginnt eine neue Seite.
- Auf einer Seite liegen nur Etiketten **derselben Vorlage**. Einträge derselben Vorlage werden in der Reihenfolge ihres ersten Vorkommens zusammengefasst; jede weitere Vorlage beginnt auf einer neuen Seite.
- Die Startposition gilt nur für die erste Seite (erste Vorlage). Weitere Vorlagen beginnen oben links.
- Die Vorlage wird pro Eintrag gewählt (bevorzugte Vorlage, sonst Standardvorlage der Art, sonst erste passende). Derselbe Eintrag kann mit verschiedenen Vorlagen mehrfach in der Liste stehen.
- Gedruckt wird über den Druckdialog des Systems (`window.print()`). Er kann auch als PDF speichern.
- Im Dialog **A4** und **100 % (Tatsächliche Größe)** wählen. „An Seite anpassen“ verschiebt das Raster.
- Viele Drucker können den äußeren Rand des Blatts nicht bedrucken. Schneidet der Drucker Inhalte ab, hilft ein größerer Innenabstand in der Vorlage.
- Höchstens 500 Etiketten pro Eintrag und 2.000 pro Druck.
- Passt der Inhalt nicht auf das Etikett, wird er unten abgeschnitten. Der Builder warnt vorher anhand einer Schätzung (inkl. Bild über dem Text).

**Geprüft** ist der Druck mit Edge als PDF (gleiche Technik wie WebView2 unter Windows): Seitenzahl, A4-Format, Hochkant-Etiketten, Vorlagentrennung und Startposition stimmen. Der Druck auf Papier unter Windows und Linux ist noch offen (siehe `TODOS.md`).

## Entscheidungen

- **Felder als sortierte Liste statt freier Positionen:** Nur so können Felder nachrücken, wenn ein Wert fehlt. Ein Drag-and-drop-Designer ist nicht vorgesehen.
- **Normale Tabellen statt JSON:** Fremdschlüssel mit `ON DELETE CASCADE` räumen Verweise auf gelöschte Spalten und Arten automatisch auf.
- **`applies_to_all` als eigenes Feld:** Eine leere Zuordnung bedeutet „keine Art“ und nicht „alle“.
- **Keine Werte in der Vorlage:** Die Inhalte kommen beim Drucken aus dem Eintrag und sind immer aktuell.
- **Eine Darstellung für Vorschau und Druck:** `LabelView` und `LabelSheets` rechnen in Millimetern. Am Bildschirm wird nur verkleinert.
- **Druckauswahl nicht in der Datenbank:** Einträge, Anzahl und Startposition bleiben bis zum Schließen der App erhalten.
- **Cover-Bild und kleine Bilder als Einstellung der Vorlage:** Sie stehen zusammen neben bzw. über dem Text, nicht zwischen den Zeilen.
- **Nicht enthalten:** Freie Platzierung, mehrere Bildreihen, eigene Bilder nur für Etiketten, dauerhaft gespeicherte Bildauswahl, QR-Codes, Rollendrucker, eigener PDF-Export, Import und Export von Vorlagen.
