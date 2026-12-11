/**
 * 서버 오류를 사람이 읽는 문장으로 — 전역 예외 필터는 `{ error: { message } }`, Nest 기본은 `{ message }`로 준다.
 * 요청 래퍼가 응답 본문을 그대로 Error.message에 담으므로 JSON이면 메시지만 꺼낸다.
 */
export function readableErrorMessage(error: unknown, fallback = '요청을 처리하지 못했습니다.'): string {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  if (!raw) return fallback
  try {
    const parsed = JSON.parse(raw) as { message?: unknown; error?: { message?: unknown } }
    const message = parsed.error?.message ?? parsed.message
    if (typeof message === 'string' && message.trim()) return message
    if (Array.isArray(message) && message.length > 0) return message.join(', ')
    return fallback
  } catch {
    return raw
  }
}
