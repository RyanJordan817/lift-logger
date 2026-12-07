import express, {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express'
import cors from 'cors'
import type { PrismaClient } from '@prisma/client'
import {
  createExerciseSchema,
  createSetSchema,
  deriveDailyOneRepMax,
  exerciseQuerySchema,
  epley1RM,
  formatZodError,
  optionalExerciseQuerySchema,
} from './domain.js'

export interface CreateAppOptions {
  prisma: PrismaClient
  authenticationMiddleware: RequestHandler
  getUserId: (req: Request) => string | null
  allowedOrigins?: string[]
}

const hasPrismaCode = (error: unknown, code: string) =>
  error instanceof Error &&
  'code' in error &&
  (error as { code?: unknown }).code === code

export function createApp({
  prisma,
  authenticationMiddleware,
  getUserId,
  allowedOrigins = [
    'http://localhost:5173',
    'https://lift-logger-three.vercel.app',
  ],
}: CreateAppOptions) {
  const app = express()

  app.use(cors({ origin: allowedOrigins, credentials: true }))
  app.use(express.json())
  app.use(authenticationMiddleware)

  const requireUser = (req: Request, res: Response, next: NextFunction) => {
    const userId = getUserId(req)
    if (!userId) {
      return res.status(401).json({ error: 'Authentication required' })
    }
    res.locals.userId = userId
    next()
  }

  const findOwnedExercise = (exerciseId: string, userId: string) =>
    prisma.exercise.findFirst({
      where: { id: exerciseId, userId },
    })

  app.get('/', (_req, res) => {
    res.json({
      message: 'Lift Logger API is running!',
      endpoints: {
        GET: '/exercises',
        POST: '/exercises',
      },
    })
  })

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' })
  })

  app.use(['/exercises', '/sets', '/epley'], requireUser)

  app.post('/exercises', async (req, res) => {
    const parsed = createExerciseSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) })
    }

    try {
      const exercise = await prisma.exercise.create({
        data: {
          name: parsed.data.name,
          userId: res.locals.userId,
        },
      })
      return res.status(200).json(exercise)
    } catch (error) {
      if (hasPrismaCode(error, 'P2002')) {
        return res
          .status(409)
          .json({ error: 'An exercise with this name already exists' })
      }
      console.log('Post error:', error)
      return res.status(500).json({ error: 'Failed to create exercise' })
    }
  })

  app.get('/exercises', async (_req, res) => {
    try {
      const exercises = await prisma.exercise.findMany({
        where: { userId: res.locals.userId },
        orderBy: { createdAt: 'desc' },
      })
      return res.json(exercises)
    } catch (error) {
      console.log('GET error:', error)
      return res.status(500).json({ error: 'Failed to fetch exersices' })
    }
  })

  app.delete('/exercises/:id', async (req, res) => {
    try {
      const result = await prisma.exercise.deleteMany({
        where: {
          id: req.params.id,
          userId: res.locals.userId,
        },
      })
      if (result.count === 0) {
        return res.status(404).json({ error: 'Exercise not found' })
      }
      return res.json({ success: true })
    } catch (error) {
      console.log('Delete error:', error)
      return res.status(500).json({ error: 'Failed to delete exercise' })
    }
  })

  app.post('/sets', async (req, res) => {
    const parsed = createSetSchema.safeParse(req.body)
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) })
    }

    try {
      const exercise = await prisma.exercise.findUnique({
        where: { id: parsed.data.exerciseId, userId: res.locals.userId },
      })
      if (!exercise) {
        return res.status(404).json({ error: 'Exercise not found' })
      }

      const set = await prisma.set.create({ data: parsed.data })
      return res.status(201).json(set)
    } catch (error) {
      console.log('Post error:', error)
      return res.status(500).json({ error: 'Failed to create set' })
    }
  })

  app.get('/sets', async (req, res) => {
    const parsed = optionalExerciseQuerySchema.safeParse(req.query)
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) })
    }

    try {
      const sets = await prisma.set.findMany({
        where: {
          exercise: { userId: res.locals.userId },
          ...(parsed.data.exerciseId
            ? { exerciseId: parsed.data.exerciseId }
            : {}),
        },
        orderBy: { loggedAt: 'desc' },
        take: 50,
      })
      return res.json(sets)
    } catch (error) {
      console.log('GET error:', error)
      return res.status(500).json({ error: 'Failed to get all sets' })
    }
  })

  app.get('/sets/getMax', async (req, res) => {
    const parsed = exerciseQuerySchema.safeParse(req.query)
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) })
    }

    try {
      const exercise = await findOwnedExercise(
        parsed.data.exerciseId,
        res.locals.userId
      )
      if (!exercise) {
        return res.status(404).json({ error: 'Exercise not found' })
      }

      const sets = await prisma.set.findMany({
        where: { exerciseId: parsed.data.exerciseId },
        select: {
          id: true,
          exerciseId: true,
          weight: true,
          reps: true,
          rpe: true,
          loggedAt: true,
        },
      })

      const bestSet = sets.reduce<(typeof sets)[number] | null>(
        (best, current) => {
          if (current.weight <= 0 || current.reps <= 0) return best
          const currentOneRM = epley1RM(current.weight, current.reps)
          const bestOneRM = best ? epley1RM(best.weight, best.reps) : 0
          return currentOneRM > bestOneRM ? current : best
        },
        null
      )
      const oneRM = bestSet ? epley1RM(bestSet.weight, bestSet.reps) : null
      return res.json({ set: bestSet, oneRM })
    } catch (error) {
      console.log('GET error:', error)
      return res.status(500).json({ error: 'Failed to get max set' })
    }
  })

  app.delete('/sets/:id', async (req, res) => {
    try {
      const result = await prisma.set.deleteMany({
        where: { id: req.params.id, exercise: { userId: res.locals.userId } },
      })
      if (result.count === 0) {
        return res.status(404).json({ error: 'Set not found' })
      }
      return res.json({ success: true, deleted: true })
    } catch (error) {
      console.log('Delete error:', error)
      return res.status(500).json({ error: 'Failed to delete set' })
    }
  })

  app.get('/epley', async (req, res) => {
    const parsed = optionalExerciseQuerySchema.safeParse(req.query)
    if (!parsed.success) {
      return res.status(400).json({ error: formatZodError(parsed.error) })
    }

    try {
      const sets = await prisma.set.findMany({
        where: {
          exercise: { userId: res.locals.userId },
          ...(parsed.data.exerciseId
            ? { exerciseId: parsed.data.exerciseId }
            : {}),
        },
        select: {
          exerciseId: true,
          weight: true,
          reps: true,
          loggedAt: true,
        },
      })
      return res.json(deriveDailyOneRepMax(sets))
    } catch (error) {
      console.log('GET error:', error)
      return res.status(500).json({ error: 'Failed to calculate 1RM history' })
    }
  })

  return app
}
