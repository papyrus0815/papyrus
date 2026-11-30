/**
 * 선거 등록 1단계 — 선거 유형 카드(사건 등록 모달의 '1 / 4 분야 선택'과 같은 조판).
 *
 * 예전엔 유형이 폼 한가운데 색 칩 여덟 개였다. 유형은 뒤 칸들(원 · 임기 · 의회 종료)의 쓰임을 정하는
 * 첫 결정이라 카드로 먼저 묻는다. 당시 헌정 체제에서 짐작되는 유형(입법부 없음 → 대선, 비례대표제 →
 * 비례)은 '추천' 표시만 하고 고르는 건 사람 몫이다.
 */
import React from 'react'

import { ELECTION_TYPE_OPTIONS } from '@/shared/api/election'

import { ELECTION_TYPE_TONE } from './politics-form/politics-form-parts'
import { RegisterKindStage, type RegisterKindCard } from './politics-form/register-kind-stage'

/** 유형 카드 문구 — 한 줄 설명 · 예시 */
export const ELECTION_TYPE_CARD_COPY: Record<string, { desc: string; examples: string }> = {
  PRESIDENTIAL_OR_HEAD: {
    desc: '국가원수·정부수반을 뽑는 선거',
    examples: '대통령 선거 · 총통 선거 · 간선 대선',
  },
  PARLIAMENTARY_CONSTITUENCY: {
    desc: '의회 의원을 지역구로 뽑는 총선',
    examples: '국회의원 총선거 · 하원 총선 · 제헌의회 선거',
  },
  PARLIAMENTARY_PROPORTIONAL: {
    desc: '정당 명부 득표로 의석을 나누는 선거',
    examples: '전국구 · 정당명부 비례대표 · 연동형 비례',
  },
  LOCAL: {
    desc: '시·도지사와 지방의회를 뽑는 선거',
    examples: '전국동시지방선거 · 주지사 선거 · 시의회 선거',
  },
  BY_ELECTION: {
    desc: '임기 중 빈자리를 채우거나 임기 중간에 치르는 선거',
    examples: '재·보궐선거 · 미국 중간선거',
  },
  PRIMARY: {
    desc: '정당이 후보를 정하는 당내 선거',
    examples: '대통령 후보 경선 · 프라이머리 · 코커스',
  },
  REFERENDUM_OR_PLEBISCITE: {
    desc: '헌법 개정·주요 정책을 직접 묻는 투표',
    examples: '개헌 국민투표 · 브렉시트 투표 · 신임 투표',
  },
  OTHER: {
    desc: '위 분류에 맞지 않는 선거',
    examples: '선거인단 선거 · 교황 선출 · 왕 선출',
  },
}

const ELECTION_TYPE_CARDS: RegisterKindCard[] = ELECTION_TYPE_OPTIONS.map((option) => ({
  value: option.value,
  label: option.label,
  desc: ELECTION_TYPE_CARD_COPY[option.value]?.desc ?? '',
  examples: ELECTION_TYPE_CARD_COPY[option.value]?.examples ?? '',
  ...ELECTION_TYPE_TONE[option.value],
}))

export function ElectionTypeStage({
  stepLabel,
  selectedType,
  recommendedType,
  recommendedReason,
  onSelect,
  onSkip,
  skipLabel,
}: {
  /** '1 / 3' */
  stepLabel: string
  /** 이미 고른 유형(다시 열었을 때 표시) — 처음이면 null */
  selectedType: string | null
  recommendedType: string | null
  /** 추천 근거(헌정 체제 이름) — 카드 title */
  recommendedReason?: string | null
  onSelect: (electionType: string) => void
  onSkip: () => void
  skipLabel: string
}) {
  return (
    <RegisterKindStage
      stepLabel={stepLabel}
      heading="선거 유형"
      cards={ELECTION_TYPE_CARDS}
      selectedValue={selectedType}
      recommendedValue={recommendedType}
      recommendedReason={recommendedReason}
      onSelect={onSelect}
      onSkip={onSkip}
      skipLabel={skipLabel}
    />
  )
}
