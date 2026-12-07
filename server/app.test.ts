import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import type { PrismaClient } from '@prisma/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from './app.js'

const USER_ID = 'user-1'

function createFakePrisma() {
    return {
        exercise: {
            create: vi.fn(),
            findMany: vi.fn(),
            findFirst: vi.fn(),
            findUnique: vi.fn(),
            deleteMany: vi.fn(),
        },
        set: {
            create: vi.fn(),
            findMany: vi.fn(),
            deleteMany: vi.fn(),
        },
    }
}

type FakePrisma = ReturnType<typeof createFakePrisma>

let prisma: FakePrisma
let currentUserId: string | null
let server: Server
let baseUrl: string

beforeEach(async () => {
    prisma = createFakePrisma()
    currentUserId = USER_ID
    vi.spyOn(console, 'log').mockImplementation(() => undefined)

    const app = createApp({
        prisma: prisma as unknown as PrismaClient,
        authenticationMiddleware: (req, res, next) => {
            next()
        },
        getUserId: () => currentUserId,
    })

    server = await new Promise<Server>((resolve) => {
        const listening = app.listen(0, () => {
            resolve(listening)
        })
    })

    const { port } = server.address() as AddressInfo
    baseUrl = `http://localhost:${String(port)}`
})

afterEach(async () => {
    vi.restoreAllMocks()
    await new Promise<void>((resolve) => {
        server.close(() => {
            resolve()
        })
    })
})

async function call(method: string, path: string, body?: unknown) {
    const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
    })
    const data: unknown = await response.json()
    return { status: response.status, data }
}

describe('public route', () => {
    it('GET /health works without a signed-in user', async () => {
        currentUserId = null
        const { status, data } = await call('GET', '/health')
        expect(status).toBe(200)
        expect(data).toEqual({ status: 'ok' })
    })
})

describe('authentication', () => {
    it.each([
        ['GET', '/exercises'],
        ['POST', '/exercises'],
        ['DELETE', '/exercises/abc'],
        ['GET', '/sets'],
        ['POST', '/sets'],
        ['GET', '/sets/getMax?exerciseId=abc'],
        ['DELETE', '/sets/abc'],
        ['GET', '/epley'],
    ])('%s %s returns 401 when not signed in', async (method, path) => {
        currentUserId = null
        const { status, data } = await call(method, path)
        expect(status).toBe(401)
        expect(data).toEqual({ error: 'Authentication required' })
        expect(prisma.exercise.findMany).not.toHaveBeenCalled()
        expect(prisma.set.findMany).not.toHaveBeenCalled()
    })
})

describe('POST /exercises', () => {
    it('trims the name and saves it for the signed-in user', async () => {
        prisma.exercise.create.mockResolvedValue({ id:'ex-1', name: 'Bench Press' })

        const { status, data } = await call('POST', '/exercises', {
            name: '  Bench Press  ',
            userId: 'someone-else',
        })

        expect(status).toBe(200)
        expect(data).toEqual({ id: 'ex-1', name: 'Bench Press' })
        expect(prisma.exercise.create).toHaveBeenCalledWith({
            data: { name: 'Bench Press', userId: USER_ID },
        })
    })

    it('returns 409 for a duplicate execise name', async () => {
        prisma.exercise.create.mockRejectedValue(
            Object.assign(new Error('unique constraint'), { code: 'P2002' })
        )
        const { status, data } = await call('POST', '/exercises', { name: 'Bench Press' })
        expect(status).toBe(409)
        expect(data).toEqual({ error: 'An exercise with this name already exists' })
    })

    it('returns 500 for unexpected database errors', async () => {
        prisma.exercise.create.mockRejectedValue(new Error('connection lost'))
        const { status } = await call('POST', '/exercises', { name: 'Bench Press' })
        expect(status).toBe(500)
    })
})

describe('GET /exercises', () => {
    it("only asks for the signed-in user's exercises", async () => {
        prisma.exercise.findMany.mockResolvedValue([{ id: 'ex-1' }])
        const { status, data } = await call('GET', '/exercises')
        expect(status).toBe(200)
        expect(data).toEqual([{ id: 'ex-1' }])
        expect(prisma.exercise.findMany).toHaveBeenCalledWith({
            where: { userId: USER_ID },
            orderBy: { createdAt: 'desc' },
        })
    })
})

describe('DELETE /exercises/:id', () => {
    it("only deletes the signed-in user's exercise", async () => {
        prisma.exercise.deleteMany.mockResolvedValue({ count: 1 })
        const { status, data } = await call('DELETE', '/exercises/ex-1')
        expect(status).toBe(200)
        expect(data).toEqual({ success: true })
        expect(prisma.exercise.deleteMany).toHaveBeenCalledWith({
            where: { id: 'ex-1', userId: USER_ID },
        })
    })

    it("returns 404 when the exercise doesn't exist or isn't yours", async () => {
        prisma.exercise.deleteMany.mockResolvedValue({ count: 0 })
        const { status, data } = await call('DELETE', '/exercises/ex-2')
        expect(status).toBe(404)
        expect(data).toEqual({ error: 'Exercise not found' })
    })
})

describe('GET /sets', () => {
    const validSet = { exerciseId: 'ex-1', weight: 225, reps: 5, rpe: 8 }

    it('creates a set on an exercise you own', async () => {
        prisma.exercise.findUnique.mockResolvedValue({ id: 'ex-1' })
        prisma.set.create.mockResolvedValue({ id: 'set-1', ...validSet })

        const { status, data } = await call('POST', '/sets', validSet)
        expect(status).toBe(201)
        expect(data).toEqual({ id: 'set-1', ...validSet })
        expect(prisma.exercise.findUnique).toHaveBeenCalledWith({
            where: { id: 'ex-1', userId: USER_ID },
        })
        expect(prisma.set.create).toHaveBeenCalledWith({ data: validSet })
    })

    it("refuses to add a set to someone else's exercise", async () => {
        prisma.exercise.findUnique.mockResolvedValue(null)
        const { status, data } = await call('POST', '/sets', validSet)
        expect(status).toBe(404)
        expect(data).toEqual({ error: 'Exercise not found' })
        expect(prisma.set.create).not.toHaveBeenCalled()
    })

    it('rejects invalid values with a readable message', async () => {
        const { status, data } = await call('POST', '/sets', {
            ...validSet,
            rpe: 11,
        })
        expect(status).toBe(400)
        expect(data).toEqual({ error: 'rpe: must be between 1 and 10' })
    })
})

describe('GET /sets', () => {
    it("returns the user's latest 50 sets", async () => {
        prisma.set.findMany.mockResolvedValue([])
        const { status } = await call('GET', '/sets')
        expect(status).toBe(200)
        expect(prisma.set.findMany).toHaveBeenCalledWith({
            where: { exercise: { userId: USER_ID } },
            orderBy: { loggedAt: 'desc' },
            take: 50,
        })
    }) 

    it('filters by exercise when exerciseId is given', async () => {
        prisma.set.findMany.mockResolvedValue([])
        await call('GET', '/sets?exerciseId=ex-1')
        expect(prisma.set.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { exercise: { userId: USER_ID }, exerciseId: 'ex-1' },
            }),
        )
    })
})

describe('GET /sets/getMax', () => {
    it('requires an exerciseId', async () => {
        const { status } = await call('GET', '/sets/getMax')
        expect(status).toBe(400)
    })

    it("returns 404 for an exercise you don't own", async () => {
        prisma.exercise.findFirst.mockResolvedValue(null)
        const { status } = await call('GET', '/sets/getMax?exerciseId=ex-1')
        expect(status).toBe(404)
        expect(prisma.set.findMany).not.toHaveBeenCalled()
    })

    it('picks the set with the best estimated 1RM, not the heaviest weight', async () => {
        prisma.exercise.findFirst.mockResolvedValue({ id: 'ex-1' })
        const heavySingle = { id: 'set-1', exerciseId: 'ex-1', weight: 250, reps: 1 }
        const strongTriple = { id: 'set-2', exerciseId: 'ex-1', weight: 260, reps: 3 }
        prisma.set.findMany.mockResolvedValue([heavySingle, strongTriple])

        const { status, data } = await call('GET', '/sets/getMax?exerciseId=ex-1')
        expect(status).toBe(200)
        expect(data).toMatchObject({ set: { id: 'set-2' } })
        expect((data as { oneRM: number }).oneRM).toBeCloseTo(286, 2)
    })

    it('returns nulls when the exercise has no sets', async () => {
        prisma.exercise.findFirst.mockResolvedValue({ id: 'ex-1' })
        prisma.set.findMany.mockResolvedValue([])
        const { data } = await call('GET', '/sets/getMax?exerciseId=ex-1')
        expect(data).toEqual({ set: null, oneRM: null })
    })
})

describe('DELETE /sets/:id', () => {
    it("only deletes the signed-in user's set", async () => {
        prisma.set.deleteMany.mockResolvedValue({ count: 1 })
        const { status, data } = await call('DELETE', '/sets/set-1')
        expect(status).toBe(200)
        expect(data).toEqual({ success: true, deleted: true })
        expect(prisma.set.deleteMany).toHaveBeenCalledWith({
            where: { id: 'set-1', exercise: { userId: USER_ID } },
        })
    })

    it('returns 404 when nothig else was deleted', async () => {
        prisma.set.deleteMany.mockResolvedValue({ count: 0 })
        const { status } = await call('DELETE', '/sets/set-2')
        expect(status).toBe(404)
    })
})

describe('GET /epley', () => {
    it('returns daily 1RM history built from the sets', async () => {
        prisma.set.findMany.mockResolvedValue([
            {
                exerciseId: 'ex-1',
                weight: 200,
                reps: 3,
                loggedAt: new Date('2026-11-20T10:00:00Z'),
            },
        ])

        const { status, data } = await call('GET', '/epley')
        expect(status).toBe(200)
        expect(data).toEqual([
            {
                exerciseId: 'ex-1',
                oneRM: expect.closeTo(220, 5) as number,
                asOf: '2026-11-20',
                weight: 200,
                reps: 3,
            },
        ])
        expect(prisma.set.findMany).toHaveBeenCalledWith(
            expect.objectContaining({ where: { exercise: { userId: USER_ID } } })
        )
    })
})