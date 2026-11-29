"""Upload one signed AAB through the official Google Play Publishing API.
Only the internal testing track is writable. No secret is printed or saved.
"""
import json
import os
from pathlib import Path
import sys
from urllib.parse import quote

PACKAGE = 'de.pix.nocapvocab'
BASE = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/' + PACKAGE
UPLOAD = 'https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/' + PACKAGE

class PublishError(Exception): pass

def release_body(code, status):
    if status not in ('draft', 'completed'): raise PublishError('Unsupported internal release status')
    code = int(code)
    if not 1 <= code <= 2100000000: raise PublishError('Invalid version code')
    return {'track':'internal','releases':[{'name':f'NoCapVocab {code}', 'versionCodes':[str(code)], 'status':status,
        'releaseNotes':[{'language':'de-DE','text':'Aktuelle NoCapVocab-Version mit Vokabeltraining, Lernreise und geteilten Tests.'}]}]}

def ensure_newer(code, tracks):
    existing = [int(v) for t in tracks.get('tracks',[]) for r in t.get('releases',[]) for v in r.get('versionCodes',[])]
    if existing and int(code) <= max(existing): raise PublishError('Version is not newer than the published tracks; start a new workflow run.')

def failure_hint(response):
    # Google may include project IDs, email addresses and console URLs.
    # Match known error identifiers and only print our own fixed messages.
    try:
        error = response.json()['error']
        details = error.get('details', []) + error.get('errors', [])
        reasons = {item.get('reason') for item in details if isinstance(item, dict)}
    except (KeyError, TypeError, ValueError, AttributeError):
        reasons = set()
    if reasons & {'SERVICE_DISABLED', 'accessNotConfigured'}:
        return 'Enable Google Play Developer API in the service account’s Cloud project.'
    if reasons & {'ACCESS_TOKEN_SCOPE_INSUFFICIENT', 'insufficientPermissions'}:
        return 'Check the Android Publisher OAuth scope and Play Console permissions.'
    if response.status_code == 403:
        return 'Check the service account’s Play Console access to de.pix.nocapvocab and testing releases.'
    return 'Check the app setup, publishing permissions and signing.'


def checked(session, method, url, *, stage, **kwargs):
    response = session.request(method, url, timeout=180, **kwargs)
    if not response.ok:
        raise PublishError(f'Google Play {stage} failed (HTTP {response.status_code}). {failure_hint(response)}')
    return response.json() if response.content else {}

def publish(session, bundle, code, status):
    edit = checked(session, 'POST', BASE+'/edits', stage='create edit', json={})['id']
    endpoint = BASE+'/edits/'+quote(str(edit),safe='')
    # All changes remain in one uncommitted edit until upload + track validation succeed.
    tracks = checked(session, 'GET', endpoint+'/tracks', stage='list tracks')
    ensure_newer(code,tracks)
    with open(bundle,'rb') as data:
        result = checked(session,'POST',UPLOAD+'/edits/'+quote(str(edit),safe='')+'/bundles',
            stage='upload bundle', params={'uploadType':'media'},
            headers={'Content-Type':'application/octet-stream'}, data=data)
    if int(result['versionCode']) != int(code): raise PublishError('Bundle version does not match CI version')
    checked(session, 'PUT', endpoint+'/tracks/internal', stage='update internal track', json=release_body(code,status))
    checked(session, 'POST', endpoint+':validate', stage='validate edit')
    checked(session, 'POST', endpoint+':commit', stage='commit edit')
    return code

def main(bundle):
    from google.oauth2 import service_account
    from google.auth.transport.requests import AuthorizedSession
    import requests
    if os.environ.get('GITHUB_REF') != 'refs/heads/main': raise PublishError('Only main may publish')
    if os.environ.get('GITHUB_EVENT_NAME') == 'pull_request': raise PublishError('Pull requests cannot publish')
    repo = os.environ['GITHUB_REPOSITORY']
    response = requests.get('https://api.github.com/repos/'+repo+'/git/ref/heads/main',
        headers={'Authorization':'Bearer '+os.environ['GH_TOKEN'],'Accept':'application/vnd.github+json'},timeout=30)
    response.raise_for_status()
    if response.json()['object']['sha'] != os.environ['GITHUB_SHA']:
        print('A newer main commit exists. Skipping the outdated Play upload.');return
    path = Path(bundle)
    if path.suffix != '.aab' or not path.is_file(): raise PublishError('Signed App Bundle is missing')
    credentials_json = os.environ.get('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON','')
    if not credentials_json: raise PublishError('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON is missing')
    credentials = service_account.Credentials.from_service_account_info(json.loads(credentials_json),
        scopes=['https://www.googleapis.com/auth/androidpublisher'])
    session = AuthorizedSession(credentials)
    code = publish(session,path,os.environ['NCV_VERSION_CODE'],os.environ.get('PLAY_RELEASE_STATUS','completed'))
    with open(os.environ['GITHUB_STEP_SUMMARY'],'a') as f:
        f.write(f'### Google Play internal testing updated\nVersion code: {code}\n')
    print(f'Google Play internal edit committed: version {code}')

if __name__ == '__main__':
    try: main(sys.argv[1])
    except PublishError as error:
        print(str(error),file=sys.stderr);sys.exit(1)
    except Exception as error:
        print(f'Play upload failed: {type(error).__name__}. Check configuration; no credentials were logged.',file=sys.stderr);sys.exit(1)
