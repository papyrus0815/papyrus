import type { CompanyStatusValue } from './company.response'

export interface CreateCompanyDto {
  /** 회사 이름 */
  name: string
  /** 약칭/티커 (예: EIC, GE) */
  shortName?: string
  /** 현지어/원어 명칭 */
  localName?: string
  /** 회사 설명 */
  description?: string
  /** 상태 (미지정 시 ACTIVE) */
  status?: CompanyStatusValue
  /** 설립일 — 'YYYY'(연도만)·'YYYY-MM'(연월)·'YYYY-MM-DD'/ISO(일). 정밀도는 서버가 모양에서 파생 */
  foundedAt?: string
  /** 해산/폐업일 — foundedAt과 같은 규약 */
  dissolvedAt?: string
  /** 공식 웹사이트 */
  websiteUrl?: string
  /** 로고 URL */
  logoUrl?: string
  /** 자유 확장 필드 */
  extra?: unknown

  //--- 외래키 (선택)
  /** 창립자 인물 ID */
  founderId?: string
  /** 현대 국가 소속 ID */
  countryId?: string
  /** 역사적 국가 소속 ID */
  historicalCountryId?: string
  /** 본사 위치 도시 ID */
  headquartersCityId?: string
  /** 기존 Organization을 기업으로 승격(부착)할 때만 지정. 미지정 시 type=COMPANY Organization 자동 생성. */
  organizationId?: string
}
