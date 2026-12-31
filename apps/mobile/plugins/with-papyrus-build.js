const { withAndroidManifest, withAppBuildGradle } = require('expo/config-plugins');

/**
 * AndroidManifest.xml의 <application>에 android:usesCleartextTraffic 속성을 명시적으로 반영합니다.
 * (Expo SDK 54 기본 app.json 필드만으로는 prebuild 시 AndroidManifest에 반영되지 않아
 *  실기기 Release APK에서 HTTP 로컬/사설망 API 연결이 차단되는 문제를 방지)
 */
function withAndroidCleartextTraffic(config, allowCleartext) {
  return withAndroidManifest(config, (modConfig) => {
    const mainApp = modConfig.modResults.manifest.application?.[0];
    if (mainApp) {
      mainApp.$ = mainApp.$ || {};
      mainApp.$['android:usesCleartextTraffic'] = allowCleartext ? 'true' : 'false';
    }
    return modConfig;
  });
}

/**
 * android/app/build.gradle에 프로덕션 업로드 키스토어 서명을 주입합니다.
 * - apps/mobile/credentials/keystore.properties (expo prebuild --clean 에도 보존됨),
 *   android/keystore.properties, 또는 PAPYRUS_UPLOAD_* 환경변수를 순서대로 탐색합니다.
 * - 키스토어가 설정되어 있으면 signingConfigs.upload 로 정식 서명 (Google Play 업로드 가능)
 * - 키스토어가 없으면 signingConfigs.debug 로 폴백 (즉시 로컬 APK 빌드 및 스마트폰 직접 설치 가능)
 * - EAS Cloud Build의 signingConfigs.release 주입과 충돌하지 않도록 'upload' 이름을 사용합니다.
 */
function withAndroidReleaseSigning(config) {
  return withAppBuildGradle(config, (modConfig) => {
    if (modConfig.modResults.language !== 'groovy') {
      return modConfig;
    }

    let contents = modConfig.modResults.contents;

    if (!contents.includes('PAPYRUS_UPLOAD_STORE_FILE')) {
      const propsLoaderBlock = [
        '',
        '// Papyrus Release Keystore Loader (../credentials/keystore.properties, keystore.properties, or env vars)',
        'def papyrusCredsFile = rootProject.file("../credentials/keystore.properties")',
        'def papyrusLocalKeystorePropsFile = papyrusCredsFile.exists() ? papyrusCredsFile : rootProject.file("keystore.properties")',
        'def papyrusKeystoreProps = new Properties()',
        'if (papyrusLocalKeystorePropsFile.exists()) {',
        '    papyrusLocalKeystorePropsFile.withInputStream { stream -> papyrusKeystoreProps.load(stream) }',
        '}',
        'def papyrusUploadStoreFile = papyrusKeystoreProps.getProperty("storeFile") ?: System.getenv("PAPYRUS_UPLOAD_STORE_FILE")',
        'def papyrusUploadStorePassword = papyrusKeystoreProps.getProperty("storePassword") ?: System.getenv("PAPYRUS_UPLOAD_STORE_PASSWORD")',
        'def papyrusUploadKeyAlias = papyrusKeystoreProps.getProperty("keyAlias") ?: System.getenv("PAPYRUS_UPLOAD_KEY_ALIAS")',
        'def papyrusUploadKeyPassword = papyrusKeystoreProps.getProperty("keyPassword") ?: System.getenv("PAPYRUS_UPLOAD_KEY_PASSWORD")',
        '',
      ].join('\n');

      contents = contents.replace(/android\s*\{/, `${propsLoaderBlock}android {`);

      contents = contents.replace(
        /signingConfigs\s*\{\s*debug\s*\{[\s\S]*?\}\s*\}/,
        (match) => {
          const uploadBlock = [
            '        upload {',
            '            if (papyrusUploadStoreFile) {',
            '                def candidateFile = new File(papyrusUploadStoreFile)',
            '                storeFile candidateFile.isAbsolute() ? candidateFile : rootProject.file(papyrusUploadStoreFile)',
            '                storePassword papyrusUploadStorePassword',
            '                keyAlias papyrusUploadKeyAlias',
            '                keyPassword papyrusUploadKeyPassword',
            '            }',
            '        }',
          ].join('\n');
          return match.replace(/\}\s*$/, `${uploadBlock}\n    }`);
        },
      );

      contents = contents.replace(
        /release\s*\{([\s\S]*?)signingConfig\s+signingConfigs\.debug/,
        'release {$1signingConfig papyrusUploadStoreFile ? signingConfigs.upload : signingConfigs.debug',
      );
    }

    modConfig.modResults.contents = contents;
    return modConfig;
  });
}

module.exports = function withPapyrusBuild(config, props = {}) {
  const allowCleartext = props.allowCleartext !== false;
  let nextConfig = withAndroidCleartextTraffic(config, allowCleartext);
  nextConfig = withAndroidReleaseSigning(nextConfig);
  return nextConfig;
};
