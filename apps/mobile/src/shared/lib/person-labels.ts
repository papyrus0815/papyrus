/** 별칭 종류 — 웹의 nickname-type-labels와 같은 말을 쓴다 */
export const NICKNAME_TYPE_LABELS: Record<string, string> = {
  EPITHET: '별명',
  POSTHUMOUS_NAME: '시호',
  TEMPLE_NAME: '묘호',
  COURTESY_NAME: '자(字)',
  ART_NAME: '호·아호',
  CHILDHOOD_NAME: '아명',
  BIRTH_NAME: '출생명',
  PEN_NAME: '필명',
  PET_NAME: '애칭',
  HONORIFIC: '존칭',
  COURT_TITLE: '궁호·관명',
  PSEUDONYM: '가명',
  PEJORATIVE: '멸칭·조롱',
  OTHER: '기타',
}

export const DEATH_TYPE_LABELS: Record<string, string> = {
  NATURAL: '자연사',
  ILLNESS: '병사',
  BATTLE: '전사',
  ASSASSINATION: '암살',
  EXECUTION: '처형',
  SUICIDE: '자결',
  ACCIDENT: '사고사',
  OTHER: '기타',
  UNKNOWN: '알 수 없음',
}
