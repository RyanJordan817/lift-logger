import { describe, expect, it, vi } from 'vitest'
import { createLiftLoggerApi } from './liftLoggerApi'

describe('createLiftLoggerApi', () => {
  it('adds the auth token and returns parsed JSON', async () => {
    const fetchImpl = vi.fn(
      (input: string | URL | Request, init?: RequestInit) =>
        Promise.resolve().then(() => {
          expect(input).toBe('https://api.test/exercises')
          expect(new Headers(init?.headers).get('Authorization')).toBe(
            'Bearer test-token'
          )
          return new Response(JSON.stringify([{ id: 'exercise-1' }]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        })
    )
    const request = createLiftLoggerApi({
      baseUrl: 'https://api.test',
      getToken: () => Promise.resolve('test-token'),
      fetchImpl,
    })

    await expect(request('/exercises')).resolves.toEqual([{ id: 'exercise-1' }])
  })

  it('uses the API error message for failed responses', async () => {
    const request = createLiftLoggerApi({
      baseUrl: 'https://api.test',
      getToken: () => Promise.resolve(null),
      fetchImpl: () =>
        Promise.resolve(
          new Response(JSON.stringify({ error: 'Exercise not found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          })
        ),
    })

    await expect(request('/exercises/missing')).rejects.toThrow(
      'Exercise not found'
    )
  })
})
