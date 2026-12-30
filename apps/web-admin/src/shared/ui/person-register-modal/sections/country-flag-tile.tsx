/**
 * 국가 카드의 국기 자리 — 나라 그림 → 국기 → 중립 아이콘.
 * 역사 국가에 이어지는 현대 국가의 국기를 빌리지 않는다(소련에 후계국 하나의 국기가 붙는 식의 틀린 국기가 된다).
 */
import { useState } from 'react'

import { LuLandmark } from 'react-icons/lu'
import styled from 'styled-components'

import { getUploadImageUrl } from '@/shared/api/upload'

import type { CountryOptionSource } from '../country-search-options'

export function CountryFlagTile({ country }: { country: CountryOptionSource | null }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const upload = country?.thumbnailUrl
  const iso = country?.isoCode
  const src = upload
    ? getUploadImageUrl(upload) || upload
    : iso?.length === 2
      ? `https://flagcdn.com/w80/${iso.toLowerCase()}.png`
      : null
  return (
    <Tile aria-hidden>
      {src && src !== failedSrc ? (
        <img src={src} alt="" loading="lazy" onError={() => setFailedSrc(src)} />
      ) : (
        (country?.flagEmoji ?? <LuLandmark size={18} />)
      )}
    </Tile>
  )
}

const Tile = styled.span`
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  overflow: hidden;
  font-size: 26px;
  line-height: 1;
  color: ${({ theme }) => theme.colors.text.tertiary};
  background: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)'};

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`
