import { createAuthenticatedAxiosClient } from '@/shared/api/auth-axios'

const apiClient = createAuthenticatedAxiosClient()

export interface NotificationItem {
  id: string
  title: string
  preview?: string
  time: string
  unread: boolean
  ownerType?: string
  /** 변경의 초점이 된 하위 리소스(예: BIOGRAPHY). 보조 칩 표시용. */
  subResourceType?: string
  /** 변경을 수행한 사용자 표시명 */
  actorName?: string
  recordId?: string
}

export const notificationsApi = {
  getList: async (params?: { limit?: number; unreadOnly?: boolean }): Promise<NotificationItem[]> => {
    const { data } = await apiClient.get<NotificationItem[]>('/notifications', { params })
    return Array.isArray(data) ? data : []
  },

  markRead: async (id: string): Promise<void> => {
    await apiClient.patch(`/notifications/${id}/read`)
  },

  markAllRead: async (): Promise<void> => {
    await apiClient.patch('/notifications/read-all')
  },
}
