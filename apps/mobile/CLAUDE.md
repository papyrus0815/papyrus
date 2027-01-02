# Papyrus Mobile — 작업 가이드 (Native v2)

## 아키텍처 개요 (FSD 기반 React Native + Expo Router)

```
apps/mobile/
├── app/                          # Expo Router 화면 라우팅 계층
│   ├── _layout.tsx               # QueryClient · ThemeProvider · AuthGuard · 모달 스택
│   ├── login.tsx                 # 로그인 + API 서버 주소 실시간 전환
│   ├── search.tsx                # 통합 엔티티 검색 모달 (/entity-link-search)
│   ├── bookmarks.tsx             # 저장한 기록 보관함
│   ├── (tabs)/                   # 5탭 메인 네비게이션
│   │   ├── index.tsx             # 홈 (KPI · 빠른 등록 · 역사 속 오늘 · 주요 인물 · 최근 사건)
│   │   ├── events.tsx            # 사건 아카이브 (분야/구조/하위포함 필터 · 페이징)
│   │   ├── persons.tsx           # 인물 열전 (세기별 묶음 · 정렬/필터 시트)
│   │   ├── atlas.tsx             # 현대국가 · 역사국가 · 왕조/가문 3단 탐색기
│   │   └── profile.tsx           # 내 서재 · 테마 설정 · 서버 설정 · 로그아웃
│   ├── event/[id].tsx            # 사건 상세 + 하위 사건/참여국/참여인물/조약 + 삭제
│   ├── event/form.tsx            # 사건 생성 · 수정 풀 네이티브 폼 (BC/AD · 참여국/인물 · 이미지 업로드)
│   ├── person/[id].tsx           # 인물 상세 + 네이티브 SVG 가계도 + 재위/직위/사건 연보 + 삭제
│   ├── person/form.tsx           # 인물 생성 · 수정 풀 네이티브 폼 (BC/AD · 부모/국가/가문 피커 · 초상화 업로드)
│   ├── country/[id].tsx          # 현대 국가 상세
│   ├── historical-country/[id].tsx # 역사 국가 상세
│   └── dynasty/[id].tsx          # 왕조 · 가문 상세
└── src/
    ├── shared/
    │   ├── api/                  # fetch 기반 HTTP 클라이언트 · DTO 타입 · 도메인 API · Query Keys
    │   ├── theme/                # Obsidian & Parchment 다크/라이트 토큰 + 9대 사건 분야 팔레트
    │   ├── lib/                  # BC/AD 날짜 파서 · 성명 표기 · HTML 블록 파서 · SecureStore · 네비게이션 헬퍼
    │   └── ui/                   # 공용 네이티브 프리미티브 · 엔티티 검색 피커 모달 · 역사 날짜 입력기
    ├── entities/                 # 세션(Zustand) · 북마크(AsyncStorage) · 사건/인물 카드
    └── widgets/                  # 네이티브 SVG 가계도 (react-native-svg)
```

## 핵심 규칙

1. **디자인 토큰**: 하드코딩 색상 금지. 반드시 `useTheme()`의 `colors`와 `Space`, `Radii`, `Typography`, `EVENT_DOMAINS` 사용.
2. **라우팅**: `src/shared/lib/nav.ts`의 `nav.*` 헬퍼를 통해서만 화면 이동.
3. **데이터 동기화**: TanStack Query 키는 `src/shared/api/endpoints.ts`의 `qk`만 사용. 생성/수정/삭제 후 해당 도메인 키를 `invalidateQueries` 처리.
4. **인증 및 호스트**: JWT 토큰은 `expo-secure-store`에 저장되며, 개발 환경에서는 Expo 호스트 IP + `:8000`으로 자동 연결됨 (로그인/설정 화면에서 수동 오버라이드 가능).
5. **묻고 알리는 창**: 휴대폰 기본 `Alert` 금지. `showDialog(제목, 설명, 단추, 표정)`(`@/src/shared/ui/dialog`)을 쓰고, 새 `<Modal>`을 직접 만들면 그 안에 `<DialogHost />`를 둔다.
6. **모양**: 흰 종이 한 장 위에 여백과 글자 크기로만 나눈다. 묶음은 `DetailSection`(상자·제목 그림 없음), 줄은 `ListRow`, 고르는 칩은 `ChoiceChip`, 아래 탭 화면의 머리는 `TabHeader`. 칩·단추·검색칸·글자 얼굴에 테두리를 두르지 않고 옅은 바탕(`bg.subtle`)만 쓴다. 점선 칸 금지(`EmptySlot`). 굵기는 700까지.
