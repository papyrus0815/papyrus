import React, { Suspense, useEffect, useState } from 'react'

import {
  Outlet,
  RouterProvider,
  createBrowserRouter,
  redirect,
  useRouteError,
} from 'react-router-dom'

// Spinner는 사용하지 않으므로 import 제거
import { useSessionStore } from '@/entities/session/session.store'
// FSD 구조에 맞는 static imports (지연 로딩 제거)
import { dashboardRoute } from '@/pages/dashboard/dashboard.route'
import { dynastyRoute } from '@/pages/dynasty/dynasty.route'
import { personGroupsRoutes } from '@/pages/person-groups/person-groups.route'
import { ethnicitiesRoutes } from '@/pages/ethnicities/ethnicities.route'
import { religionsRoutes } from '@/pages/religions/religions.route'
import {
  organizationFormRoutes,
  organizationsPageRoute,
} from '@/pages/organizations/organizations.route'
import { companiesRoutes } from '@/pages/companies/companies.route'
import { sourcesRoutes } from '@/pages/sources/sources.route'
import { aiCopilotRoute } from '@/pages/ai-copilot/ai-copilot.route'
import { devWorklogRoute } from '@/pages/dev-worklog/dev-worklog.route'
import { treatiesRoutes } from '@/pages/treaties/treaties.route'
import { governmentRoutes } from '@/pages/government/government.route'
import { politicalPartiesPageRoute } from '@/pages/political-parties/political-parties.route'
import { militaryRoutes } from '@/pages/military/military.route'
import { weaponsRoutes } from '@/pages/weapons/weapons.route'
import { companyCategoriesRoutes } from '@/pages/company-categories/company-categories.route'
import { eventFormRoutes, eventPageRoute } from '@/pages/events/event-route'
import { countryRoute } from '@/pages/country/country.route'
import { continentsRoute } from '@/pages/continents/continents.route'
import { headsOfStateRoute } from '@/pages/heads-of-state/heads-of-state.route'
import {
  personFormRoutes,
  personsTimelineRoutes,
} from '@/pages/persons-timeline/persons-timeline.route'
import { timelineViewsRoutes } from '@/pages/timeline-views/timeline-views.route'
import ContentLayout from '@/widgets/content-layout/content-layout.ui'
import { layoutLoader } from '@/pages/layout/layout.loader'
import Layout from '@/pages/layout/layout.ui'
import { genealogyRoute } from '@/pages/genealogy/genealogy.route'
import { leaderboardRoute } from '@/pages/leaderboard/leaderboard.route'
import { walletRoute } from '@/pages/wallet/wallet.route'
import { collectionRoute } from '@/pages/collection/collection.route'
import { profileRoute } from '@/pages/profile/profile.route'
import { publicProfileRoute } from '@/pages/public-profile/public-profile.route'
import { loginPageRoute } from '@/pages/login/login-page.route'
import { page404Route } from '@/pages/page-404/page-404.route'
// history, panels 제거됨 (연관 위젯 파일 정리)
import { ServiceManagerPage } from '@/pages/services/service-manager.page'
import { pathKeys } from '@/shared/router'
import {
  legacyHistoryRedirectRoute,
  legacyDynastyRedirectRoutes,
  legacyPersonsRedirectRoutes,
} from './legacy-redirects'

/**
 * 🚀 클라이언트 사이드 전용 라우터 컴포넌트
 * SSR/Hydration 문제를 완전히 방지
 */
function ClientRouter({
  router,
}: {
  router: ReturnType<typeof createAppRouter>
}) {
  // React Router v7에서 hydration 문제를 방지하기 위해 조건부 렌더링
  const [isReady, setIsReady] = useState(true) // 즉시 렌더링으로 변경

  useEffect(() => {
    // 이미 true로 설정되어 있으므로 추가 로직 불필요
    setIsReady(true)
  }, [])

  // React Router v7에서 권장하는 방식으로 렌더링
  try {
    // RouterProvider 대신 더 안전한 방식 사용
    return (
      <Suspense fallback={null}>
        <div
          data-router-ready="true"
          suppressHydrationWarning
          style={{ display: 'contents' }}
        >
          <RouterProvider router={router} fallbackElement={null} />
        </div>
      </Suspense>
    )
  } catch (error) {
    // hydration 오류 발생 시 fallback 표시
    // Router hydration error, showing fallback

    return null
  }
}

/**
 * 🚀 Redux Persist 상태 복구 후 라우터를 활성화하는 컴포넌트.
 *
 * 로컬 스토리지에서 사용자 인증 정보 등이 로드되기 전에
 * 페이지가 렌더링되어 발생하는 문제를 방지함.
 */
export function BootstrappedRouter() {
  const [router, setRouter] = useState<ReturnType<
    typeof createAppRouter
  > | null>(() => {
    // 초기 렌더링 시 즉시 라우터 생성 (SSR/클라이언트 체크)
    if (typeof window !== 'undefined') {
      return createAppRouter()
    }
    return null
  })

  useEffect(() => {
    // 라우터가 없으면 생성 (fallback)
    if (!router && typeof window !== 'undefined') {
      const zustandReady = useSessionStore.persist?.hasHydrated?.() ?? true

      if (zustandReady) {
        setRouter(createAppRouter())
      } else {
        // Zustand hydration 대기
        const offFinishHydration =
          useSessionStore.persist?.onFinishHydration?.(() => {
            setRouter(createAppRouter())
          }) || (() => {})
        return offFinishHydration
      }
    }
  }, [router])

  // 라우터가 준비되면 앱 렌더링
  if (!router) {
    return null
  }

  return <ClientRouter router={router} />
}

/**
 * 🗺️ 앱 라우트 설정.
 * React Router v7에 맞게 최적화됨.
 */
const appRouterConfig = [
  {
    // 최상위 에러 바운더리. 모든 자식 라우트의 에러를 위로 전달.
    errorElement: <BubbleError />,
    children: [
      {
        // 로그인 등 레이아웃을 사용하지 않는 공개 라우트 그룹
        element: <Outlet />,
        children: [
          loginPageRoute,
          {
            // 서비스 관리 페이지 (독립 페이지)
            path: 'services',
            element: <ServiceManagerPage />,
          },
          // 전체 가계도 (독립 전체화면)
          genealogyRoute,
        ],
      },
      {
        // 메인 레이아웃을 공유하는 라우트 그룹 (정적 임포트로 전환)
        element: <Layout />,
        loader: layoutLoader,
        /**
         * layoutLoader는 sessionApi.refresh()를 호출해 매 navigation마다 ms~수백ms
         * 지연을 만든다. React Router v6/v7은 기본적으로 모든 URL 변경 시 loader를
         * 재실행하므로, /events → /persons 같은 *layout 내부 이동*에서도 매번
         * 재실행되어 "URL은 바뀌는데 화면이 안 바뀐다"는 체감 끊김을 만들었다.
         * Layout group 내부 이동에서는 재검증 생략 → 첫 마운트 시만 인증 확인.
         * (만료된 세션은 다음 API 호출에서 401로 잡혀 자체 처리.)
         */
        shouldRevalidate: () => false,
        /* 첫 진입에 로더(세션 확인)가 도는 동안 그릴 것 — 비워 두면 라우터가 매 진입 콘솔 경고를 낸다.
           인증 확인은 수백 ms라 빈 화면으로 충분하다(각 페이지는 자기 로딩 화면을 따로 갖는다). */
        HydrateFallback: () => null,
        children: [
          // 루트: 홈 (Dashboard)
          dashboardRoute,
          // AI 규범·조약·사료 인텔리전스 스튜디오 (풀폭)
          aiCopilotRoute,
          // 개발자 작업 목록 게시판 (풀폭)
          devWorklogRoute,
          // 사건 옛 주소 넘기기(/events/create → 등록 모달, /events/:id/edit → 상세)
          ...eventFormRoutes,
          // 인물 등록/수정 풀 페이지 폼 — /persons-timeline/* URL이지만 ContentLayout 셸 없음
          ...personFormRoutes,
          // 게이미피케이션 리더보드
          leaderboardRoute,
          // 파피 상점 (지갑·구매)
          walletRoute,
          // 유물관 (수집·진열)
          collectionRoute,
          // 내 프로필 (계정 정보·등급·뱃지)
          profileRoute,
          // 공개 프로필 (타 사용자) — /profile/:accountId
          publicProfileRoute,
          // 기구·조직 풀폭 폼 라우트
          ...organizationFormRoutes,
          // 민족 라우트 (CRUD)
          ...ethnicitiesRoutes,
          // 종교 라우트 (CRUD)
          ...religionsRoutes,
          // 기업 카테고리 라우트 (CRUD)
          ...companyCategoriesRoutes,
          /**
           * 콘텐츠 영역 — 좌측 목록 사이드바를 갖는 지면 전부.
           *
           * ContentLayout이 두 가지를 준다: `--header-height` 오프셋·스크롤 컨테이너와,
           * **단일 ContentAreaShell**(좌측 사이드바 + Outlet). 셸이 이 라우트에 붙어 있어야
           * 지면을 옮겨도 사이드바가 재마운트되지 않는다 — 지면마다 각자 셸을 열면 매번
           * 통째로 다시 만들어진다.
           * 어느 경로에 어떤 사이드바가 붙는지는 ContentAreaShell 한 곳에서 정한다.
           */
          {
            element: <ContentLayout />,
            children: [
              countryRoute,
              continentsRoute,
              headsOfStateRoute,
              ...personsTimelineRoutes,
              ...timelineViewsRoutes,
              dynastyRoute,
              ...personGroupsRoutes,
              ...companiesRoutes,
              organizationsPageRoute,
              ...treatiesRoutes,
              ...governmentRoutes,
              politicalPartiesPageRoute,
              ...militaryRoutes,
              ...weaponsRoutes,
              ...sourcesRoutes,
              eventPageRoute,
            ],
          },
          // 레거시 redirect (북마크 흡수용 — 별도 파일에서 관리)
          legacyHistoryRedirectRoute,
          ...legacyDynastyRedirectRoutes,
          ...legacyPersonsRedirectRoutes,
        ],
      },
      {
        // 📄 메인 레이아웃을 사용하지 않는 페이지 그룹 (e.g. 404)
        element: <Outlet />,
        children: [page404Route],
      },
      {
        // ❓ 정의되지 않은 모든 경로를 404 페이지로 리디렉션
        path: '*',
        loader: async () => redirect(pathKeys.page404()),
      },
    ],
  },
]

/** 라우터 인스턴스 생성 함수 */
const createAppRouter = () => createBrowserRouter(appRouterConfig)

/**
 * 💥 React Router의 에러를 상위 React ErrorBoundary로 전달(bubble up)하는 역할.
 *
 * React Router v6.4+의 `errorElement`는 자체적으로 에러를 처리하므로,
 * 이 컴포넌트가 없으면 전역 ErrorBoundary가 라우터 에러를 감지하지 못함.
 * `useRouteError`로 에러를 잡아서 다시 `throw`하는 트릭을 사용.
 */
function BubbleError() {
  const error = useRouteError()

  if (error) {
    throw error
  }

  return null
}
