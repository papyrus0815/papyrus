import {
  type LoaderFunctionArgs,
  type RouteObject,
  redirect,
} from 'react-router-dom'

import { pathKeys } from '@/shared/router'
import { EVENT_FORM_PARAM } from '@/widgets/event-form/model/use-event-register-modal-url'

/**
 * `/events/:eventId/edit` → `/events/:eventId` 흡수.
 *
 * 상세가 이미 **폼과 같은 필드를 전부** 인라인 편집한다:
 *  제목·기간·위치·요약·카테고리(detail-hero) / 키워드(detail-network) /
 *  관련 국가(detail-actors) / 이미지 CRUD·대표 지정(detail-appendix).
 * 서버는 `thumbnail`을 `isPrimary` 이미지에서 파생하므로(event.controller.ts) 폼의
 * '썸네일'도 상세의 대표 이미지 지정과 같은 것을 가리킨다 — 즉 이 라우트에는 **고유
 * 기능이 하나도 없었고**, 같은 필드를 고치는 세 번째 표면이었다.
 *
 * 라우트 자체는 남긴다 — 외부 링크·북마크가 404가 되지 않도록.
 */
const editRedirect = ({ params }: LoaderFunctionArgs) =>
  redirect(pathKeys.events.detail(params.eventId ?? ''))

/**
 * 🗺️ Events 페이지 라우트 설정
 *
 * 목록·상세는 콘텐츠 영역(ContentLayout) 안에 있고, 좌측 사건 목록 사이드바는
 * 레이아웃(ContentAreaShell)이 소유한다 — 목록↔상세를 오가도 사이드바가 유지된다.
 * 등록은 페이지가 아니라 모달(EventRegisterModal)이다.
 */
export const eventPageRoute: RouteObject = {
  path: 'events',
  children: [
    {
      // /events — 사건 리스트(catalog).
      index: true,
      lazy: async () => {
        // 진입 시 마지막 설정 복원은 라우트 컴포넌트가 한다(EventsCatalogRoute 주석 참고)
        const { EventsCatalogRoute } = await import('./list/events.page')
        return { Component: EventsCatalogRoute }
      },
    },
    {
      path: ':eventId',
      // 단일·묶음 모두 상세 한 지면 — 묶음은 전개 자리에 하위 사건, '조망' 탭에 하위 전부의 집계
      lazy: async () => {
        const { default: EventDetailPage } = await import('./detail/event-detail.page')
        return { Component: EventDetailPage }
      },
    },
  ],
}

/**
 * 예전 등록 페이지 주소 → 사건 목록 위의 등록 모달(`?eventForm=new`).
 *
 * 등록 페이지는 없앴다 — 앱 안의 진입점은 모두 `EventRegisterModal`을 연다. 주소만 남겨 외부
 * 링크·북마크가 404가 되지 않게 한다. 예전 쿼리 프리필(seriesId·domain 등)은 넘기지 않는다
 * — 목록 호스트는 열림만 URL에 싣는다(useEventRegisterModalUrl).
 */
const createRedirect = () =>
  redirect(`${pathKeys.events.root()}?${EVENT_FORM_PARAM}=new`)

/** 콘텐츠 영역 밖(좌측 목록 없음)에 두는 사건 라우트 — 지금은 옛 주소를 넘기는 것뿐 */
export const eventFormRoutes: RouteObject[] = [
  {
    path: 'events/create',
    loader: createRedirect,
  },
  {
    // 수정은 상세 인라인 편집으로 흡수 — 위 editRedirect 주석 참고.
    path: 'events/:eventId/edit',
    loader: editRedirect,
  },
]
