# Claude Code 작업 가이드 (Papyrus)

이 파일은 Claude Code 세션 시작 시 자동 로드됩니다. 팀 공통 규칙·컨벤션을 여기에 둡니다.

## Prisma 스키마

**`apps/api/prisma/schema.prisma`는 머지 결과물 — 직접 수정 금지.**

- 소스: `libs/db/prisma/*.prisma` (도메인별 분리 — 예: `person.prisma`, `government.prisma`, `event.prisma` 등)
- 머지 빌드: `npm run db:build` (내부적으로 `libs/db/prisma/build-schema.ts` 실행)
- 마이그레이션: `ts-node libs/db/prisma/run-migrate.ts <name>` — 빌드 + `prisma migrate dev` + `prisma generate` 통합
- `migrations/` 디렉토리에 SQL 파일 손으로 만들지 말 것 (도구로 `--create-only` 생성 후 필요 시 백필 UPDATE만 추가)

자세한 설명은 `libs/db/prisma/SCHEMA_SOURCE_OF_TRUTH.md` 참고.

**자주 실수하는 포인트**: `apps/api/prisma/schema.prisma`만 고치고 `db:build`를 돌리면 소스 파일(`libs/db/prisma/*.prisma`)이 덮어써 변경 내용이 사라짐. 반드시 소스 파일부터 수정할 것.

## SDK 재생성

- DTO·컨트롤러 변경 후: `npm run build:nestia` (루트에서)
- 생성 위치: `apps/api/src/api/functional/`
- 프론트에서 직접 import하지 않고 `apps/web-admin/src/shared/api/` 래퍼를 경유하는 패턴이 다수 — 래퍼도 함께 업데이트

## 개발자 작업 게시판 의무 기록 (`/dev-worklog`)

- **모든 기능 구현·개선·리팩터링·버그 수정 작업을 마칠 때마다** 정본 파일인 `apps/web-admin/src/pages/dev-worklog/dev-worklog.json` 배열 **맨 앞(최신순)** 에 완료 내역을 반드시 기록합니다.
- 각 항목 스키마:
  - `id`: `"wl-YYYYMMDD-NNN"` (고유 문자열)
  - `date`: `"YYYY-MM-DD"`
  - `title`: 작업 한 줄 제목
  - `category`: `"EVENT"` | `"COUNTRY"` | `"PERSON"` | `"POLITY"` | `"AI"` | `"UI_SYSTEM"` | `"INFRA"`
  - `status`: `"DONE"` | `"IN_PROGRESS"` | `"TODO"`
  - `summary`: 핵심 요약 (1~2문장)
  - `details`: 세부 변경 사항 문자열 배열
  - `files`: 주요 변경 파일/모듈 경로 배열
  - `commit`: 커밋 해시 또는 `null`
  - `author`: 에이전트/작성자명 (예: `"Claude"`, `"Antigravity"`)

## UI 디자인 금지 규칙

- 모달, AI 초안 배너(`AI 초안 반영됨`, `AI가 찾은 …`), 후보 블록, 카드 내부에 `border-left: 2px/3px solid ...` 같은 **좌측 색상 강조선을 사용하지 마세요.** 모든 카드는 4면 균일한 `1px solid` 플랫(AI Studio 스타일) 테두리로 통일합니다.
