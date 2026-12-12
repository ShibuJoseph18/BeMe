const { withAndroidManifest, withDangerousMod, withPodfile } = require('@expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');
module.exports = function withPrivateStorage(config) {
  config = withPodfile(config, c => {
    const marker = 'use_expo_modules!';
    const declaration = "pod 'Relate', :podspec => '../modules/my-module/ios/Relate.podspec'";
    if (!c.modResults.contents.includes(declaration)) c.modResults.contents = c.modResults.contents.replace(marker, `${marker}\n  ${declaration}`);
    return c;
  });
  config = withAndroidManifest(config, c => {
    const app = c.modResults.manifest.application[0].$;
    app['android:allowBackup'] = 'false';
    app['android:fullBackupContent'] = '@xml/beme_backup_rules';
    app['android:dataExtractionRules'] = '@xml/beme_extraction_rules';
    return c;
  });
  return withDangerousMod(config, ['android', async c => {
    const dir = path.join(c.modRequest.platformProjectRoot, 'app/src/main/res/xml');
    fs.mkdirSync(dir, { recursive: true });
    const excludes = ['root', 'file', 'database', 'sharedpref', 'external', 'device_root', 'device_file', 'device_database', 'device_sharedpref'].map(domain => `<exclude domain="${domain}" path="."/>`).join('');
    fs.writeFileSync(path.join(dir, 'beme_backup_rules.xml'), `<full-backup-content>${excludes}</full-backup-content>`);
    fs.writeFileSync(path.join(dir, 'beme_extraction_rules.xml'), `<data-extraction-rules><cloud-backup>${excludes}</cloud-backup><device-transfer>${excludes}</device-transfer></data-extraction-rules>`);
    return c;
  }]);
};
