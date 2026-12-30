/**
 * 생애 단계의 조판 — 출생 | 사망 두 열, 묘소·안장지는 출생 아래.
 * 예전엔 날짜·장소·메모가 종류별로 온 폭 한 줄씩 서서 라벨 열 개가 세로로 이어졌고, 사망 정보가 세 곳에 흩어졌다.
 * 한 사람의 '언제·어디서·어떻게'를 묶음 하나에 모으고, 칸 이름은 묶음 안 왼쪽의 짧은 라벨로 줄인다.
 *
 * 폭 판단은 화면이 아니라 들어앉은 자리(컨테이너) — 전용 페이지와 등록 모달의 좁은 열이 같은 폼을 쓴다.
 */
import styled from 'styled-components'

import { Textarea } from '@/shared/ui/register-form-layout/register-form-layout.styles'

export const LifeLayout = styled.div`
  container: life-layout / inline-size;
  width: 100%;
  padding-top: 6px;
`

/** 생애를 한눈에 — 지도와 생애 막대. 아래 칸에 적는 대로 채워진다 */
export const LifeStage = styled.div`
  margin-bottom: 26px;
  border: 1px solid ${({ theme }) => theme.colors.border.default};
  border-radius: 14px;
  overflow: hidden;
`

export const LifeGrid = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 28px 40px;
  align-items: start;

  @container life-layout (min-width: 760px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    /* 사망 열이 길어도 묘소가 출생 바로 아래에 붙도록 남는 높이는 둘째 줄이 갖는다 */
    grid-template-rows: auto 1fr;

    & > [data-life-block='death'] {
      grid-column: 2;
      grid-row: 1 / span 2;
    }
  }
`

export const LifeBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
`

export const LifeBlockTitle = styled.h4`
  margin: 0 0 2px;
  padding-bottom: 8px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border.light};
  font-size: 14px;
  font-weight: 750;
  letter-spacing: -0.01em;
  line-height: 1.4;
  color: ${({ theme }) => theme.colors.text.primary};
`

/** 메모 칸 — 비었을 땐 한 줄, 쓰는 만큼 늘어난다(field-sizing 미지원 브라우저는 손잡이로) */
export const MemoArea = styled(Textarea)`
  min-height: 42px;
  max-height: 240px;
  field-sizing: content;
`

/** 짧은 라벨 | 칸 */
export const LifeLine = styled.div`
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr);
  column-gap: 8px;
  align-items: start;
  min-width: 0;
`

export const LifeLineLabel = styled.span<{ $chips?: boolean }>`
  /* 41px 칸과 30px 칩 줄에서 첫 줄 가운데에 맞춘다 */
  padding-top: ${({ $chips }) => ($chips ? 6 : 11)}px;
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.45;
  color: ${({ theme }) => theme.colors.text.secondary};
`

export const LifeLineBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
`
