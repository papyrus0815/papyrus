import { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios'

import { useSessionStore } from '@/entities/session/session.store'

import { createAuthenticatedAxiosClient } from './auth-axios'

jest.mock('./api-env', () => ({
  VITE_API_BASE_URL: 'http://localhost:8000',
}))

describe('createAuthenticatedAxiosClient', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    useSessionStore.getState().reset()
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('POST /government-positions/tenures 401 발생 시 /auth/refresh로 새 토큰을 받아 1회 재시도한다', async () => {
    useSessionStore.getState().setSession({
      token: 'expired-access-token',
      username: 'historian',
    })

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, accessToken: 'fresh-access-token' }),
    }) as unknown as typeof fetch

    const seenAuthHeaders: Array<string | undefined> = []
    let callCount = 0

    const mockAdapter: AxiosAdapter = async (config) => {
      callCount += 1
      const authHeader =
        typeof config.headers?.get === 'function'
          ? (config.headers.get('Authorization') as string | undefined)
          : (config.headers?.Authorization as string | undefined)
      seenAuthHeaders.push(authHeader)

      if (callCount === 1) {
        const response = {
          data: { statusCode: 401, message: 'Unauthorized' },
          status: 401,
          statusText: 'Unauthorized',
          headers: {},
          config,
        } as AxiosResponse
        throw new AxiosError(
          'Request failed with status code 401',
          'ERR_BAD_REQUEST',
          config,
          {},
          response,
        )
      }

      return {
        data: { id: 'tenure-1' },
        status: 201,
        statusText: 'Created',
        headers: {},
        config,
      }
    }

    const client = createAuthenticatedAxiosClient({
      baseURL: 'http://localhost:8000',
      adapter: mockAdapter,
    })

    const res = await client.post('/government-positions/tenures', {
      personId: 'person-1',
    })

    expect(res.data).toEqual({ id: 'tenure-1' })
    expect(callCount).toBe(2)
    expect(seenAuthHeaders).toEqual([
      'Bearer expired-access-token',
      'Bearer fresh-access-token',
    ])
    expect(useSessionStore.getState().token).toBe('fresh-access-token')
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('/auth/refresh가 { ok: false }를 반환하면 재시도하지 않고 401을 그대로 전파한다', async () => {
    useSessionStore.getState().setSession({
      token: 'expired-access-token',
      username: 'historian',
    })

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: false }),
    }) as unknown as typeof fetch

    let callCount = 0
    const mockAdapter: AxiosAdapter = async (config) => {
      callCount += 1
      const response = {
        data: { statusCode: 401, message: 'Unauthorized' },
        status: 401,
        statusText: 'Unauthorized',
        headers: {},
        config,
      } as AxiosResponse
      throw new AxiosError(
        'Request failed with status code 401',
        'ERR_BAD_REQUEST',
        config,
        {},
        response,
      )
    }

    const client = createAuthenticatedAxiosClient({
      baseURL: 'http://localhost:8000',
      adapter: mockAdapter,
    })

    await expect(
      client.post('/government-positions/tenures', { personId: 'person-1' }),
    ).rejects.toMatchObject({ response: { status: 401 } })
    expect(callCount).toBe(1)
  })
})
