/**
 * 사건 참여 인물에 실을 국가 — 인물 API 응답은 역사 국가만 있는 인물의 `countryId`에도 같은 역사 국가 id를
 * 채워 준다(표시용 합침). 그 값을 현대 국가로 보내면 사건 생성이 외래키 오류(P2003)로 실패하고,
 * 서버가 사건 본체·참여국만 저장한 채 남겨 '인물 없는 사건'이 생긴다. 같으면 현대 국가는 뺀다.
 */
export function relatedPersonCountryFields(person: {
  countryId?: string | null
  historicalCountryId?: string | null
}): { countryId?: string; historicalCountryId?: string } {
  const historicalCountryId = person.historicalCountryId || undefined
  const countryId =
    person.countryId && person.countryId !== historicalCountryId
      ? person.countryId
      : undefined
  return {
    ...(countryId ? { countryId } : {}),
    ...(historicalCountryId ? { historicalCountryId } : {}),
  }
}
