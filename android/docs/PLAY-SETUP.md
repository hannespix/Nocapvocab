# Google Play einmalig verbinden

Ziel: Push auf `main` → signierter Build → automatisches Update des internen Testkanals. Die erste Einrichtung braucht Kontoberechtigungen des Inhabers; Passwörter oder private Schlüssel gehören nicht in den Chat.

## 1. Play-App und Upload-Schlüssel

- In der eigenen Play Console Vocapybara anlegen. Die Paketkennung des AAB ist `de.pix.nocapvocab`.
- Play App Signing einrichten. Eigenen Upload-Schlüssel sicher aufbewahren; wenn schon ein passender Schlüssel existiert, diesen weiterverwenden.
- In GitHub → Repository → Settings → Secrets and variables → Actions folgende **Repository secrets** eintragen:

| Secret | Inhalt |
| --- | --- |
| `NCV_KEYSTORE_BASE64` | Base64 der eigenen Upload-Keystore-Datei, ohne Zeilenumbrüche |
| `NCV_STORE_PASSWORD` | Keystore-Passwort |
| `NCV_KEY_ALIAS` | Alias des Upload-Schlüssels |
| `NCV_KEY_PASSWORD` | Passwort dieses Schlüssels |

`base64 -w 0 upload.jks` erzeugt unter Linux den Inhalt für das erste Secret. Ausgabe nur direkt in das Secret übertragen. Auf macOS: `base64 -i upload.jks | tr -d '\n'`. Den Schlüssel unabhängig von GitHub sicher sichern.

Action zunächst mit **Build only** ausführen. Das Release-Artefakt enthält die signierte APK und das AAB. Beim ersten Mal das AAB in der Play Console in einen internen Release hochladen, damit die App samt Paketkennung angelegt ist. Erforderliche Kontoprüfungen, Vereinbarungen und Play-Angaben im eigenen Konto erledigen.

## 2. Google-API-Zugang

1. Eigenes Google-Cloud-Projekt wählen/anlegen und **Google Play Android Developer API** aktivieren.
2. Einen dedizierten Service Account für Vocapybara verwenden/anlegen.
3. Dessen E-Mail in Play Console → Nutzer und Berechtigungen aufnehmen. Nur Zugriff auf Vocapybara sowie die für interne Test-Releases nötigen App-/Testveröffentlichungsrechte geben; keine Finanz- oder Produktionsrechte nötig.
4. Einen Service-Account-JSON-Schlüssel sicher als GitHub-Secret `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` hinterlegen. Nicht in Git, Downloads oder Chat ablegen. Alternativ kann später Workload Identity Federation eingerichtet werden, um einen langlebigen JSON-Schlüssel zu vermeiden.

## 3. Website mit Android verknüpfen

In Play Console → App-Integrität den **SHA-256-Fingerabdruck des App-Signaturzertifikats** kopieren (nicht den Upload-Schlüssel-Fingerabdruck). Diesen öffentlichen Fingerabdruck in `/.well-known/assetlinks.json` auf der Website hinterlegen. Ohne gültige Verknüpfung kann die App mit Browserleiste statt im Vollbild starten. Der Website-Code enthält dafür `npm run android:links -- SHA256`.

Für direkt installierte Release-APKs kann zusätzlich der Fingerabdruck des lokalen Upload-Zertifikats nötig sein. Die Play-Version wird dagegen von Play signiert.

## 4. Automatik einschalten

In GitHub → Settings → Secrets and variables → Actions → **Variables**:

- `PLAY_PUBLISH_ENABLED`: `true`
- `PLAY_RELEASE_STATUS`: `completed` für interne Test-Veröffentlichungen; bei einer noch nicht vollständig eingerichteten Play-App zunächst `draft`.

Danach Action manuell ausführen oder auf `main` pushen. Im Actions-Protokoll muss **Google Play internal edit committed** stehen. Ein übersprungener Upload ist keine Veröffentlichung. Testergruppe und Teilnahme-Link werden in der Play Console eingerichtet; diese Action versendet keine Einladungen.

## Wenn ein Upload fehlschlägt

- HTTP 401/403: API aktiviert? Service-Account-Berechtigungen für genau diese App vorhanden?
- App/Paket nicht gefunden: ersten AAB-Upload in Play Console abschließen.
- Signaturfehler: denselben registrierten Upload-Schlüssel verwenden.
- Draft-App: Play-Einrichtung fertigstellen oder `PLAY_RELEASE_STATUS=draft` setzen.
- Versionskonflikt: neue Action starten; bei bereits höherer manuell verwendeter Versionsnummer die Basis in `scripts/ci_prepare.py` erhöhen.
- Neuere Main-Version vorhanden: der alte Lauf veröffentlicht absichtlich nicht. Aktuellen Lauf verwenden.

Es werden keine automatischen Zahlungen, Produktionsfreigaben oder Umgehungen von Google-Prüfungen eingerichtet.

## Quellen

- https://developers.google.com/android-publisher/getting_started
- https://developers.google.com/android-publisher/api-ref/rest/v3/edits.bundles/upload
- https://developers.google.com/android-publisher/api-ref/rest/v3/edits.tracks/update
- https://developers.google.com/android-publisher/api-ref/rest/v3/edits/commit
