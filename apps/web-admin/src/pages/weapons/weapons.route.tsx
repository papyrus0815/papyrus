import { type RouteObject } from 'react-router-dom'

import { WeaponDetailPage } from './weapon-detail.page'
import { WeaponsCatalogPage } from './weapons-catalog.page'

/** /weapons — 병기·장비 총람과 상세. 군사(부대 편제, /military)와 따로 둔다. */
export const weaponsRoutes: RouteObject[] = [
  {
    path: 'weapons',
    children: [
      { index: true, element: <WeaponsCatalogPage /> },
      { path: ':kindSlug/:weaponId', element: <WeaponDetailPage /> },
    ],
  },
]
