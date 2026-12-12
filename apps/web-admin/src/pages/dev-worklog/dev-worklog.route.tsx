import type { RouteObject } from 'react-router-dom'

import { DevWorklogPage } from './dev-worklog.page'

export const devWorklogRoute: RouteObject = {
  path: 'dev-worklog',
  element: <DevWorklogPage />,
}
