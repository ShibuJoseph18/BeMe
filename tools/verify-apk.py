"""Inspect the built internal APK without requiring a connected device."""
from pathlib import Path
import hashlib
import json
import subprocess
import zipfile

root = Path(__file__).resolve().parent.parent
apk = root/'builds/BeMe-android-internal.apk'
with zipfile.ZipFile(apk) as archive:
    names = set(archive.namelist())
    assert 'assets/index.android.bundle' in names, 'Missing bundled app JavaScript'
    assert 'lib/arm64-v8a/librelate_ffi.so' in names, 'Missing ARM64 Relate engine'
    assert any(name.startswith('classes') and name.endswith('.dex') for name in names)
    bundle = archive.read('assets/index.android.bundle')
    assert b'startFileRecordingAsync' in bundle, 'Missing native voice recording call'
    assert b'input_audio' in bundle, 'Missing approved transcription request'
    assert b'Memory graph' in bundle, 'Missing actual datastore graph screen'
    assert b'persona-shibu-2026-11-01-to-12-12-v1' not in bundle, 'Demo dataset must not ship in this fresh build'
    for capability in [b'microsoft/mai-transcribe-2.5', b'audio/transcriptions', b'Transcribe and send', b'Getting to know you', b'Goals', b'Gentle nudges', b'organizeLife', b'traverseGraph', b'compact', b'Agent checks', b'Test the live agent']:
        assert capability in bundle, f'Missing feature in app bundle: {capability!r}'
    assert any(b'Lexpo/modules/audio/AudioStream;' in archive.read(name)
               for name in names if name.endswith('.dex')), 'Missing native audio stream'
tools = root/'.toolchains/android-sdk/build-tools/37.0.0'
subprocess.run([str(tools/'apksigner'), 'verify', str(apk)], check=True)
manifest = subprocess.check_output([str(tools/'aapt2'), 'dump', 'xmltree', str(apk), '--file', 'AndroidManifest.xml'], text=True)
assert 'android.permission.RECORD_AUDIO' in manifest
assert 'android.permission.FOREGROUND_SERVICE_MICROPHONE' not in manifest
assert 'android.permission.INTERNET' in manifest
assert 'android.permission.POST_NOTIFICATIONS' in manifest
assert 'dev.beme.companion' in manifest
assert 'allowBackup' in manifest and any('allowBackup' in line and '=false' in line for line in manifest.splitlines())
result = {
    'artifact': str(apk.relative_to(root)), 'bytes': apk.stat().st_size,
    'sha256': hashlib.sha256(apk.read_bytes()).hexdigest(),
    'signature_verified': True, 'embedded_js': True, 'arm64_relate': True,
    'voice_and_graph_bundled': True, 'native_audio_stream': True,
    'microphone_permission': True, 'background_microphone_service': False,
    'demo_dataset_bundled': b'One more reel' in bundle,
    'device_tested': False, 'live_model_tested': False,
}
(root/'builds/verification.json').write_text(json.dumps(result, indent=2)+'\n')
print(json.dumps(result, indent=2))
