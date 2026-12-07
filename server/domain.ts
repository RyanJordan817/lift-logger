import { z } from 'zod'

export const createExerciseSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'is required')
    .max(60, 'must be 60 characters or fewer'),
})

export const createSetSchema = z.object({
  exerciseId: z.string().min(1, 'is required'),
  weight: z
    .number()
    .positive('must be greater than 0')
    .max(2000, 'must be 2000 or less'),
  reps: z
    .number()
    .int('must be a whole number')
    .min(1, 'must be at least 1')
    .max(100, 'must be 100 or less'),
  rpe: z
    .number()
    .int('must be a whole number')
    .min(1, 'must be at least 1')
    .max(10, 'must be between 1 and 10'),
})

export const exerciseQuerySchema = z.object({
  exerciseId: z.string().min(1, 'is required'),
})

export const optionalExerciseQuerySchema = z.object({
  exerciseId: z.string().min(1).optional(),
})

export const formatZodError = (error: z.ZodError) =>
  error.issues
    .map((issue) =>
      issue.path.length
        ? `${issue.path.join('.')}: ${issue.message}`
        : issue.message
    )
    .join('.')

export const epley1RM = (weight: number, reps: number) =>
  weight * (1 + reps / 30)

export interface SetEstimateInput {
  exerciseId: string
  weight: number
  reps: number
  loggedAt: Date
}

export interface OneRepMaxEstimate {
  exerciseId: string
  oneRM: number
  asOf: string
  weight: number
  reps: number
}

export function deriveDailyOneRepMax(
  sets: SetEstimateInput[]
): OneRepMaxEstimate[] {
  const estimatesByDay = new Map<string, OneRepMaxEstimate>()

  for (const set of sets) {
    const asOf = set.loggedAt.toISOString().slice(0, 10)
    const key = `${set.exerciseId}:${asOf}`
    const oneRM = epley1RM(set.weight, set.reps)
    const currentBest = estimatesByDay.get(key)

    if (!currentBest || oneRM > currentBest.oneRM) {
      estimatesByDay.set(key, {
        exerciseId: set.exerciseId,
        oneRM,
        asOf,
        weight: set.weight,
        reps: set.reps,
      })
    }
  }

  return [...estimatesByDay.values()].sort(
    (a, b) => b.asOf.localeCompare(a.asOf) || b.oneRM - a.oneRM
  )
}
