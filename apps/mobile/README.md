# Papyrus Mobile (Native)

Papyrus 역사 아카이브의 **React Native (Expo SDK 54)** 네이티브 모바일 애플리케이션입니다.

## 주요 기능

- **홈 · 대시보드**: 아카이브 통계, 역사 속 오늘(`GET /events/on-this-day`), 빠른 사건/인물 등록, 통합 검색
- **사건 아카이브 (CRUD)**: 9대 분야(정치·외교·군사·경제·사회·문화·종교·과학기술·기타) 및 39종 세부 유형 필터, BC/AD 연대기 입력, 참여국·참여인물·단락 편집, 대표 이미지 업로드
- **인물 열전 (CRUD)**: 동·서양 성명 표기, 세기별 그룹화, 시호·묘호·별칭 편집, 부모·국가·왕조 검색 피커, 초상화 업로드, **네이티브 SVG 가계도**
- **국가 · 역사국가 · 왕조 탐색**: 현대 주권국, 역사적 정치체(`STATE`·`REGIME`·`PERIOD`), 왕조/가문 계보 및 소속 인물·사건 연동
- **서재 · 테마 · 서버 전환**: 오프라인 즉시 열람 가능한 북마크, 옵시디언 다크 / 파치먼트 라이트 테마, 실시간 API 서버 주소 전환 및 `/health` 연결 진단

## 개발 실행 방법

1. 루트에서 API 서버 실행 (`:8000`):
   ```bash
   # 에뮬레이터 연결 시
   npm run serve:api
   # 실제 스마트폰(동일 Wi-Fi) 연결 시
   npm run serve:api:lan
   ```
2. 모바일 개발 서버 실행:
   ```bash
   npm run serve:mobile
   ```

## 업데이트 소식 쓰기

APK를 만들기 전에 `release-notes.json` 맨 앞에 달라진 점을 적으면(`at`은 만드는 시각보다 앞) 업데이트 창과 앱 받기 페이지에 나옵니다.

## 실기기 설치(APK/IPA) 및 스토어 출시 빌드

루트 디렉터리에서 아래 명령어로 단독 설치 파일 및 스토어 번들을 생성할 수 있습니다. 자세한 절차는 [DEPLOYMENT.md](./DEPLOYMENT.md)를 참고하세요.

```bash
# Android 스마트폰 직접 설치용 APK 빌드 (apps/mobile/build-artifacts/papyrus-v2.0.0.apk)
npm run mobile:apk

# USB 연결된 Android 기기에 APK 즉시 설치
npm run mobile:install

# Google Play 출시용 업로드 키스토어 생성 및 AAB 번들 빌드
npm run mobile:keystore
npm run mobile:aab

# Expo EAS Cloud 빌드 (iOS 실기기 IPA / 스토어 배포)
npm run mobile:eas:ios
npm run mobile:eas:prod
```
