/**
 * 전역 내비게이션 항목 정의 — 상단 헤더와 좌측 레일이 같은 목록을 쓰도록 분리했다.
 *
 * 항목: 국가·사건·인물·저원·군사·병기·가문·민족·집단·대륙·종교·수장 비교·수장 지도·정부·정당·국제기구·조약·기업.
 * 인물은 대시보드 메뉴에서 오지만 순서상 사건 다음이라 따로 끼워 넣는다.
 */
import React, { useMemo } from 'react'

import {
  FiAward,
  FiBookOpen,
  FiBriefcase,
  FiColumns,
  FiCompass,
  FiCrosshair,
  FiFileText,
  FiFlag,
  FiGlobe,
  FiLayers,
  FiMap,
  FiShare2,
} from 'react-icons/fi'
import { useNavigate } from 'react-router-dom'

import { useClickSound } from '@/shared/hooks/use-click-sound.hook'
import { pathKeys } from '@/shared/router'
import { DASHBOARD_MENU_ITEMS } from '@/widgets/content-shell/model/dashboard-menu-items'

export interface NavItemSpec {
  key: string
  label: string
  icon: React.ReactNode
  onClick?: () => void
  active?: boolean
}

/**
 * @param pathname 현재 경로 — 호출부가 넘긴다. 여기서 useLocation을 부르면 `?event=` 같은
 *   **쿼리만 바뀌어도** 레일 전체가 다시 그려졌다(사건 목록에서 행 하나 누를 때마다).
 */
export function useNavItems(pathname: string): NavItemSpec[] {
  const navigate = useNavigate()
  const playClickSound = useClickSound()

  return useMemo(() => {
    const go = (path: string) => () => {
      playClickSound()
      navigate(path)
    }

    const dashboardItemToSpec = (
      item: (typeof DASHBOARD_MENU_ITEMS)[number],
    ): NavItemSpec => {
      const Icon = item.icon
      return {
        key: `dashboard-${item.id}`,
        label: item.label,
        icon: (
          <span style={{ width: 18, height: 18, display: 'inline-flex' }}>
            <Icon />
          </span>
        ),
        onClick: go(item.path),
        active: item.matchPath(pathname),
      }
    }

    const personItem = DASHBOARD_MENU_ITEMS.find((item) => item.id === 'person')
    const restDashboardItems = DASHBOARD_MENU_ITEMS.filter(
      (item) => item.id !== 'person',
    )

    return [
      {
        key: 'countries',
        label: '국가',
        icon: <FiMap size={18} />,
        onClick: go(pathKeys.country()),
        // 국가 브라우즈(/country)와 상세(/country/:id/*) 모두 활성 표시
        active: /^\/country(\/|$)/.test(pathname),
      },
      {
        key: 'events',
        label: '사건',
        icon: <FiLayers size={18} />,
        onClick: go('/events'),
        active: pathname.startsWith('/events'),
      },
      ...(personItem ? [dashboardItemToSpec(personItem)] : []),
      /* 병기·장비는 군사(부대 편제)와 따로 두되, 레일에서는 군사 바로 아래에 선다 */
      ...restDashboardItems.flatMap((item) => {
        const spec = dashboardItemToSpec(item)
        if (item.id !== 'military') return [spec]
        return [
          spec,
          {
            key: 'weapons',
            label: '병기·장비',
            icon: <FiCrosshair size={18} />,
            onClick: go(pathKeys.weapons.list()),
            active: /^\/weapons(\/|$)/.test(pathname),
          },
        ]
      }),
      {
        key: 'continents',
        label: '대륙',
        icon: <FiGlobe size={18} />,
        onClick: go(pathKeys.continents()),
        active: pathname.startsWith('/continents'),
      },
      {
        key: 'religions',
        label: '종교',
        icon: <FiBookOpen size={18} />,
        onClick: go(pathKeys.religions.list()),
        active: pathname.startsWith('/religions'),
      },
      {
        key: 'heads-of-state',
        label: '수장 비교',
        icon: <FiAward size={18} />,
        onClick: go(pathKeys.headsOfState()),
        // 지도(/heads-of-state/atlas)는 별도 메뉴라 여기서는 제외
        active:
          pathname.startsWith('/heads-of-state') &&
          !pathname.startsWith('/heads-of-state/atlas'),
      },
      {
        key: 'heads-of-state-atlas',
        label: '수장 지도',
        icon: <FiCompass size={18} />,
        onClick: go(pathKeys.headsOfStateAtlas()),
        active: pathname.startsWith('/heads-of-state/atlas'),
      },
      {
        key: 'government',
        label: '정부·내각',
        icon: <FiColumns size={18} />,
        onClick: go(pathKeys.government.list()),
        active: pathname.startsWith('/government'),
      },
      {
        key: 'political-parties',
        label: '정당',
        icon: <FiFlag size={18} />,
        onClick: go(pathKeys.politicalParties.list()),
        active: pathname.startsWith('/political-parties'),
      },
      {
        key: 'organizations',
        label: '국제·기구',
        icon: <FiShare2 size={18} />,
        onClick: go('/organizations?view=international'),
        active: pathname.startsWith('/organizations'),
      },
      {
        key: 'treaties',
        label: '조약',
        icon: <FiFileText size={18} />,
        onClick: go(pathKeys.treaties.list()),
        active: pathname.startsWith('/treaties'),
      },
      {
        key: 'companies',
        label: '기업',
        icon: <FiBriefcase size={18} />,
        onClick: go('/companies'),
        active: pathname.startsWith('/companies'),
      },
    ]
  }, [pathname, navigate, playClickSound])
}
