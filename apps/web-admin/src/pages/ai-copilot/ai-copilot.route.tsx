import type { RouteObject } from 'react-router-dom'

import { AiCopilotPage } from './ai-copilot.page'

export const aiCopilotRoute: RouteObject = {
  path: 'ai-copilot',
  element: <AiCopilotPage />,
}
