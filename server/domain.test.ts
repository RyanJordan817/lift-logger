import { describe, expect, it } from 'vitest'
import { createSetSchema, deriveDailyOneRepMax, epley1RM } from './domain.js'

describe('epley1RM', () => {
  it('calculates an estimate using weight and reps', () => {
    expect(epley1RM(225, 5)).toBe(262.5)
  })
})

describe('deriveDailyOneRepMax', () => {
  it('keeps only the best estimate for each exercise and UTC day', () => {
    const estimates = deriveDailyOneRepMax([
      {
        exerciseId: 'bench',
        weight: 185,
        reps: 8,
        loggedAt: new Date('2026-11-20T10:00:00Z'),
      },
      {
        exerciseId: 'bench',
        weight: 225,
        reps: 3,
        loggedAt: new Date('2026-11-20T18:00:00Z'),
      },
      {
        exerciseId: 'bench',
        weight: 205,
        reps: 5,
        loggedAt: new Date('2026-11-21T10:00:00Z'),
      },
    ])

    expect(estimates).toHaveLength(2)
    expect(estimates[0]).toMatchObject({
      exerciseId: 'bench',
      asOf: '2026-11-21',
      weight: 205,
      reps: 5,
    })
    expect(estimates[1]?.oneRM).toBeCloseTo(247.5)
  })
})

describe('createSetSchema', () => {
  it('rejects invalid set values', () => {
    const result = createSetSchema.safeParse({
      exerciseId: 'exercise-1',
      weight: 0,
      reps: 1.5,
      rpe: 11,
    })

    expect(result.success).toBe(false)
  })

  it('accepts valid set values', () => {
    const result = createSetSchema.safeParse({
      exerciseId: 'exercise-1',
      weight: 225,
      reps: 5,
      rpe: 8,
    })

    expect(result.success).toBe(true)
  })
})
