# NoCapVocab · Android

Android-App zur Lernplattform https://nocapvocab.pixer.chatgpt.site.
Das Projekt enthält eine Trusted Web Activity mit Googles Android Browser Helper. Neue Web-Inhalte kommen direkt von der Website; Änderungen an der Android-Hülle werden über GitHub Actions gebaut.

## Automatischer Ablauf

| Ereignis | Ergebnis |
| --- | --- |
| Pull Request | Tests, Android Lint und Test-APK; keine Signierung/Veröffentlichung |
| Push auf `main` | Tests + Test-APK; mit eingerichteten Signierschlüsseln zusätzlich Release-APK und AAB |
| Push auf `main` bei `PLAY_PUBLISH_ENABLED=true` | Signiertes AAB zusätzlich automatisch in Google Play **Internal testing** |
| Manuell: Actions → Android APK and Google Play | Derselbe Ablauf; „Build only“ überspringt Play |

Fertige APKs findest du im jeweiligen Actions-Lauf unter **Artifacts**. Die heruntergeladene ZIP enthält die APK. Ein Test-Build ist kein Produktionsrelease. Debug-Schlüssel können sich zwischen Cloud-Builds unterscheiden; für dauerhafte Updates die stabil signierte Release-APK bzw. Google Play nutzen. Android kann bei wechselndem Debug-Schlüssel eine Deinstallation verlangen; vorher lokale Lernstände sichern.

## Status

Workflow und Android-Projekt vorbereitet. Google Play wird erst aktiv, wenn eigene Signierdaten, API-Zugang und Play-App eingerichtet sind. Ein grüner APK-Build allein bedeutet **nicht**, dass Google Play aktualisiert wurde: Der Schritt „Publish to Google Play internal testing“ und die Zusammenfassung zeigen den tatsächlichen Upload.

- Paketkennung: `de.pix.nocapvocab`
- Android 6.0+ / Ziel-API 36
- Gradle 8.13, AGP 8.13.2, Java 17
- Hauptzweig: `main`
- Fortlaufender VersionCode inkl. Wiederholungsversuch
- Veröffentlichung veralteter Main-Commits und Rückstufungen werden abgewiesen
- Alle GitHub-Actions-Abhängigkeiten sind auf Commit-SHAs fixiert

## Einrichtung

[Google Play einmalig verbinden](docs/PLAY-SETUP.md) · [Android Studio / Gerätetest](docs/ANDROID-STUDIO.md) · [Store-Text](STORE-LISTING.de.md)

Nach dem Einrichten genügt normalerweise ein Push auf `main`. Die Action aktualisiert den internen Testkanal; öffentliche Produktion wird hier nicht automatisch freigegeben. Google-Review, Kontoprüfungen und Testanforderungen bleiben bestehen. Vor einem öffentlichen Release müssen außerdem Datenschutz, Kontolöschung und ein altersgerechter Kontoablauf der Web-App fertig sein.

## Lokal prüfen

```sh
python -m unittest discover -s tests -v
./gradlew lintDebug testDebugUnitTest assembleDebug
```

Keine API-Schlüssel, Google-Zugangsdaten, Keystores oder Passwörter in Dateien committen. GitHub **Actions secrets** verwenden. Signierdateien werden nur kurz im temporären Runner-Verzeichnis angelegt und anschließend entfernt.
