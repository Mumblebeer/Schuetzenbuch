# Schützenbuch

Schießbuch für Sportschützen als Web-App für iPhone, iPad und Mac.

- **Waffen** mit Assistent (Katalog oder manuell, Plattform, Angaben, Fotos, Optik, Licht, Pflegeprofil), Schusszähler, Pflege- und Verschleißteilen mit Prognose, Wartungsjournal und Zuverlässigkeit
- **Ausstattung & Teilekiste**: Optiken, Waffenlichter, Baugruppen und Magazine mit eigenem Schusszähler, Batterie-Erinnerung, Einschießdaten, Ab- und Anbauen
- **Training**: Termine mit Störungen, Magazinen und Kosten, Timer-Import aus der Drills-App, Trefferbilder mit Foto, MOA und mrad, Jahresnachweis
- **Leistung**: Timer-Läufe mit gleichem Drill-Namen und gleicher Waffe werden verglichen. Bestzeit, Ø der letzten Läufe, Trend, erster Schuss, Splits, Streuung, Verlauf als Diagramm und eigene Zielzeit. Läufe lassen sich im Termin benennen und einer Waffe zuordnen, beim Import gilt ein Drill-Name für alle Läufe. Eine neue Bestzeit meldet die App direkt nach dem Speichern.
- **Lager & Wiederladen**: Munition und Komponenten mit Kosten pro Schuss, Ladungen mit Quelle, Chargen, Chrono mit Power Factor, Hülsen-Chargen
- **Optik-Katalog**: rund 420 Optiken mit Datenblatt (Gewicht, Maße, Batterie, Anzugsmoment, Quelle). Rotpunkt, Holo, Prismen, LPVO, Zielfernrohre, Vergrößerer, alle erfassten Vector-Optics-Modelle, alle aktuellen Osight-Rotpunktvisiere und die Tageslicht-Zielfernrohre von Arken, Discovery und DNT (TheOne), mit eigener Liste für Langwaffen und für Kurzwaffen, Suche und Filter. Nur Herstellerangaben, Stand 11.12.2026; die Zuordnung Kurz-/Langwaffe ist eine Einordnung nach Bauform. Erreichbar über Einstellungen und über „Katalog“ beim Anlegen einer Optik.
- **Waffen-Katalog**: 117 Modelle mit Varianten, davon 111 Kurzwaffen, von Walther, CZ, Glock, SIG Sauer, Tanfoglio, Laugo Arms (Alien), STP (Prommersberger), BUL Armory, Staccato, Heckler & Koch, Schmeisser AR15-9 und Bergara: Kaliber, Lauflänge, Gewicht, Kapazität, Optik-Schnittstelle mit Adapterplatten. Beim Anlegen einer Waffe wählbar, „Manuell anlegen“ bleibt immer möglich. Der Optik-Katalog zeigt dann je Optik, ob sie direkt, mit Adapterplatte oder mit Ringen und Montage passt. Werte laut Hersteller oder genannter Händlerseite mit Quelle, Stand 12.12.2026.
- **Rückstoß (Näherung)** bei Ladung und Chrono: freier Rückstoß nach der SAAMI-Formel aus Geschossgewicht, Pulvermenge, v0 und Waffengewicht inklusive Optik. Kein Ladungsvorschlag.
- **Suche über alles**: Lupe oben in jedem Bereich und Suchfeld auf der Übersicht. Findet Waffen, Ausstattung, Munition, Komponenten, Ladungen, Termine, Drills, Chrono, Trefferbilder und Einträge aus beiden Katalogen, auch Seriennummern und Datumsangaben.
- **Bedienung wie unter iOS**: Ansichten und Kataloge lassen sich nach unten wegwischen. Formulare federn nur zurück, damit keine Eingabe verloren geht.
- **Auswertung, Verlauf, Fotos** und eine **Versicherungsliste als PDF**

Alle Daten bleiben auf dem jeweiligen Gerät. Dieses Repository enthält nur den Code der App, keine Daten.

## Veröffentlichen mit GitHub Pages

1. Alle Dateien dieses Ordners (inklusive der Ordner `icons` und `vendor`) in ein öffentliches Repository hochladen.
2. Im Repository: **Settings → Pages → Source: Deploy from a branch → Branch: main, Ordner: / (root) → Save**.
3. Nach ein bis zwei Minuten ist die App unter `https://BENUTZERNAME.github.io/REPOSITORY/` erreichbar.

## Auf dem iPhone installieren

1. Die Adresse in **Safari** öffnen.
2. **Teilen → Zum Home-Bildschirm → Hinzufügen**.
3. Ab jetzt nur noch über das Icon starten. Die App läuft auch ohne Internet.

Wichtig: Safari und die installierte App haben getrennte Speicher. Daten immer in der installierten App eintragen.

## Sync zwischen iPhone, iPad und Mac

- **Sichern:** Zahnrad → „In iCloud Drive sichern“ → „In Dateien sichern“ → iCloud Drive → `Schuetzenbuch-Sync.json` ersetzen.
- **Laden:** Zahnrad → „Aus iCloud Drive laden“ → `Schuetzenbuch-Sync.json` wählen.
- Laden führt zusammen: Pro Eintrag gewinnt die neuere Änderung, Löschungen werden mit übertragen.
- Fotos können in den Einstellungen vom Sync ausgenommen werden, damit die Datei klein bleibt.

## Updates

Neue Versionen einfach als Dateien im Repository ersetzen. Die App meldet beim nächsten Start „Neue Version installiert“. Die Daten bleiben erhalten.

## Lizenzen

`vendor/pdf-lib.min.js` stammt aus pdf-lib (MIT-Lizenz, siehe `vendor/LICENSE-pdf-lib.md`).

Version 3.5.0
