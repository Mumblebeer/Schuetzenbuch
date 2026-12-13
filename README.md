# Schützenbuch

Schießbuch für Sportschützen als Web-App für iPhone, iPad und Mac.

- **Waffen** mit Assistent (Katalog oder manuell, Plattform, Angaben, Fotos, Optik, Licht, Pflegeprofil), Schusszähler, Pflege- und Verschleißteilen mit Prognose, Wartungsjournal und Zuverlässigkeit
- **Ausstattung & Teilekiste**: Optiken, Waffenlichter, Baugruppen und Magazine mit eigenem Schusszähler, Batterie-Erinnerung, Einschießdaten, Ab- und Anbauen
- **Training**: Termine mit Störungen, Magazinen und Kosten, Timer-Import aus der Drills-App, Trefferbilder mit Foto, MOA und mrad, Jahresnachweis
- **Leistung**: Timer-Läufe mit gleichem Drill-Namen und gleicher Waffe werden verglichen. Bestzeit, Ø der letzten Läufe, Trend, erster Schuss, Splits, Streuung, Verlauf als Diagramm und eigene Zielzeit. Läufe lassen sich im Termin benennen und einer Waffe zuordnen, beim Import gilt ein Drill-Name für alle Läufe. Eine neue Bestzeit meldet die App direkt nach dem Speichern.
- **Lager & Wiederladen**: Munition und Komponenten mit Kosten pro Schuss, Ladungen mit Quelle, Chargen, Chrono mit Power Factor, Hülsen-Chargen
- **Ladungsrechner**: Innenballistik-Modell nach Art der NATO STANAG 4367. Eingabe: Waffe, Lauflänge, Geschoss, Pulver, Ladung, gemessene Patronenlänge. Zeigt v0, Spitzendruck gegen C.I.P.-Pmax, Füllgrad, Abbrand, Druckverlauf und was sich bei anderer Länge, Ladung oder Hülse ändert. Abgleich über eingebaute Herstellerdaten (Reload Swiss 2025, 106 druckgemessene Ladungen), optional über die eigene Ladetabelle oder eigene Chrono-Messungen. Ladeleiter von Start- bis Maximalladung als Test-Ladungen, Auswertung der Messungen mit Hinweis auf Geschwindigkeitssprünge. Eine Rechnung ist keine Ladeangabe.
- **Pulverkatalog** (Laden, Rechner): 252 Pulver von 13 Herstellern (Reload Swiss, Vihtavuori, Hodgdon, IMR, Winchester, Accurate, Ramshot, Alliant, Norma, Lovex, Vectan, RWS, Somchem), nach Abbrand sortiert, mit Suche, Filter, Datenblatt und Pulvern mit ähnlichem Abbrand. Auswahl direkt im Rechner-Formular. Grundlage ist die Hodgdon-Abbrandtabelle 2026; Pulver außerhalb davon sind als geschätzt markiert. Erzeugt mit data/build_powders.py.
- **Ladedaten im Tool**: 343 Herstellerzeilen (Reload Swiss 2025 für 9 mm, .40 S&W, .308, 6.5 CM; Vihtavuori 2025 und Lovex 2020 für 9 mm Luger). Im Ladungs- und Rechnerformular erscheinen nach Kaliber und Pulver alle Geschosse mit Start, Max und OAL, nach Typ filterbar und nach deinem Geschossgewicht sortiert. Antippen übernimmt Geschoss, Gewicht, Startladung, OAL, v0 und Quelle; im Rechner zusätzlich den Abgleich. Ändert sich danach Kaliber, Pulver oder Gewicht, werden die Werte wieder entfernt. Freigegebene eigene Ladungen erscheinen mit Chrono-Mittelwert. Erzeugt mit data/build_loaddata.py, jede Zeile zweifach gegen die Quelle gelesen.
- **3.25.0**: Trainingsbibliothek unter Training → Bibliothek: 6 Trainingspläne (IPSC Grundlagen, Tempo und Zielwechsel, BDS Präzision und Kombi, Dot Torture plus, Fallscheibe, Trockentraining) und 33 Übungen nach Christian Sailer, Eric Grauffel, JJ Racaza, Ben Stoeger und klassischen Standards, mit Aufbau, Ablauf, Richtzeiten und Quelle. Pläne rechnen Schuss, Dauer und Schuss pro Stunde; als Termin übernehmen (Ablauf als Notiz, Schusszahl vorgeschlagen); eigene Pläne und Übungen; Bestzeit aus Timer-Läufen gleichen Namens. Neu: Hinweis „Was ist neu“ einmal nach jedem Update, auch in den Einstellungen.
- **3.24.0**: Sicherheit. Alle Einträge liegen mit AES-256-GCM verschlüsselt im Gerätespeicher; der Schlüssel ist nur mit deinem Passwort (PBKDF2-SHA256, 600 000 Runden) zugänglich. Passwort beim Start, Sperre im Hintergrund (sofort bis 15 Minuten) und nach 10 Minuten ohne Bedienung, Schloss oben auf der Übersicht, Sichtschutz im App-Umschalter, Wartezeit nach Fehlversuchen. Die Sync-Datei ist verschlüsselt; ein neues Gerät richtest du mit der Sync-Datei und dem Passwort ein. Passwort ändern in den Einstellungen. Content-Security-Policy: Die App darf keine Verbindung nach außen aufbauen. Vorhandene Daten werden beim Update verschlüsselt.
- **3.23.0**: Scheibenauswertung per Foto für die IPSC-Scheibe (A, C, D, Miss, Punkte Minor/Major, Hit Factor mit Zeit) und die BDS-Kurzwaffenscheibe für 25 m Präzision (Ringe, Schnitt, Innenzehner). Ausrichten mit vier Punkten, Lupe und „Einpassen“, beim BDS-Ring automatisch. Die App sucht die Einschüsse selbst, Korrektur per Tippen, Linientreffer zählen nach Geschossdurchmesser den höheren Wert. Speichern mit Foto, im Termin und mit Statistik unter Trefferbilder. Neu: Wiederladen lässt sich im Intro oder in den Einstellungen ausblenden (Tab Laden, Komponenten, Pulverkatalog, Ladungsfelder); die Chrono-Messungen liegen dann im Lager.
- **3.22.0**: Runde 12. Ausgaben: Waffen und Ausstattung ohne Kaufdatum zählen nur im Gesamtbetrag und stehen im eigenen Abschnitt „Ohne Kaufdatum“, statt mit dem Anlagedatum im aktuellen Jahr zu landen. Anfangsbestände sind als solche beschriftet. Kleine Anteile zeigen „< 1 %“. Übersicht zeigt den Gesamtbetrag nur, wenn er vom Jahr abweicht. Termine zeigen die Kosten an, das Feld schlägt frühere Beträge vor. Suche und Verlauf (neuer Filter „Ausgaben“) finden eigene Ausgaben. Kleinigkeiten: Termin-Untertitel ohne doppelte Art, „fällig“ statt „jetzt / jetzt fällig“, Auswertung: „Verbrauch pro Monat“ bricht nicht mehr um und führt zu den Ausgaben, Preis pro Schuss im Lager kürzer.
- **3.21.0**: Ausgaben: Gesamtzähler seit Beginn und Zähler je Jahr mit Aufteilung nach Bereichen. Gezählt werden Kaufpreise von Waffen und Ausstattung, Zugänge von Munition und Komponenten, Kosten bei Terminen (neues Feld „Kosten“ für Standgebühr oder Startgeld) und eigene Einträge wie WBK und Behörde, Verein, Lehrgänge oder Versicherung. Selbst geladene Munition zählt nicht doppelt. Ausstattung hat ein neues Feld „Gekauft am“.
- **3.20.0**: Android-Unterstützung: Beschriftungen nennen Google Drive statt iCloud Drive, Sync-Anleitung für Android, Sicherung wird auf Android als Text geteilt (sonst bietet Chrome kein Google Drive an), Installationshinweis für Chrome mit „Installieren“-Knopf, sobald Chrome die Installation anbietet. Einführung nennt die richtige Schrittzahl.
- **3.19.0**: Optisch aufgeräumt. Detailansichten zeigen Nebensachen als aufklappbare Abschnitte (Waffe: Verschleißteile mit Status, Zuverlässigkeit, Angaben, Fotos, Wartungsjournal, Letzte Termine; Ausstattung: Angaben, Montiert an, Verlauf, Fotos; Munition/Komponenten: Zugänge, Verbrauch; Rechner: Was ändert sich?, Druckverlauf, Abgleich, Herstellerdaten, So rechnet das Tool; Rückstoß). Offene Abschnitte bleiben offen. Übersicht kompakter (3 Wartungshinweise, 3 Termine, 2 Drills, Sicherung nur bei Bedarf, flacheres Diagramm). Waffenkarten zeigen nur den dringendsten Wartungspunkt. Neue Optik: größere Radien, weiche Schatten im hellen Modus, mehr Abstand.
- **3.18.0**: Chrono-Messung nimmt das Geschossgewicht aus Ladung oder Munition, wenn die Messung selbst keins hat (vorher fehlte der Power Factor z. B. nach Import). Neuer Abschnitt „IPSC Kurzwaffe“: PF gegen Minor 125, Major 160 (Open) und Major 170 (Standard, Classic, Revolver) mit Abstand; unter 3 PF Reserve als „knapp“ markiert.
- **3.17.0**: Drill-Achse immer mit zwei Nachkommastellen. Magazin-Sets: Federintervall gilt je Magazin (wie beim Hersteller angegeben); bei mehreren Magazinen wird die Schusszahl gleichmäßig verteilt, mit Kachel „Schuss je Magazin“ und „je Magazin bis Federn“. Vorher löste ein 4er-Set die Erinnerung schon nach einem Viertel aus.
- **3.16.0**: Drill-Verlauf mit runden Achsenwerten in Sekunden (z. B. 2,2 s · 2,4 s · 2,6 s statt 2,24 · 2,63 · 3,02) und 3 bis 5 Gitterlinien, je nach Spannweite.
- **3.15.0**: Suche zeigt den Treffer immer: passende Teile des Untertitels rücken nach vorn, Untertitel bis zu zwei Zeilen, und Treffer in Notizen (Termine, Waffen, Munition, Ladungen) erscheinen als Ausschnitt in Anführungszeichen, auf Wortgrenzen gekürzt.
- **3.14.0**: Auswertung mit „Wiederladen gegen Fabrik“ je Kaliber (Materialkosten pro Schuss laut Chargen gegen den Durchschnittspreis der gekauften Fabrikmunition, gesparter Betrag im Zeitraum). Munitionskosten pro Monat passend zum Zeitraum (90 Tage: 3 Monate, sonst 12, Vorjahresmonate mit Jahr).
- **3.13.0**: Zugang (Munition und Komponenten) mit Mengen-Chips aus früheren Käufen, optionalem Händler (mit Chips der zuletzt genutzten), Live-Anzeige von Bestand danach, Preis pro Stück bzw. pro kg Pulver und Vergleich mit dem letzten Kauf; über 15 % teurer wird gelb markiert. Zugangsliste zeigt den Händler statt „Kauf“.
- **3.12.0**: Termin zeigt unter jedem Schussfeld den Bestand der gewählten Munition und was danach übrig bleibt; gelbe Warnung, wenn mehr verschossen wird als im Lager (beim Bearbeiten zählt der eigene Verbrauch zurück). Zeiten eintippen mit Ziffernblock, Knopf „Nächste Zeit →“ (die iPhone-Zifferntastatur hat keine Leertaste), „Letzte löschen“ und Live-Anzeige von Schusszahl, Gesamtzeit und Ø Split.
- **3.11.0**: Charge laden schlägt Pulver, Geschoss und Zündhütchen aus dem Lager vor, wenn sie eindeutig zur Ladung passen (Kosten pro Schuss sofort sichtbar). Chrono-Messung zu einer Ladung schlägt die Waffe vor. Einführung mit eigener Seite zum Wiederladen und dem Bedürfnis-Check. Pulverkatalog auch in den Einstellungen unter Kataloge. Knopf „Chrono“ in der Ladung bricht nicht mehr um.
- **3.10.0**: Bedürfnis-Check im Nachweis nach § 14 WaffG (Erwerb: jeder ganze Monat oder 18 Mal in 12 Monaten; Besitz je Kurz-/Langwaffe: alle drei Monate oder 6 Mal in einem 12-Monats-Zeitraum innerhalb von 24 Monaten), rollierend ab heute, mit fehlenden Monaten und Tagen. Kleinere Korrekturen: „Korrigieren“ statt umbrechendem „Bestand korrigieren“, „Tage bis Batterie“, gleich breite Formular-Segmente.
- **3.9.0**: Tagesintervalle der Wartung zählen bei „noch nie erledigt“ ab Beginn der Aufzeichnung (erster Termin oder Anlage), statt sofort fällig. Formular-Segmente in voller Breite, Wochen-Diagramm mit gleicher Grundlinie, Terminliste mit Waffe vorne und Bestzeit als Symbol, Rechnungsliste mit Pulver und Ladung im Titel, Sicherheitshinweise zum Aufklappen.
- **Eigene Messungen im Rechner**: Neben Leiterstufen zählen auch einzelne Ladungen mit Chrono-Messung (gleiches Kaliber, Pulver, Gewicht ±1 gr, OAL ±0,3 mm). Abgleich ab zwei Ladungen oder einer Reihe mit mindestens 5 Schuss.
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

Version 3.25.0
