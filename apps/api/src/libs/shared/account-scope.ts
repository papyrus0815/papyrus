import { getActorAccountId } from './actor-context'

type OwnedOrShared = { OR: Array<{ accountId: string | null }> }

/**
 * 계정 범위 조회 조건 — 내가 등록한 것 + 주인 없는 공유 자료(accountId NULL, 시드 등).
 * 다른 계정이 등록한 것은 빠진다. 계정을 모르면 공유 자료만 남는다.
 *
 * `OR`를 쓰므로 다른 `OR` 조건과 같은 객체에 펼치지 말고 `AND: [ ... ]`로 묶는다.
 */
export function ownedOrShared(
  accountId: string | null | undefined = getActorAccountId(),
): OwnedOrShared {
  return { OR: [{ accountId: null }, ...(accountId ? [{ accountId }] : [])] }
}

/**
 * 자체 소유자 없이 국가에 딸린 자료(부처·의회)의 계정 범위 — 국가의 주인을 따른다.
 * 역사 국가가 있으면 그쪽이 주인이다(현대 국가는 묶어 보이기용으로 함께 채워질 뿐이다).
 */
export function polityOwnedOrShared(accountId: string | null | undefined = getActorAccountId()) {
  const scope = ownedOrShared(accountId)
  return {
    OR: [
      { historicalCountry: scope },
      { historicalCountryId: null, country: scope },
      { historicalCountryId: null, countryId: null },
    ],
  }
}
