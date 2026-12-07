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

describe('createLiftLoggerApi edge cases', () => {
  const jsonResponse = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })

    it('sends no Authorization header when signed out', async () => {
      let sentHeaders: Headers | undefined
      const request = createLiftLoggerApi({
        baseUrl: 'https://api.test',
        getToken: () => Promise.resolve(null),
        fetchImpl: (_input, init) => {
          sentHeaders = new Headers(init?.headers)
          return Promise.resolve(jsonResponse([]))
        },
      })

      await request('/exercises')
      expect(sentHeaders?.has('Authorization')).toBe(false)
    })

    it('passes the method, body and existing headers through', async () => {
      let sentInit: RequestInit | undefined
      const request = createLiftLoggerApi({
        baseUrl: 'https://api.test',
        getToken: () => Promise.resolve('test-token'),
        fetchImpl: (_input, init) => {
          sentInit = init
          return Promise.resolve(jsonResponse({ id: 'set-1' }, 201))
        },
      })

      await request('/sets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reps: 5 }),
      })

      const headers = new Headers(sentInit?.headers)
      expect(sentInit?.method).toBe('POST')
      expect(sentInit?.body).toBe('{"reps":5}')
      expect(headers.get('Content-Type')).toBe('application/json')
      expect(headers.get('Authorization')).toBe('Bearer test-token')
    })

    it('falls back to the status code when the error body is not json', async () => {
      const request = createLiftLoggerApi({
        baseUrl: 'hhtps://app.test',
        getToken: () => Promise.resolve(null),
        fetchImpl: () => 
          Promise.resolve(
            new Response('<html>BAd Gateway</html>', { status: 502 })
          ),
      })

      await expect(request('/exercises')).rejects.toThrow('Request failed with status 502')
    })

    it('returns null for a successful response with no body', async () => {
      const request = createLiftLoggerApi({
        baseUrl: 'hhtps://app.test',
        getToken: () => Promise.resolve(null),
        fetchImpl: () => 
          Promise.resolve(
            new Response(null, { status: 204 })
          ),
      })

      await expect(request('/sets/set-1')).resolves.toBeNull()
    })
})