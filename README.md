# NoCapVocab · Web/PWA und Android

**Online und als PWA:** https://nocapvocab.pixer.chatgpt.site

Dieses Repository enthält die vollständige Web-App mit Backend und die Android-App. Beide verwenden dieselbe Lernoberfläche und dieselben Kontodaten. Android öffnet die Website als Trusted Web Activity; veröffentlichte Web-Änderungen erscheinen dort ohne neuen Play-Download.

## Ein Push, zwei parallele Builds

Bei jedem Push auf `main` und jedem Pull Request startet **Web PWA and Android**:

| Job | Ergebnis |
| --- | --- |
| Web/PWA | Web-/Backend-Tests, Worker-Build und Sites-Paket mit Commit-Nachweis |
| Android | Release-Logiktests, Android Lint und installierbare Test-APK |
| Android mit Signierung | Zusätzlich signierte APK und Play App Bundle |
| Main mit `PLAY_PUBLISH_ENABLED=true` | Signiertes AAB in den internen Play-Testkanal |

Die Dateien stehen im Actions-Lauf unter **Artifacts**. Ein grüner Build bedeutet nicht automatisch eine Veröffentlichung.

## Veröffentlichung: aktueller Stand

Die Website bleibt auf ChatGPT Sites online. Der Web-Job baut das Paket, veröffentlicht aber nicht automatisch auf die Sites-Adresse. Über die aktuell verfügbare Sites-Anbindung gibt es keinen dauerhaft für GitHub Actions nutzbaren externen Deploy-Zugang. Ein Sites-Release muss separat aus genau diesem geprüften Stand veröffentlicht werden. Kurzlebige Sites-Zugangsdaten oder Konto-Header gehören nicht in GitHub Secrets.

Ein vollautomatischer Web-Deploy zu anderem Hosting erfordert zuvor die Migration von Backend, Datenbank und Anmeldung; bloßes Kopieren auf GitHub Pages würde diese Funktionen verlieren. Die bestehende App wird dafür nicht stillschweigend umgezogen.

Google Play benötigt noch eigene Signierdaten, App-Einrichtung und API-Zugriff. [Play verbinden](android/docs/PLAY-SETUP.md). Produktion wird nicht automatisch freigegeben.

## Struktur

- `public/`: Oberfläche, Manifest und Offline-Service-Worker
- `server/` und `drizzle/`: API und Datenbankmigrationen
- `tests/`: Web-/Backend-Prüfungen
- `android/`: Gradle-Projekt, Anleitung und Play-Uploader
- `.github/workflows/release.yml`: parallele Jobs

## Lokal

```sh
npm test
python3 scripts/package-android.py
npm run build
python3 -m unittest discover -s android/tests -v
cd android
./gradlew lintDebug testDebugUnitTest assembleDebug
```

Paket: `de.pix.nocapvocab`. Hinweise zu Signierung, Geräteprüfung und offenen Voraussetzungen für einen öffentlichen Play-Release: [Android-Dokumentation](android/docs/ANDROID-STUDIO.md).

Keine Passwörter, Keystores, API-Schlüssel oder Nutzerdaten committen. Das Repo enthält Quellcode und Gestaltungselemente, keine Produktionsdatenbank.
