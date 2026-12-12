# Agent Guidelines (Papyrus)

이 저장소에서 작업하는 모든 AI 코딩 에이전트(Antigravity, Claude Code, Cursor, Codex 등)는 `CLAUDE.md`와 아래 공통 규칙을 항상 준수합니다.

## 1. 개발자 작업 게시판 의무 기록 (`/dev-worklog`)

- **기능 추가·개선·버그 수정·리팩터링 작업을 완료할 때마다** 반드시 `apps/web-admin/src/pages/dev-worklog/dev-worklog.json` 배열의 **맨 앞(최신순)** 에 작업 내역을 추가하세요.
- 필수 필드: `id` (`"wl-YYYYMMDD-NNN"`), `date` (`"YYYY-MM-DD"`), `title`, `category` (`"EVENT" | "COUNTRY" | "PERSON" | "POLITY" | "AI" | "UI_SYSTEM" | "INFRA"`), `status` (`"DONE" | "IN_PROGRESS" | "TODO"`), `summary`, `details` (배열), `files` (배열), `commit` (문자열 또는 `null`), `author`.
- 웹 화면(`/dev-worklog`, 좌측 사이드바 **작업 게시판**) 및 백엔드 `/dev-worklog` API와 이 JSON 정본이 직접 연동됩니다.

## 2. UI 스타일 규칙 (`border-left` 강조선 금지)

- 사건 등록 모달, 인물 등록 모달, AI 초안 배너(`AI 초안 반영됨`, `AI가 찾은 …`), 미등록 후보 카드 등 **카드·배너 내부에 `border-left` 색상 강조선(`2px/3px solid`)을 쓰지 마세요.**
- 항상 4면 균일 `1px solid` 플랫(AI Studio 규격) 테두리를 사용합니다.

## 3. Prisma 스키마 & 코드 규칙

- `apps/api/prisma/schema.prisma`는 병합 산출물이므로 직접 편집하지 말고 `libs/db/prisma/*.prisma` 수정 후 `npm run db:build`를 실행하세요.
- TypeScript/TSX 코드에서 한 글자 변수명(`p`, `e`, `i`, `c`, `x` 등)은 ESLint `no-restricted-syntax`로 금지되어 있으므로 의미 있는 식별자를 사용하세요.
