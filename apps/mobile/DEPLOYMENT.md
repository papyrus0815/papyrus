# Papyrus Mobile — 실기기 설치 및 앱스토어·플레이스토어 배포 가이드

이 문서는 `apps/mobile` (Expo SDK 54 / React Native) 애플리케이션을 **실제 스마트폰(Android / iPhone)에 직접 설치**하거나 **Google Play Store 및 Apple App Store에 정식 출시**하는 전체 절차를 안내합니다.

---

## 1. API 서버 준비 (스마트폰에서 서버 접속하기)

모바일 기기에서 단독 설치된 앱(APK/IPA)은 PC의 `localhost`에 접근할 수 없으므로 아래 두 가지 방식 중 하나를 사용합니다.

### A. 동일 Wi-Fi 내 로컬 개발 PC 서버에 연결할 때
1. 루트 디렉터리에서 외부 인터페이스 바인딩(`0.0.0.0:8000`)으로 API 서버를 실행합니다:
   ```bash
   npm run serve:api:lan
   ```
2. PC의 내부 IP 주소를 확인합니다 (macOS: `ipconfig getifaddr en0`, 예: `192.168.0.15`).
3. 스마트폰 앱 실행 후 **로그인 화면 하단 `API 서버`** 패널(실기기 첫 실행 시 자동 펼침)에 `192.168.0.15:8000`을 입력하고 **`연결 확인`** → **`적용`**을 누릅니다.

### B. 클라우드/운영 서버 도메인을 앱 빌드에 기본 내장할 때
`apps/mobile/.env` (또는 `eas.json`의 `env`)에 운영 API 주소를 지정하고 빌드하면 사용자가 별도 주소를 입력하지 않아도 즉시 운영 서버에 연결됩니다:
```dotenv
EXPO_PUBLIC_API_BASE_URL=https://api.your-domain.com
```

---

## 2. Android 스마트폰 직접 설치 (로컬 APK 즉시 빌드)

이 Mac에 설치된 OpenJDK 21과 Android SDK를 자동 감지하여 클라우드 대기 없이 로컬에서 단독 실행 가능한 Release APK를 생성합니다.

```bash
# 1) 단독 실행 APK 빌드 (출력: apps/mobile/build-artifacts/papyrus-v2.0.0.apk)
npm run mobile:apk

# (선택) 최신 64비트 스마트폰 전용 고속 빌드
npm run mobile:apk:arm64

# 2-A) USB 디버깅으로 연결된 Android 기기에 즉시 설치
npm run mobile:install

# 2-B) 또는 생성된 apps/mobile/build-artifacts/papyrus-v2.0.0.apk 파일을
#      구글 드라이브 / 카카오톡 / 파일 전송으로 스마트폰에 보내 직접 설치
```

---

## 3. iPhone (iOS) 실기기 설치 및 App Store / TestFlight 배포 (EAS Cloud)

macOS에 무거운 Xcode를 설치하지 않아도 **Expo EAS Cloud Build**를 통해 클라우드에서 iOS `.ipa`를 빌드하고 QR 코드로 아이폰에 설치하거나 TestFlight에 바로 업로드할 수 있습니다.

### 사전 준비
- [Expo 계정](https://expo.dev) (무료 생성 가능)
- 실기기 아이폰 설치 또는 스토어 배포 시: **Apple Developer Program 멤버십** ($99/년)

### 실행 명령어
```bash
# 1) 최초 1회 Expo 로그인 및 프로젝트 연결
cd apps/mobile
npx eas-cli login
npx eas-cli init

# 2) 아이폰 실기기 직접 설치용(Ad-Hoc Internal Distribution) 빌드
#    실행 중 Apple 계정 로그인 시 기기 UDID 등록 링크/QR 코드가 자동 생성됩니다.
npm run mobile:eas:ios

# 3) App Store Connect / TestFlight 정식 배포용 IPA 빌드
npx eas-cli build --platform ios --profile production

# 4) 빌드 완료된 바이너리를 TestFlight / App Store Connect에 제출
npx eas-cli submit --platform ios --profile production
```

> **반영 완료된 Apple 심사 필수 항목 (`app.json` / `app.config.ts`)**
> - **1024×1024 불투명 RGB 아이콘** (`hasAlpha: no` — `ITMS-90717` 리젝 방지)
> - **Apple Privacy Manifest (`PrivacyInfo.xcprivacy`)** (`ITMS-91053` 필수 API 사유 코드 `CA92.1`, `C617.1`, `35F9.1`, `E174.1` 선언 완료)
> - **수출 규정 암호화 면제** (`ITSAppUsesNonExemptEncryption: false` — 매 업로드 시 수출 규정 설문 생략)
> - **한국어 권한 안내 문구** (`NSPhotoLibraryUsageDescription`, `NSCameraUsageDescription`)

---

## 4. Google Play Store 정식 출시 절차 (`.aab` App Bundle)

Google Play Console에 앱을 등록하려면 Debug 키가 아닌 **프로덕션 업로드 키스토어(Upload Keystore)**로 서명된 `.aab` 파일이 필요합니다.

### 로컬에서 `.aab` 생성하기
```bash
# 1) 최초 1회 프로덕션 업로드 키스토어 생성
#    -> apps/mobile/credentials/papyrus-upload-key.jks 및 keystore.properties 생성
#    -> 주의: 생성된 credentials/ 폴더는 Git에 커밋되지 않으므로 반드시 별도 백업하세요!
npm run mobile:keystore

# 2) 정식 서명된 Google Play 업로드용 AAB 번들 빌드
#    -> 출력: apps/mobile/build-artifacts/papyrus-v2.0.0.aab
npm run mobile:aab
```

### 또는 EAS Cloud에서 Android 빌드·제출하기
```bash
# 클라우드에서 EAS 관리형 키스토어로 AAB 빌드
npx eas-cli build --platform android --profile production

# Google Play Console Internal 트랙 자동 제출
npx eas-cli submit --platform android --profile production
```

> **반영 완료된 Google Play 심사 필수 항목**
> - 불필요 민감 권한 자동 차단 (`RECORD_AUDIO`, `SYSTEM_ALERT_WINDOW` 제거 완료)
> - Android 13+ 어댑티브 아이콘 및 모노크롬 테마 아이콘 규격 적용
> - `versionCode: 20000` (`version: 2.0.0`) 시맨틱 버전 관리

---

## 5. 스토어 출시 전 최종 체크리스트

1. **운영 API HTTPS 도메인 지정**: 스토어 심사용 빌드 전 `apps/mobile/.env` 또는 `eas.json`의 `production.env`에 `EXPO_PUBLIC_API_BASE_URL=https://...` 설정 (심사관 테스트 계정 제공 필요).
2. **개인정보처리방침 URL 준비**: Google Play Console 및 App Store Connect 모두 웹에서 접근 가능한 개인정보처리방침 URL 입력이 필수입니다.
3. **고유 번들 ID 확인**: 현재 `com.papyrus.mobile`로 설정되어 있으며, 스토어에 동일 패키지명이 이미 선점된 경우 `apps/mobile/app.json`의 `ios.bundleIdentifier` 및 `android.package`만 원하는 도메인 역순 ID로 변경한 뒤 빌드하면 됩니다.
