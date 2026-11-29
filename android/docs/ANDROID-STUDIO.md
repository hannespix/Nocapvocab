# NoCapVocab für Android

Android-Studio-Projekt für eine installierbare Trusted Web Activity (TWA).
Die Lernoberfläche läuft unter https://nocapvocab.pixer.chatgpt.site und wird über den kompatiblen Android-Browser angezeigt. Es ist ein Android-Paket für den Play Store, keine vollständig in Kotlin neu geschriebene Offline-App.

- Paketkennung: `de.pix.nocapvocab` (vor dem ersten Play-Upload endgültig festlegen)
- Version: 1.0.0 / VersionCode 1
- Android 6.0+; compile/target SDK 36
- Android Gradle Plugin 8.13.2, Gradle 8.13, JDK 17 oder 21
- Android Browser Helper 2.8.0
- Gleiche Serverdaten und ChatGPT-Anmeldung wie auf der Website
- Keine Schlüssel oder Passwörter im Projekt

## Öffnen und bauen

1. Den Projekt-Hauptordner in Android Studio öffnen. JDK 17+ als Gradle JDK einstellen.
2. Im SDK Manager Android SDK Platform 36 sowie die von Gradle angeforderten Build Tools installieren. SDK-Lizenz selbst prüfen und akzeptieren.
3. Gradle synchronisieren. Android Studio legt `local.properties` mit deinem SDK-Pfad an (nicht weitergeben).
4. Für einen Gerätetest: `./gradlew assembleDebug` bzw. unter Windows `gradlew.bat assembleDebug`.
5. Die APK liegt in `app/build/outputs/apk/debug/app-debug.apk`. Installieren per Android Studio oder `adb install -r app/build/outputs/apk/debug/app-debug.apk`.
6. Für Google Play: **Build → Generate Signed App Bundle / APK → Android App Bundle**. Eigenen Upload-Schlüssel verwenden/anlegen und sicher aufbewahren. Ergebnis: `app/build/outputs/bundle/release/app-release.aab`.

Alternativ können die vier Umgebungsvariablen `NCV_KEYSTORE` (absoluter lokaler Pfad), `NCV_STORE_PASSWORD`, `NCV_KEY_ALIAS`, `NCV_KEY_PASSWORD` für `./gradlew bundleRelease` gesetzt werden. Ohne sie bleibt der Release-Build unsigniert. Keine Geheimnisse in Git, Chat oder Screenshots kopieren.

## Vollbild-Verknüpfung fertigstellen

Die Website liefert bereits `/.well-known/assetlinks.json`. Solange dein Zertifikat fehlt, ist die Liste absichtlich leer; Android öffnet dann ggf. einen Custom Tab mit Adressleiste. Es wird kein Zertifikat erfunden und die Prüfung wird nicht abgeschaltet.

1. App in der Play Console anlegen, Play App Signing einrichten und zunächst einen internen Test vorbereiten.
2. Unter **App-Integrität / App-Signatur** den **SHA-256-Fingerabdruck des App-Signaturzertifikats** kopieren. Für eine von Play installierte Version ist das nicht der Upload-Schlüssel.
3. Im Website-Repository ausführen:

   ```sh
   npm run android:links -- 'AA:BB:...vollständiger SHA-256-Fingerabdruck...'
   ```

   Alternativ das beiliegende [web-integration/android-assetlinks.mjs](../web-integration/android-assetlinks.mjs) im Website-Repository ausführen. Der Platzhalter oben ist kein gültiger Fingerabdruck. Das Skript weist ungültige Werte zurück.
4. Website neu bauen und veröffentlichen. Die JSON-Datei muss öffentlich unter `https://nocapvocab.pixer.chatgpt.site/.well-known/assetlinks.json` mit Status 200 erreichbar sein.
5. Die **über Google Play installierte Testversion** prüfen. Für lokal signierte Testversionen kann ein weiterer eigener SHA-256-Fingerabdruck ergänzt werden. Keine fremden Zertifikate aufnehmen.

## Funktion auf einem echten Gerät prüfen

- Start, Zurück-Geste, Hoch-/Querformat und Tastatur.
- ChatGPT-Anmeldung und Rückkehr zum selben Lernset; nach Neustart weiterhin angemeldet.
- Externe Anmeldung darf Browserleisten zeigen. Fremde Auth-Domains werden nicht als eigene Origins freigeschaltet.
- Foto direkt aufnehmen, ein vorhandenes Foto auswählen, Abbruch und abgelehnte Kameraerlaubnis.
- Sprechen (Browser-/Geräteunterstützung nötig), britische Aussprache und Audioausgabe.
- Testlink/Challenge öffnen, eigene Kopie importieren, Ergänzung senden und Antwort sehen.
- Offline nach mindestens einem Online-Start: vorhandene Wörter lernen; Anmeldung, Synchronisation und KI benötigen Internet.
- Schriftvergrößerung und reduzierte Animationen.

Kamera, Dateiauswahl und Mikrofon laufen über die bestehenden Web-Funktionen und die Berechtigungen des Browsers. Die Android-Hülle fordert keine pauschalen Kamera-, Mikrofon- oder Speicherrechte an. Die Funktion ist auf realen Android-Geräten noch zu prüfen.

## Vor dem öffentlichen Play-Release

Das Projekt ist vorbereitet, aber noch nicht öffentlich im Play Store veröffentlicht und nicht als fertiger Produktionsrelease freigegeben.

- Eigene Signierung, Digital Asset Links und interner Gerätetest abschließen.
- Vollständige öffentliche Datenschutzerklärung und Support-Kontakt bereitstellen; Play-Datensicherheitsformular anhand der tatsächlichen Verarbeitung ausfüllen (Kontokennung, Lernstand, geteilte Tests, KI-Fotos/-Texte, mögliche browserseitige Sprachverarbeitung).
- Kontolöschung in der App und per öffentlicher URL umsetzen; derzeit gibt es noch keinen vollständigen Löschablauf für alle serverseitigen Daten/Teilen-Links. Lokales Zurücksetzen ist keine Kontolöschung.
- Zielgruppe/Altersfreigabe korrekt angeben. Für Kinder unter dem zulässigen Alter des ChatGPT-Logins ist ein anderer, altersgerechter Konto- und Einwilligungsablauf nötig. Das bestehende Login nicht einfach als Kinderkonto anbieten.
- Inhaltsbewertung, eventuell erforderlichen geschlossenen Test und Play-Review im eigenen Entwicklerkonto erledigen.
- Store-Screenshots von echten App-Zuständen erstellen. Der Store-Text in [STORE-LISTING.de.md](../STORE-LISTING.de.md) ist als Entwurf beigefügt.

## Prüfstand am 29.11.2026

Webtests und Paket-/Asset-Link-Prüfungen werden im Website-Projekt ausgeführt. Ein APK/AAB-Kompilierungsversuch scheiterte hier beim Gradle-Download (`Network is unreachable` im Java-Prozess); ein Android SDK ist in der Arbeitsumgebung nicht vorhanden. Deshalb enthält diese Übergabe **Quellcode, keinen vorgetäuschten fertigen APK/AAB-Build**. Gradle Wrapper samt Distributions-Prüfsumme ist enthalten. Keine Prüfung auf einem physischen Android-Gerät erfolgt.

## Offizielle Referenzen

- https://developer.android.com/develop/ui/views/layout/webapps/guide-trusted-web-activities-version2
- https://developer.chrome.com/docs/android/trusted-web-activity/integration-guide
- https://developer.android.com/build/releases/agp-8-13-0-release-notes
- https://developer.android.com/google/play/requirements/target-sdk
- https://github.com/GoogleChrome/android-browser-helper/releases
