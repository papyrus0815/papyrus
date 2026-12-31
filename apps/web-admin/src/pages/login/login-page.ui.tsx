import { useEffect, useState } from 'react'

import { FiMoon, FiSun, FiVolume2, FiVolumeX } from 'react-icons/fi'

import { LoginFormFeature } from '@/features/auth/login'
import loginBgm from '@/shared/assets/sound/login bgm.mp3'
import { useBgm } from '@/shared/hooks/use-bgm.hook'
import { useBackgroundStore } from '@/shared/store/background.store'
import { useThemeStore } from '@/shared/styles/theme.store'
import { type MarkMood, PapyrusMark } from '@/shared/ui/papyrus-mark'

import * as S from './login-page.styles'

const SHELVES = [
  { title: '사건', note: '일어난 순서대로 잇고' },
  { title: '나라와 인물', note: '지도와 가계도로 펼치고' },
  { title: 'AI', note: '근거를 찾아 함께 씁니다' },
] as const

export default function LoginPage() {
  const setBackgroundEnabled = useBackgroundStore((state) => state.setEnabled)
  const { mode, toggleTheme } = useThemeStore()
  const [mood, setMood] = useState<MarkMood>('happy')

  const { volume, isMuted, handleVolumeChange, handleMuteToggle } = useBgm({
    src: loginBgm,
    initialVolume: 0.1,
  })

  useEffect(() => {
    setBackgroundEnabled(false)
  }, [setBackgroundEnabled])

  const themeLabel = mode === 'dark' ? '밝은 화면으로' : '어두운 화면으로'
  const soundLabel = isMuted ? '배경음악 켜기' : '배경음악 끄기'

  return (
    <S.Shell>
      <S.Cover aria-label="파피루스 소개">
        <PapyrusMark size={236} mood={mood} unrolls />
        <S.CoverTitle>역사를 펼치는 곳, 파피루스</S.CoverTitle>
        <S.Shelves>
          {SHELVES.map((shelf) => (
            <li key={shelf.title}>
              <strong>{shelf.title}</strong>
              {shelf.note}
            </li>
          ))}
        </S.Shelves>
      </S.Cover>

      <S.Entrance>
        <S.Tools role="group" aria-label="화면과 소리">
          <S.Volume
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={isMuted ? 0 : volume}
            onChange={handleVolumeChange}
            aria-label="배경음악 크기"
          />
          <S.Tool
            type="button"
            onClick={handleMuteToggle}
            aria-label={soundLabel}
            title={soundLabel}
          >
            {isMuted ? <FiVolumeX size={18} /> : <FiVolume2 size={18} />}
          </S.Tool>
          <S.Tool
            type="button"
            onClick={toggleTheme}
            aria-label={themeLabel}
            title={themeLabel}
          >
            {mode === 'dark' ? <FiSun size={18} /> : <FiMoon size={18} />}
          </S.Tool>
        </S.Tools>

        <S.Door>
          <S.SmallMark>
            <PapyrusMark size={66} mood={mood} unrolls />
          </S.SmallMark>
          <S.Hello>어서 오세요</S.Hello>
          <S.Question>오늘은 어떤 역사를 펼쳐 볼까요?</S.Question>
          <LoginFormFeature onMoodChange={setMood} />
        </S.Door>
      </S.Entrance>
    </S.Shell>
  )
}
