/**
 * 인물 등록/수정 폼의 "생애" 탭.
 * - 출생(날짜·장소·메모) | 사망(날짜·여부·장소·유형·원인·메모) 두 묶음 + 묘소·안장지. 맨 위에 지도와 생애 막대
 * - 장소 칸은 PlaceFields가 만든 조각(places)을 받아 제 묶음에 놓는다
 * 부모(person-register-view)는 state·setters·errors와 setDeathStatus 헬퍼만 주입.
 */
import React from 'react'

import {
  FiAlertCircle,
} from 'react-icons/fi'
import { softFieldCss } from '@/shared/styles/soft-field'
import styled from 'styled-components'

import type { Era } from '@/shared/api/persons'
import { FormInput } from '@/shared/ui/form-input/form-input'

import {
  FONT,
  FieldError,
  inputFocusMixin,
  mobileInputFontMixin,
  CheckLabel,
} from '../_form-primitives'
import {
  KitChipGroup,
  KitChoiceChip,
} from '@/shared/ui/register-form-kit/register-form-kit'
import { DEATH_TYPE_GROUPS } from '../person-register-view.helpers'
import { InlineDateField } from './inline-date-field'
import {
  LifeBlock,
  LifeBlockTitle,
  LifeGrid,
  LifeLayout,
  LifeLine,
  LifeLineBody,
  LifeLineLabel,
  LifeStage,
  MemoArea,
} from './life-layout'
import { LifespanBar } from './lifespan-bar'
import type { PlaceSlots } from './place-fields'

export interface LifeSectionProps {
  fid: (key: string) => string
  // 출생
  birthEra: Era
  birthYear: string
  birthMonth: string
  birthDay: string
  isBirthDateUnknown: boolean
  setIsBirthDateUnknown: React.Dispatch<React.SetStateAction<boolean>>
  isBirthDateApproximate: boolean
  setIsBirthDateApproximate: React.Dispatch<React.SetStateAction<boolean>>
  setShowBirthDateModal: (v: boolean) => void
  setBirthEra: (era: Era) => void
  setBirthYear: (value: string) => void
  setBirthMonth: (value: string) => void
  setBirthDay: (value: string) => void
  // 사망
  deathEra: Era
  deathYear: string
  deathMonth: string
  deathDay: string
  isAlive: boolean
  isDeathDateUnknown: boolean
  isDeathDateApproximate: boolean
  setIsDeathDateApproximate: React.Dispatch<React.SetStateAction<boolean>>
  setShowDeathDateModal: (v: boolean) => void
  setDeathEra: (era: Era) => void
  setDeathYear: (value: string) => void
  setDeathMonth: (value: string) => void
  setDeathDay: (value: string) => void
  setDeathStatus: (status: 'alive' | 'deceased' | 'unknown') => void
  // 활동시기(floruit) — 생몰이 둘 다 미상일 때만 노출(생몰 폴백). 크기값 연도 문자열 + era.
  floruitStartYear: string
  floruitEndYear: string
  floruitEra: Era
  setFloruitStartYear: (value: string) => void
  setFloruitEndYear: (value: string) => void
  setFloruitEra: (era: Era) => void
  // 출생 상세
  birthNote: string
  setBirthNote: (v: string) => void
  // 사망 상세
  deathType: string
  deathCause: string
  deathNote: string
  setDeathType: (v: string) => void
  setDeathCause: (v: string) => void
  setDeathNote: (v: string) => void
  /** 출생일/사망일 드롭다운 달력이 열려 있는지 — 날짜 칸 포커스 링 유지용 */
  birthPickerOpen?: boolean
  deathPickerOpen?: boolean
  /** 출생지·사망지·묘소·지도 칸 */
  places: PlaceSlots
  // 검증·dirty
  errors: Record<string, string>
  markDirty: () => void
}

export function LifeSection({
  fid,
  birthEra,
  birthYear,
  birthMonth,
  birthDay,
  isBirthDateUnknown,
  setIsBirthDateUnknown,
  isBirthDateApproximate,
  setIsBirthDateApproximate,
  setShowBirthDateModal,
  setBirthEra,
  setBirthYear,
  setBirthMonth,
  setBirthDay,
  deathEra,
  deathYear,
  deathMonth,
  deathDay,
  isAlive,
  isDeathDateUnknown,
  isDeathDateApproximate,
  setIsDeathDateApproximate,
  setShowDeathDateModal,
  setDeathEra,
  setDeathYear,
  setDeathMonth,
  setDeathDay,
  setDeathStatus,
  floruitStartYear,
  floruitEndYear,
  floruitEra,
  setFloruitStartYear,
  setFloruitEndYear,
  setFloruitEra,
  birthNote,
  setBirthNote,
  deathType,
  deathCause,
  deathNote,
  setDeathType,
  setDeathCause,
  setDeathNote,
  places,
  errors,
  markDirty,
  birthPickerOpen,
  deathPickerOpen,
}: LifeSectionProps) {
  return (
    <LifeLayout>
      <LifeStage>
        {places.map}
        <LifespanBar
          birth={{
            era: birthEra,
            year: birthYear,
            month: birthMonth,
            day: birthDay,
            isUnknown: isBirthDateUnknown,
            isApproximate: isBirthDateApproximate,
          }}
          death={{
            era: deathEra,
            year: deathYear,
            month: deathMonth,
            day: deathDay,
            isUnknown: isDeathDateUnknown,
            isApproximate: isDeathDateApproximate,
          }}
          isAlive={isAlive}
        />
      </LifeStage>
      <LifeGrid>
        <LifeBlock data-life-block="birth" role="group" aria-labelledby={fid('life-birth')}>
          <LifeBlockTitle id={fid('life-birth')}>출생</LifeBlockTitle>
          <LifeLine>
            <LifeLineLabel aria-hidden>날짜</LifeLineLabel>
            <LifeLineBody>
                <InlineDateField
                  ariaLabel="출생일"
                  appearance="field"
                  anchorId={fid('birth-date')}
                  pickerOpen={birthPickerOpen}
                  era={birthEra}
                  year={birthYear}
                  month={birthMonth}
                  day={birthDay}
                  onEra={(era) => {
                    setBirthEra(era)
                    markDirty()
                  }}
                  onYear={(value) => {
                    setBirthYear(value)
                    markDirty()
                  }}
                  onMonth={(value) => {
                    setBirthMonth(value)
                    markDirty()
                  }}
                  onDay={(value) => {
                    setBirthDay(value)
                    markDirty()
                  }}
                  onOpenPicker={() => setShowBirthDateModal(true)}
                  disabled={isBirthDateUnknown}
                  disabledLabel="미상"
                  error={!!errors.birth}
                  ariaDescribedBy={
                    errors.birth ? fid('birth-err') : undefined
                  }
                />
              <LifeToggleRow>
                <CheckLabel>
                  <input
                    type="checkbox"
                    checked={isBirthDateUnknown}
                    onChange={() => {
                      setIsBirthDateUnknown((wasUnknown) => {
                        if (!wasUnknown) setIsBirthDateApproximate(false) // 미상↔추정 배타
                        return !wasUnknown
                      })
                      markDirty()
                    }}
                  />
                  미상
                </CheckLabel>
                <CheckLabel
                  $disabled={isBirthDateUnknown}
                  title="'약 1500년'처럼 추정 연도"
                >
                  <input
                    type="checkbox"
                    checked={isBirthDateApproximate}
                    disabled={isBirthDateUnknown}
                    onChange={() => {
                      setIsBirthDateApproximate((wasApproximate) => {
                        if (!wasApproximate) setIsBirthDateUnknown(false) // 미상↔추정 배타
                        return !wasApproximate
                      })
                      markDirty()
                    }}
                  />
                  추정 연도
                </CheckLabel>
              </LifeToggleRow>
              {errors.birth && (
                <FieldError id={fid('birth-err')} role="alert">
                  <FiAlertCircle size={13} />
                  {errors.birth}
                </FieldError>
              )}
            </LifeLineBody>
          </LifeLine>

          {/* 활동시기(floruit) — 생몰이 둘 다 미상일 때만. 생몰을 전혀 몰라도 활동 연대는 아는 고대·중세 인물용. */}
          {isBirthDateUnknown && isDeathDateUnknown && (
            <LifeLine>
              <LifeLineLabel>활동시기</LifeLineLabel>
              <LifeLineBody>
            <FloruitRow>
              <FloruitEraToggle role="group" aria-label="활동시기 기원">
                {(['AD', 'BC'] as const).map((era) => (
                  <SegmentItem
                    key={era}
                    type="button"
                    $selected={floruitEra === era}
                    aria-pressed={floruitEra === era}
                    onClick={() => {
                      setFloruitEra(era)
                      markDirty()
                    }}
                  >
                    {era === 'AD' ? '서기' : '기원전'}
                  </SegmentItem>
                ))}
              </FloruitEraToggle>
              <FloruitYearInput
                value={floruitStartYear}
                onChange={(event) => {
                  setFloruitStartYear(event.target.value.replace(/[^0-9]/g, ''))
                  markDirty()
                }}
                placeholder="시작 연도"
                inputMode="numeric"
                aria-label="활동시기 시작 연도"
              />
              <FloruitTilde>~</FloruitTilde>
              <FloruitYearInput
                value={floruitEndYear}
                onChange={(event) => {
                  setFloruitEndYear(event.target.value.replace(/[^0-9]/g, ''))
                  markDirty()
                }}
                placeholder="종료 연도"
                inputMode="numeric"
                aria-label="활동시기 종료 연도"
              />
            </FloruitRow>
            <FloruitHint>
              생몰을 전혀 모를 때 활동 연대만 기록 (예: 15세기 → 1401 ~ 1500)
            </FloruitHint>
              </LifeLineBody>
            </LifeLine>
          )}

          {places.birth}

          <LifeLine>
            <LifeLineLabel aria-hidden>메모</LifeLineLabel>
            <MemoArea
              value={birthNote}
              onChange={(changeEvent) => {
                setBirthNote(changeEvent.target.value)
                markDirty()
              }}
              placeholder="탄생 설화·유복자·조산 등"
              aria-label="출생 메모"
              rows={1}
            />
          </LifeLine>
        </LifeBlock>

        <LifeBlock data-life-block="death" role="group" aria-labelledby={fid('life-death')}>
          <LifeBlockTitle id={fid('life-death')}>사망</LifeBlockTitle>
          <LifeLine>
            <LifeLineLabel aria-hidden>날짜</LifeLineLabel>
            <LifeLineBody>
                <InlineDateField
                  ariaLabel="사망일"
                  appearance="field"
                  anchorId={fid('death-date')}
                  pickerOpen={deathPickerOpen}
                  era={deathEra}
                  year={deathYear}
                  month={deathMonth}
                  day={deathDay}
                  onEra={(era) => {
                    setDeathEra(era)
                    markDirty()
                  }}
                  onYear={(value) => {
                    setDeathYear(value)
                    markDirty()
                  }}
                  onMonth={(value) => {
                    setDeathMonth(value)
                    markDirty()
                  }}
                  onDay={(value) => {
                    setDeathDay(value)
                    markDirty()
                  }}
                  onOpenPicker={() => setShowDeathDateModal(true)}
                  disabled={isAlive || isDeathDateUnknown}
                  disabledLabel={isAlive ? '생존 중' : '일자 미상'}
                  error={!!errors.death}
                  ariaDescribedBy={
                    errors.death ? fid('death-err') : undefined
                  }
                />
              <LifeToggleRow>
                <Segmented3Way role="radiogroup" aria-label="사망 여부">
                  <Segmented3WayBtn
                    type="button"
                    role="radio"
                    aria-checked={isAlive}
                    $selected={isAlive}
                    onClick={() => setDeathStatus('alive')}
                  >
                    생존 중
                  </Segmented3WayBtn>
                  <Segmented3WayBtn
                    type="button"
                    role="radio"
                    aria-checked={!isAlive && !isDeathDateUnknown}
                    $selected={!isAlive && !isDeathDateUnknown}
                    onClick={() => setDeathStatus('deceased')}
                  >
                    사망
                  </Segmented3WayBtn>
                  <Segmented3WayBtn
                    type="button"
                    role="radio"
                    aria-checked={!isAlive && isDeathDateUnknown}
                    $selected={!isAlive && isDeathDateUnknown}
                    onClick={() => setDeathStatus('unknown')}
                  >
                    일자 미상
                  </Segmented3WayBtn>
                </Segmented3Way>
                {!isAlive && (
                  <CheckLabel
                    $disabled={isDeathDateUnknown}
                    title="'약 1500년'처럼 추정 연도"
                  >
                    <input
                      type="checkbox"
                      checked={isDeathDateApproximate}
                      disabled={isDeathDateUnknown}
                      onChange={() => {
                        setIsDeathDateApproximate((wasApproximate) => !wasApproximate)
                        markDirty()
                      }}
                    />
                    추정 연도
                  </CheckLabel>
                )}
              </LifeToggleRow>
              {/* 사망일 오류 — 출생>사망 역전 검증도 errs.death에 키잉되어 이 열에 귀속된다 */}
              {errors.death && (
                <FieldError id={fid('death-err')} role="alert">
                  <FiAlertCircle size={13} />
                  {errors.death}
                </FieldError>
              )}
            </LifeLineBody>
          </LifeLine>

          {places.death}

          {/* 사망 유형 — 날짜·유형을 적은 뒤에만 보이는 점진 공개. 그룹 이름은 aria-label로만 남긴다 */}
          {!isAlive &&
            (!!deathType || !!deathYear.trim() || isDeathDateUnknown) && (
              <LifeLine role="group" aria-labelledby={fid('death-type-label')}>
                <LifeLineLabel $chips id={fid('death-type-label')} aria-label="사망 유형">유형</LifeLineLabel>
                    <DeathTypeChips>
                      {DEATH_TYPE_GROUPS.map((group) => (
                        <DeathTypeGroup key={group.key} role="group" aria-label={group.label}>
                          {group.options.map((opt) => (
                            <DeathTypeChip
                              key={opt.value}
                              type="button"
                              aria-pressed={deathType === opt.value}
                              $selected={deathType === opt.value}
                              onClick={() => {
                                setDeathType(deathType === opt.value ? '' : opt.value)
                                markDirty()
                              }}
                            >
                              {opt.label}
                            </DeathTypeChip>
                          ))}
                        </DeathTypeGroup>
                      ))}
                    </DeathTypeChips>
              </LifeLine>
            )}

          {!isAlive && (
            <>
              <LifeLine>
                <LifeLineLabel aria-hidden>원인</LifeLineLabel>
                <FormInput
                  value={deathCause}
                  onChange={(changeEvent) => {
                    setDeathCause(changeEvent.target.value)
                    markDirty()
                  }}
                  placeholder="예: 노환, 폐렴"
                  aria-label="사망 원인"
                />
              </LifeLine>
              <LifeLine>
                <LifeLineLabel aria-hidden>메모</LifeLineLabel>
                <MemoArea
                  value={deathNote}
                  onChange={(changeEvent) => {
                    setDeathNote(changeEvent.target.value)
                    markDirty()
                  }}
                  placeholder="논란·맥락"
                  aria-label="사망 메모"
                  rows={1}
                />
              </LifeLine>
            </>
          )}
        </LifeBlock>

        {places.burial && (
          <LifeBlock data-life-block="burial" role="group" aria-labelledby={fid('life-burial')}>
            <LifeBlockTitle id={fid('life-burial')}>묘소·안장지</LifeBlockTitle>
            {places.burial}
          </LifeBlock>
        )}

      </LifeGrid>
    </LifeLayout>
  )
}

// ─── Styled (생애 섹션) — 메인 파일에서 그대로 옮김. 외부 노출 없음. ─────────

/** 날짜 아래 상태 토글 한 줄 — '출생일 미상·추정', '생존 중|사망|일자 미상 · 추정'. 좁으면 줄바꿈. */
const LifeToggleRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
`

// ─── 활동시기(floruit) ────────────────────────────────────────────────────────
const FloruitHint = styled.p`
  margin: 0;
  font-size: ${FONT.meta};
  color: ${({ theme }) => theme.colors.text.tertiary};
`

const FloruitRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
`

/** 활동시기 서기|기원전 — 사건 등록 폼 카테고리 칩과 같은 알약 */
const FloruitEraToggle = styled(KitChipGroup)``

/** 활동시기 연도 — 텍스트 입력(FormInput)과 같은 41px 칸 */
const FloruitYearInput = styled.input`
  box-sizing: border-box;
  width: 96px;
  height: 41px;
  padding: 0 12px;
  font-size: ${FONT.body};
  border-radius: 8px;
  color: ${({ theme }) => theme.colors.text.primary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255,255,255,0.03)' : '#f9fafb'};
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  ${mobileInputFontMixin}
  ${({ theme }) => inputFocusMixin(theme)}
  ${softFieldCss()}
`

const FloruitTilde = styled.span`
  color: ${({ theme }) => theme.colors.text.tertiary};
`

/** 활동시기 서기|기원전 항목 — 사건 등록 폼 카테고리 칩 */
const SegmentItem = KitChoiceChip

/** "사망 여부" 3-way 분기(생존 중·사망·일자 미상) — 사건 등록 폼 카테고리 칩 */
const Segmented3Way = styled(KitChipGroup)``

const Segmented3WayBtn = KitChoiceChip

const DeathTypeChips = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

/** 한 그룹의 칩 묶음 — 이름은 보조 기술에만, 줄바꿈은 칩 단위로 고르게 */
const DeathTypeGroup = styled.div`
  display: contents;
`

/** 사망 유형 알약 — 사건 등록 폼 카테고리 칩 */
const DeathTypeChip = KitChoiceChip

// Disclosure 카드·InlineFields·FieldError는 ../_form-primitives에서 import (중복 제거).
