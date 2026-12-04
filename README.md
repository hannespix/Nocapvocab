# Vocapybara

Öffentliche PWA auf ChatGPT Sites. Gastdaten bleiben im Browser (`vocaboo-v3`). Mit ChatGPT-Anmeldung werden Wortschatz, Lernfortschritt, Einstellungen und die laufende Runde im persönlichen Konto gespeichert. Beim ersten Anmelden kann die bestehende lokale Sammlung übernommen werden. Die Kontozuordnung erfolgt ausschließlich über die von Sites bestätigte Nutzer-ID. Es werden keine eigenen Passwörter erfasst.

## Fotoimport

`POST /api/scan` verwendet serverseitig OpenAI Responses mit Bildinput und einem festen JSON-Schema. API-Schlüssel und Fotos sind nicht Teil des ausgelieferten JavaScripts. Die Anfrage verwendet `store: false`; Vocaboo legt weder Fotos noch Erkennungsergebnisse in seiner Datenbank ab. OpenAI verarbeitet das hochgeladene Bild gemäß seinen API-Datenrichtlinien.

Für Scans ist ChatGPT-Anmeldung erforderlich. Lernen und manuelle Worterfassung bleiben öffentlich. Sites validiert die Identität und übergibt sie als vertrauenswürdigen Header. Für Scans speichert D1 kurzlebige Zähler mit gehashter Nutzerkennung. Die zusätzliche Tabelle `user_progress` enthält die persönlichen Vokabelsammlungen und Lernstände. Kontingente: 10 Versuche je Nutzer/UTC-Tag, insgesamt 50 je UTC-Tag und 5 je Minute. Auch fehlgeschlagene Versuche zählen; es gibt keine automatischen Wiederholungen.

Tabellen mit englischen Verbformen werden als zusammengehöriger Eintrag behandelt. Unsichere Einträge bleiben in der bearbeitbaren Prüfliste abgewählt. Es werden nur vollständig ausgefüllte und ausgewählte Paare gespeichert. Ergebnisse müssen mit dem Original verglichen werden.

## Betrieb

Sites Secret: `OPENAI_API_KEY`. Optional: `OPENAI_MODEL` (Standard `gpt-4.1-mini`). Kein Schlüssel im Repository. D1-Bindung `DB`, Migrationen in `drizzle/0000_scan_limits.sql` (Scanlimits) und `drizzle/0001_user_progress.sql` (Kontodaten).

Der eingerichtete Schlüssel heißt **Wokabu Fotoerkennung**, Organisation **Weingut Pix**, Projekt **Default project**. Der echte Responses-Test am 29.11.2026 wurde mit `credit_balance_exhausted` abgelehnt. API-Guthaben muss in der OpenAI Platform ergänzt werden. Erst danach kann die reale Erkennungsqualität überprüft werden. Es wurde keine Zahlung und keine automatische Aufladung eingerichtet.

## Entwicklung

- `npm test`: Validierung, Zugriffsschutz, Kontingente mit echter SQLite-Datenbank, Fehlerbehandlung und Antwortformat (API simuliert).
- `npm run build`: Erzeugt den Worker einschließlich erlaubter öffentlicher Assets; geheimen Dateien wird kein Zugriffspfad zugeordnet.
- `npm run dev`: Lokale Vorschau ohne Produktionsschlüssel und ohne simulierte Anmeldung.

Deployment: Sites-Workflow; öffentliche Zielgruppe beibehalten. API- und Anmeldeantworten werden vom Service Worker nicht zwischengespeichert.

API-Referenzen: https://developers.openai.com/api/docs/guides/images-vision und https://developers.openai.com/api/docs/guides/structured-outputs

## Lernen und Kontosynchronisierung

Die Lernart wird vor jeder Runde gewählt und bleibt unverändert: Auswahl, Tippen oder Sprechen. Runden bestehen aus maximal 5, 10 oder 20 verschiedenen Wörtern der gewählten Lektion. Schwierige Wörter werden früher wiederholt. Pausen und Wiederaufnahme erhalten den Stand. Lernpunkte und Tagesstatistik entstehen nur aus tatsächlichen Antworten.

Spracherkennung fordert `en-GB` an; Vorlesen bevorzugt eine installierte britische Stimme. Verfügbarkeit und Spracherkennung hängen vom Browser ab. Das Transkript bleibt vor der Bewertung bearbeitbar. Kuratierte UK/US-Äquivalente werden akzeptiert; keine pauschalen Buchstabenersetzungen und keine freie Ähnlichkeitswertung. Zusätzliche Synonyme lassen sich je Wort ergänzen.

`GET/PUT /api/account` ist an die bestätigte Sites-Identität gebunden. Jede Abfrage und jedes Update verwendet die eigene Nutzer-ID. Revisionen verhindern stilles Überschreiben durch andere Geräte. Unabhängige Änderungen werden anhand der letzten gemeinsamen Revision zusammengeführt. Bei widersprüchlichen Änderungen an demselben Feld zeigt die App beide Fassungen. Eine Sicherung des Abgleichs lässt sich aus dem Lernkonto exportieren. Kontodaten werden getrennt pro Nutzer im Browser zwischengespeichert; Offlineänderungen werden bei wiederhergestellter Verbindung übertragen. API-Antworten kommen nicht in den Service-Worker-Cache.

## Gestaltung und Prüfung

Neon-Cyan, Pink und Lime auf dunklem Grund, animierter Hintergrund, selbst gehostete Schriften Figtree und Bricolage Grotesque (OFL-Lizenzen neben den Fontdateien). Vier Hauptbereiche: Spielen, Reise, Wörter, Hinzufügen. Einstellungen und Wortdetails werden bei Bedarf aufgeklappt. Schaltflächen und Zustände sind per Tastatur bedienbar. Responsive Layout ab 320 px.

Automatische Tests decken UK/US-Wertung, Migration bestehender Lernstände, Lernrunden und Wiederholungen, Import, Nutzertrennung, konkurrierende Speicherungen, Offlinezustände sowie Scanvalidierung und Kontingente ab. Lokale Vorschau enthält keine simulierte Anmeldung. Echte Spracherkennung benötigt ein Mikrofon, echte Fotoerkennung API-Guthaben.

Designreferenzen: https://www.nngroup.com/articles/progressive-disclosure/ und https://www.tremoloo.com/blog/how-to-make-ui-look-less-like-ai-slop

## Für einen Test lernen

Gespeicherte Vokabeltests bestehen aus Name, optionalem Datum und einer expliziten Auswahl bestehender Wort-IDs. Unter „Lernen → Für einen Test“ können sie angelegt, bearbeitet und ausgewählt werden. In der Sammlung kann eine gefilterte Lektion über „Als Test speichern“ übernommen werden. Die Auswahl darf mehrere Lektionen umfassen. Der Testmodus verwendet ausschließlich diese Wörter – auch für Auswahlantworten. Ein fehlender oder leerer Test führt nie zum gesamten Wortschatz als Ersatz. Lernart und Testname bleiben für die laufende Runde gespeichert. Testsammlungen sind Teil von Konto, Offlinecache und Dateisicherung. Das Entfernen eines Tests löscht keine Vokabeln; das Löschen noch zugeordneter Wörter wird verhindert. Ein Testdatum ist eine Anzeige und löst keine Erinnerung aus.

## Import, Themen und Nachschlagen

Beim Text- oder Fotoimport können die bestätigten Wörter optional einem bestehenden oder neuen Vokabeltest zugeordnet werden. Bereits vorhandene Wortpaare werden wiederverwendet und ebenfalls dem Test zugeordnet. Ein gemeinsames Thema kann beim Import vergeben und pro Wort nachbearbeitet werden. Themenfilter stehen in Sammlung, Lernrunde und Testauswahl zur Verfügung. Themen werden derzeit manuell vergeben; automatische KI-Themensortierung, automatische Schwierigkeits- und Wortartklassifikation sind noch nicht implementiert. Ein Implementierungsschritt der automatischen Wortanreicherung wurde vom Inhaltsfilter blockiert; er wurde nicht erneut ausgeführt.

Die Auswahl einer Lernrunde mischt schwierige Wörter, schon gelernte Wörter und neue Wörter, innerhalb des gewählten Tests, Themas und Wiederholungsfilters. Auswahlantworten stammen aus der vorhandenen Sammlung (bei Testmodus ausschließlich aus dem Test) und bevorzugen ähnliche Schreibweisen, gleiche Themen und Lektionen. Bekannte gültige Varianten werden als Ablenkantworten ausgeschlossen. Die Auswahl ist regelbasiert, keine KI-Simulation.

„Mehr erfahren“ öffnet englisches Wiktionary (Definitionen und Aussprache) oder englische Wikipedia (Hintergrund) in einem neuen Tab. Suchlinks vermeiden erfundene Artikelzuordnungen. Bei Verbformketten wird die Grundform gesucht. Nachschlagen ist in den Wortdetails und nach dem Beantworten einer Lernfrage verfügbar; externe Inhalte werden nicht in die App kopiert.

## Animationen und Challenges

Richtige Antworten zeigen XP-Feedback und dezente Partikel; abgeschlossene Runden erhalten Konfetti und Level-Fortschritt. Sound ist standardmäßig aus. Animationen und Vibration lassen sich im Konto einstellen. `prefers-reduced-motion` wird beachtet, Haptik funktioniert nur bei Browserunterstützung. Runden haben ein festes Ende. Es gibt weder bestrafende Streakverluste noch variable Kaufbelohnungen oder Pushdruck.

Nach einer Runde kann ein angemeldeter Nutzer über „Freunde herausfordern“ einen öffentlichen Challenge-Link erzeugen. Die letzte abgeschlossene Runde bleibt für späteres Teilen im Lernkonto erhalten. Geteilt werden Anzeigename (Vorgabe „Lernbuddy“), die maximal 20 Wörter, Lernart, Fragerichtungen, Antwortoptionen und das selbst berichtete Ergebnis. Keine E-Mail und keine private Konto-ID erscheinen im öffentlichen Payload. Alle mit dem Link können lesen und ohne Anmeldung teilnehmen. Ergebnisse sind keine serverseitig überwachte Prüfung, keine verifizierte Bestenliste. Der Vergleich erfolgt lokal gegen den geteilten Lernstand; eigenes Ergebnis kann anschließend wieder geteilt werden.

D1-Tabelle `challenges`, Migration `0002_challenges.sql`. Token: 128 Bit Zufall. Links laufen nach 30 Tagen ab. POST ist an Sites-Identität und Same-Origin gebunden; GET benötigt den Token. Maximal 20 neue Links pro Person/24 Stunden, insgesamt 100/24 Stunden, atomar geprüft. Bounded Payload 25 KB. Abgelaufene Daten werden nach neuer Erstellung aufgeräumt. Challenge-APIs werden nicht durch den Service Worker gecacht.

## Pixvok: Arcade, Reise und Französisch (29.11.2026)

Der damalige Arbeitsname war **Pixvok**. Die bestehende URL und Browser-Speicherschlüssel bleiben erhalten. Die Namenssuche fand keine gleichnamige Lern-App; Marken und Domains sind damit nicht abschließend geprüft. Neues dunkles Neon-Layout mit eigener SVG-Eule, drei Lernkarten, vier Navigationsbereichen, Treffer-/Combo-/Level-/Rangfeedback und optionalem Ton/Haptik. Bewegungsreduktion bleibt möglich.

„Reise“ bietet je eine illustrierte Route für Englisch und Französisch mit fünf Stationen. Eule, Fuchs und Bot sind frei wählbar. Richtige Wörter geben einmal pro lokalem Tag einen Schritt, eine fällige Wiederholung zwei; Duplikate in mehreren Lektionen zählen gemeinsam. Fehler und Pausen reduzieren Reise oder Rang nicht. Nach 100 Schritten beginnt die nächste Tour. Sechs dauerhafte Ränge zählen beide Sprachen gemeinsam. Dies ist Lernfeedback und keine manipulationssichere Wettbewerbswertung.

Französisch wird vor der Runde gewählt. Wortschatz, Tests und Lernpools sind sprachlich getrennt. Bestehende Daten ohne Sprachangabe sind Englisch. Aus Kompatibilitätsgründen enthält das alte Feld `en` weiterhin den fremdsprachlichen Ausdruck, auch bei `language: "fr"`; `de` bleibt die deutsche Übersetzung. Gesprochene/angehörte Texte verwenden `fr-FR` bzw. `en-GB`. Französische Akzente werden nicht pauschal entfernt. Geteilte Runden behalten ihre Sprache, alte Links bleiben englisch. Es wird kein künstlicher französischer Wortschatz in bestehende Konten eingefügt; Wörter können eingegeben/importiert werden.

## Automatische Lernkarten und einfache Eingabe

Im Wortdialog genügt das fremdsprachige Wort. Fehlt die deutsche Übersetzung, ergänzt `POST /api/education` sie zusammen mit Thema, Wortart, Erklärung, einem Beispiel samt Übersetzung, Merkhilfe und Verbformen. Gespeicherte Karten erscheinen nach einer Antwort automatisch inline und können einschließlich Verbformen vorgelesen werden. Bei bestehenden Starterwörtern bleiben die vorhandenen Erklärungen auch ohne KI verfügbar. Zusätzliche externe Quellen stehen nur in einem optionalen Bereich.

Manuelle Details sind einklappbar. Im Import werden gespeicherte Wörter seriell ergänzt; ein Kontingent-/Verbindungsfehler stoppt die Warteschlange. Noch fehlende Karten werden beim Lernen angefragt. Keine automatischen Wiederholungen fehlgeschlagener KI-Anfragen. Bei fehlendem Guthaben wird der Ausfall für die Sitzung gemerkt; das Lernen bleibt möglich. Die zuvor blockierte lokale Lexikon-Generierung wurde nicht wiederholt oder nachgebildet. Die neue API erstellt nur eine Karte für die jeweilige Nutzereingabe und behandelt Ablehnungen als endgültigen Fehler dieser Anfrage.

KI-Anfragen benötigen Anmeldung und gleiche Origin, enthalten nur das eingegebene Wort, optionale Bedeutung und die Lernsprache. Kein Name, Konto, Gesamtwortschatz oder Foto wird für Wortkarten versendet. Die Responses API wird mit `store: false` und strukturiertem JSON-Schema aufgerufen. Die Ergebnisse werden begrenzt validiert, als Text dargestellt und im privaten Lernstand gespeichert. Das ist keine inhaltliche Richtigkeitsgarantie; Bedeutung und Übersetzung bleiben editierbar.

Kostenbegrenzung in vorhandener D1-Tabelle `scan_limits` mit getrennten `education:`-Buckets: 60 neue Karten/Nutzer/UTC-Tag, 300 global/UTC-Tag, 15 global/Minute. Fotoquoten bleiben unverändert. Echte Ausgabequalität und Gerätestimmen sind noch nicht verifiziert: Der letzte echte API-Aufruf wurde wegen fehlendem Guthaben abgelehnt. Keine Zahlung vorgenommen. API-Aufrufe der neuen Karten wurden mit simulierten Antworten getestet.

Verifikation: `npm test` enthält 53 Tests einschließlich Datenmigration, sprachlicher Trennung, Akzenten, Reisevergütung, KI-Fehlern und Kontingenten. Browserprüfung: Desktop und schmales Layout (Browserzoom), französisches Wort anlegen, korrekt beantworten, Runde abschließen, Reise, Figurenwahl und Inlinezustand. Kein echter Mikrofon-/Haptiktest auf einem Mobilgerät.

## Testlisten gemeinsam verbessern
Unter Spielen → Für einen Test → Teilen & Rückmeldungen wird ein Snapshot (maximal 300 Wörter, 90 Tage) veröffentlicht. Jeder mit dem Link kann ihn lesen und als unabhängigen Test übernehmen. Unter Wörter → Geteilte Tests finden sich eigene Links und übernommene Listen. Änderungen an Kopien oder am Original aktualisieren alte Snapshots nicht; ein neuer Stand erhält einen neuen Link.

Mit Anmeldung können Freunde fehlende Wörter, Korrekturen oder Nachrichten senden. Sichtbar sind diese nur für den Absender und den Link-Ersteller. Annahme schreibt Lernstand und Rückmeldungsstatus atomar; bei veralteter Revision, laufender Runde oder inzwischen geändertem Wort wird nichts blind überschrieben. Ablehnung ändert keine Vokabeln. Kurze Antworten sind für den Absender beim erneuten Öffnen des Links sichtbar. Es werden keine E-Mails oder Push-Nachrichten versendet.

`npm run qa:preview` ist eine ausschließlich lokale, flüchtige Prüfung mit SQLite und zwei fiktiven Identitäten unter `/__qa`. Der normale Dev-Server bleibt `scripts/dev.mjs`; die QA-Datei wird nicht in den Worker eingebunden. Browserprüfung dieses Releases: Freund übernimmt die Kopie, sendet „classroom / Klassenzimmer“, Ersteller übernimmt und antwortet; Freund sieht die Antwort. Keine echten Nutzerdaten verwendet.

Anmeldefix: Ein als Objektmethode gespeichertes `fetch` kann im Browser einen ungültigen Empfänger erhalten. Der Standard-Netzwerkadapter ruft `fetch` jetzt als globale Funktion auf; Kontoabruf und Speicherung funktionierten danach im lokalen Browser-Test. Netzfehler beim ersten Kontoabruf werden nicht mehr still als Gastzustand kaschiert. 69 automatisierte Tests bestanden.

## Journey und Lernkarten in der Zielsprache
Die neue Journey verwendet zwei eigens generierte WebP-Assets (zusammen ca. 600 kB), eine live berechnete Route und animierte Ebenen. Es ist eine 2,5D-Darstellung mit 3D-Stil-Grafiken, keine WebGL-Szene. Figuren und Fortschritt behalten ihre bisherigen IDs. Die bewegungsarme Einstellung schaltet Hover-, Partikel- und Routeneffekte ab.

Lernkarten v2 stellen Erklärung, Merkhilfe, Wortart und Verbformlabels in einfachem Englisch/Französisch dar. Deutsche Hilfen sind separat aufklappbar. Karten v1 bleiben als Fallback erhalten und werden beim nächsten angemeldeten Öffnen bzw. Lernen einzeln neu angefragt. Eine fehlgeschlagene Aktualisierung zerstört keine alte Karte. Vorlesen nutzt den einsprachigen Beispielsatz. Die neue Struktur und Migration sind getestet; die tatsächliche Qualität jeder KI-Ausgabe bleibt überprüfbar und die Bedeutung editierbar.

72 automatisierte Tests bestanden. Browser-QA: bleibender Erfolg, Tastaturbedienung, Fehlersprüche, vollständiger Testaustausch mit zwei fiktiven lokalen Konten, direkte Infos, englische Testkarte mit aufklappbarer deutscher Hilfe, neue Journey auf Desktop und schmalem Layout. Der vom Nutzer gezeigte echte Screenshot bestätigt inzwischen eine generierte Karte; das frühere Guthabenproblem ist historischer Prüfstand.

## NoCapVocab und Android (29.11.2026)

Neuer Name und Sites-Adresse: https://nocapvocab.pixer.chatgpt.site. Bestehende Site-ID, Datenbank, Cloud-Lernstände und lokale Speicherschlüssel bleiben erhalten. Browserdaten sind origin-gebunden: erneute Anmeldung an der neuen Adresse ist nötig; reine Gastdaten müssen aus einer Sicherung wiederhergestellt werden.

Android-Projekt in `android/`, Anleitung und Release-Voraussetzungen in `android/README.md`. Export mit `python scripts/package-android.py`; Download: `/downloads/NoCapVocab-Android.zip`. Keine Signierschlüssel enthalten. Die Web-App liefert `/.well-known/assetlinks.json` (anfangs leer); `npm run android:links -- <SHA256>` erzeugt die eigene Zertifikatsverknüpfung. Vor Play-Release fehlen Signaturzertifikat, Gerätetest sowie vollständiger Datenschutz-/Kontolöschungsablauf. Android wurde inzwischen erfolgreich auf GitHub Actions kompiliert und mit Android Lint geprüft; Mindestversion Android 7.

## Kompakte Lernkarten – Smartphone zuerst (29.11.2026)

Englische regelmäßige Verben: „regular verb“, keine Konjugationstabelle. Unregelmäßige: genau Base form / Past simple / Past participle. Kartenformat v3 ergänzt `verbType`; alte Karten bleiben gespeichert und werden angemeldet bei Bedarf aktualisiert. Legacy-Personentabellen werden nicht mehr angezeigt. Französisch: maximal sechs Präsensformen, standardmäßig zugeklappt. Erklärung und Beispielsatz sind direkt sichtbar; Merkhilfe und deutsche Unterstützung lassen sich öffnen. Der Weiter-Button steht vor den Zusatzinfos und bleibt auf schmalen Bildschirmen beim Scrollen oben erreichbar. Das nächste Wort springt zurück zur Frage.

Validierung: 78 Tests bestanden; Browserprüfung mit lokalen fiktiven Karten für go/went/gone und play, ohne echte Nutzerdaten oder KI-Aufrufe.


### Kompakte Navigation (29.11.2026)
Die Startseite zeigt die aktuelle Lernrunde und den Startknopf. Über **☰ Menü** sind Spielen, Wörter und Reise erreichbar; Lernrunde, Wortschatz, Tests & Challenges und Lernfortschritt haben eigene Untermenüs. Unter **Einstellungen** liegen Lernsprache, Sound & Effekte, Konto und Datensicherung. Aktionen je Wort stehen hinter **⋯**; Listenfilter sind einklappbar. Das Menü verwendet native Dialoge mit Fokusführung und Escape; Datenformat und Server-APIs sind unverändert.

## Umbenennung zu NoCapVocab

Website, Installation, Teilen-Texte und Android verwenden NoCapVocab. Live-Adresse: https://nocapvocab.pixer.chatgpt.site. Das gemeinsame GitHub-Projekt für Web/PWA und Android liegt unter https://github.com/hannespix/Nocapvocab. Beide CI-Jobs bauen bei einem Push parallel. Der erste erfolgreiche Lauf: https://github.com/hannespix/Nocapvocab/actions/runs/46286812548. Android-Paket vor dem ersten Release: `de.pix.nocapvocab`; Signierungsvariablen beginnen mit `NCV_`. Im GitHub-Repository steht der kombinierte Workflow in `.github/workflows/release.yml`; das Android-Downloadpaket enthält eine eigenständige Android-Action. Einrichtung: `android/docs/PLAY-SETUP.md`. Der Download enthält das vollständige vorbereitete Repository.

Datenbank, Site-ID und bestehende lokale Datenformate bleiben unverändert. Am neuen Origin ist eine neue Anmeldung erforderlich; reine Gastdaten können nur über einen bisherigen JSON-Export importiert werden. Alte Test- oder Challenge-Links können durch Austausch der Domain bei unverändertem Pfad und Fragment weiterverwendet werden.

Der erfolgreiche GitHub-Stand ist `b6194e17e14157c63eb17fae3854a5cbe4742d27`. Web- und Android-Build bestanden; Play-Upload wartet auf Einrichtung. Der Web-Job erzeugt ein Deployment-Paket, veröffentlicht aber nicht automatisch auf Sites. Die Sites-Adresse nutzt weiterhin dieselbe Datenbank und Anmeldung.

## Wechsel zu Vocapybara

Zieladresse der bestehenden Sites-Veröffentlichung ist `https://vocapybara.pixer.chatgpt.site`. In Sites die Adresse des vorhandenen Projekts ändern und den Web-Build dort veröffentlichen. Die Projekt-ID in `.openai/hosting.json` und die D1-Bindung `DB` gelten weiter. Danach Startseite, Anmeldung und `/.well-known/assetlinks.json` auf der neuen Adresse prüfen, bevor die neuen Android-Versionen verteilt werden.

Vor dem Wechsel können Gäste an der alten Adresse eine JSON-Sicherung exportieren und sie unter der neuen Adresse importieren. Angemeldete Lernende melden sich dort erneut mit demselben Konto an. Bestehende Test- und Challenge-Links lassen sich durch Austausch des Hosts bei gleichem Fragment weiterverwenden. In der Android-Lernapp können Links mit dem bisherigen Host weiterhin eingefügt werden.

Zielname des GitHub-Repositorys ist `hannespix/Vocapybara`. Die Android-Paketkennungen bleiben für Updates und die vorhandene App-Verknüpfung erhalten. Der neue Android-Download heißt `/downloads/Vocapybara-Android.zip`.
