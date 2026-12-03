import { RouteObject } from 'react-router-dom'

import { ROUTES } from '@/shared/constants/routes'

import { ReligionFormPage } from './religion-form.page'
import { ReligionsListPage } from './religions-list.page'

export const religionsRoutes: RouteObject[] = [
  {
    path: ROUTES.RELIGIONS,
    children: [
      { index: true, element: <ReligionsListPage /> },
      { path: 'new', element: <ReligionFormPage /> },
      { path: ':id/edit', element: <ReligionFormPage /> },
    ],
  },
]
