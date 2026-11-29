"""CI setup. Never prints credentials or writes them into build artifacts."""
import base64
import os
from pathlib import Path
import sys

SIGNING_KEYS = ('NCV_KEYSTORE_BASE64', 'NCV_STORE_PASSWORD', 'NCV_KEY_ALIAS', 'NCV_KEY_PASSWORD')

def version_code(run_number, attempt):
    run, attempt = int(run_number), int(attempt)
    if run < 1 or not 1 <= attempt < 100:
        raise ValueError('Invalid workflow run number/attempt')
    code = 100000 + run * 100 + attempt
    if code > 2100000000:
        raise ValueError('Android version code limit reached')
    return code

def signing_file():
    return Path(os.environ['RUNNER_TEMP']) / 'nocapvocab-upload.jks'

def write_env(values):
    with open(os.environ['GITHUB_ENV'], 'a') as f:
        for key, value in values.items():
            if '\n' in str(value) or '\r' in str(value):
                raise ValueError('Invalid environment value')
            f.write(f'{key}={value}\n')

def main(command):
    if command == 'version':
        run, attempt = os.environ['GITHUB_RUN_NUMBER'], os.environ['GITHUB_RUN_ATTEMPT']
        write_env({'NCV_VERSION_CODE': version_code(run, attempt), 'NCV_VERSION_NAME': f'1.0.{run}.{attempt}'})
    elif command == 'signing':
        supplied = [bool(os.environ.get(k)) for k in SIGNING_KEYS]
        if not all(supplied):
            with open(os.environ['GITHUB_OUTPUT'], 'a') as f: f.write('ready=false\n')
            if any(supplied): raise ValueError('Signing is incomplete. Configure all four NCV signing secrets.')
            print('No release signing configured. A test APK will still be built.')
            return
        data = base64.b64decode(os.environ['NCV_KEYSTORE_BASE64'], validate=True)
        if not 100 <= len(data) <= 1000000: raise ValueError('Invalid keystore size')
        path = signing_file()
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, 'wb') as f: f.write(data)
        write_env({'NCV_KEYSTORE': str(path)})
        with open(os.environ['GITHUB_OUTPUT'], 'a') as f: f.write('ready=true\n')
    elif command == 'cleanup':
        signing_file().unlink(missing_ok=True)
    else: raise ValueError('Unknown command')

if __name__ == '__main__':
    try: main(sys.argv[1])
    except Exception as error:
        print(f'CI preparation failed: {type(error).__name__}', file=sys.stderr)
        sys.exit(1)
