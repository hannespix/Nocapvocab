"""Export the Android source project, excluding machine state and signing material."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
root=Path(__file__).resolve().parents[1]
out=root/'public/downloads/Vocapybara-Android.zip'
out.parent.mkdir(exist_ok=True)
with ZipFile(out,'w',ZIP_DEFLATED) as z:
    for path in sorted((root/'android').rglob('*')):
        if not path.is_file(): continue
        relative=path.relative_to(root/'android')
        if set(relative.parts)&{'.gradle','.idea','build','__pycache__','.git'}: continue
        if path.name in {'local.properties','key.properties'} or path.suffix in {'.jks','.keystore'}: continue
        z.write(path,'Vocapybara-Android/'+str(relative))
    if not (root/'android/web-integration/android-assetlinks.mjs').exists():
        z.write(root/'scripts/android-assetlinks.mjs','Vocapybara-Android/web-integration/android-assetlinks.mjs')
print(out)
