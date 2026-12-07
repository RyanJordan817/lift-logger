import { describe, expect, it } from 'vitest'
import { 
  createExerciseSchema,
  createSetSchema, 
  deriveDailyOneRepMax, 
  epley1RM,
  formatZodError,
} from './domain.js'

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

describe('createExerciseSchema', () => {
  it('trims whitespace from the name', () => {
    const result = createExerciseSchema.parse({ name: '   Squat  ' })
    expect(result.name).toBe('Squat')
  })

  it('reject names longer than 60 chars', () => {
    const result = createExerciseSchema.safeParse({ name: 'x'.repeat(61) })
    expect(result.success).toBe(false)
  })

  it('accepts a name of exactly 60 chars', () => {
    const result = createExerciseSchema.safeParse({ name: 'x'.repeat(60) })
    expect(result.success).toBe(true)
  })
})

describe('createSetSchema boundaries', () => {
  const base = { exerciseId: 'exercise-1', weight: 100, reps: 5, rpe: 8 }

  it.each([
    ['weight', 2000, true],
    ['weight', 2000.5, false],
    ['weight', 0.5, true],
    ['reps', 1, true],
    ['reps', 100, true],
    ['reps', 101, false],
    ['rpe', 1, true],
    ['rpe', 10, true],
    ['rpe', 0, false],
  ])('%s = %d is valid: %s', (field, value, valid) => {
    const result = createSetSchema.safeParse({ ...base, [field]: value })
    expect(result.success).toBe(valid)
  })

  it('requires an exercis', () => {
    const result = createSetSchema.safeParse({ ...base, exerciseId: ''})
    expect(result.success).toBe(false)
  })
})

describe('formatZodError', () => {
  it('prefixes each message with its field name', () => {
    const result = createSetSchema.safeParse({
      exerciseId: 'exercise-1',
      weight: 100,
      reps: 5,
      rpe: 11,
    })
    if (result.success) throw new Error('expected validation to fail')
    expect(formatZodError(result.error)).toBe('rpe: must be between 1 and 10')
  })
})

describe('epley1RM wdge cases', () => {
  it('returns slights more than the weight for a single rep', () => {
    expect(epley1RM(300, 1)).toBeCloseTo(310)
  })

  it('doubles the weight at 30 reps', () => {
    expect(epley1RM(100, 30)).toBe(200)
  })
})

describe('derivedDailyOneRepMax edge cases', () => {
  it('returns an empty list when there are no sets', () => {
    expect(deriveDailyOneRepMax([])).toEqual([])
  })

  it('keeps different exercises on the same day separate, best first', () => {
    const estimates = deriveDailyOneRepMax([
      {
        exerciseId: 'bench',
        weight: 200,
        reps: 1,
        loggedAt: new Date('2026-11-20T10:00:00Z'),
      },
      {
        exerciseId: 'squat',
        weight: 300,
        reps: 1,
        loggedAt: new Date('2026-11-20T11:00:00Z'),
      },
    ])
    expect(estimates.map((e) => e.exerciseId)).toEqual(['squat', 'bench'])
  })

  it('groups by UTC day so a late-evening Central time se lands on the next day', () => {
    const [estimate] = deriveDailyOneRepMax([
      {
        exerciseId: 'bench',
        weight: 200,
        reps: 3,
        loggedAt: new Date('2026-11-21T02:30:00Z'), // 8:30 PM in Chicago on Nov 30 is 2:30 on Nov 21
      },
    ])
    expect(estimate?.asOf).toBe('2026-11-21')
  })
})
