import { useState } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { Exercise, OneRepMaxEstimate } from '../types'
import styles from '../App.module.css'

interface OneRepMaxChartProps {
  exercises: Exercise[]
  estimates: OneRepMaxEstimate[]
}

interface ChartPoint {
  date: string
  oneRM: number
}

function formatAxisDate(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

function formatTooltipDate(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

export function OneRepMaxChart({ exercises, estimates }: OneRepMaxChartProps) {
  const [requestedExerciseId, setRequestedExerciseId] = useState('')

  const selectedExercise =
    exercises.find((exercise) => exercise.id == requestedExerciseId) ??
    (exercises.length > 0 ? exercises[0] : undefined)

  const data: ChartPoint[] = selectedExercise
    ? estimates
        .filter((estimate) => estimate.exerciseId === selectedExercise.id)
        .sort((a, b) => a.asOf.localeCompare(b.asOf))
        .map(({ asOf, oneRM }) => ({ date: asOf, oneRM }))
    : []

  return (
    <section
      className={styles.panel}
      aria-labelledby="one-rep-max-chart-heading"
    >
      <h2 className={styles.sectionTitle} id="one-rep-mas-chart-heading">
        Estimated 1RM trend
      </h2>

      {!selectedExercise ? (
        <p className={styles.emptyState}>
          Add an exercise and set to chart your 1RM.
        </p>
      ) : (
        <>
          <div className={styles.field}>
            <label
              className={styles.label}
              htmlFor="one-rep-max-chart-exercise"
            >
              Exercise
            </label>
            <select
              className={styles.input}
              id="one-rep-max-chart-exercise"
              value={selectedExercise.id}
              onChange={(event) => {
                setRequestedExerciseId(event.target.value)
              }}
            >
              {exercises.map((exercise) => (
                <option key={exercise.id} value={exercise.id}>
                  {exercise.name}
                </option>
              ))}
            </select>
          </div>

          {data.length === 0 ? (
            <p className={styles.emptyState}>
              No estimates for {selectedExercise.name} yet. Log a set to chart
              your progress.
            </p>
          ) : (
            <figure style={{ margin: 0 }}>
              <figcaption className={styles.helperText}>
                Estimated 1RM in lb, based on your best logged set each day.
              </figcaption>
              <div style={{ width: '100%', height: 280 }}>
                <ResponsiveContainer>
                  <LineChart
                    data={data}
                    margin={{ top: 8, right: 12, bottom: 4, left: 4 }}
                  >
                    <CartesianGrid
                      stroke="#e1e6ec"
                      strokeDasharray="3 3"
                      vertical={false}
                    />

                    <XAxis
                      dataKey="date"
                      tickFormatter={formatAxisDate}
                      minTickGap={24}
                    />

                    <YAxis
                      domain={[0, 'auto']}
                      tickFormatter={(value) =>
                        String(Math.round(Number(value)))
                      }
                      width={44}
                    />

                    <Tooltip
                      labelFormatter={(label) =>
                        typeof label === 'string'
                          ? formatTooltipDate(label)
                          : label
                      }
                      formatter={(value) => [
                        `${Number(value).toFixed(1)} lb`,
                        'Estimated 1RM',
                      ]}
                    />

                    <Line
                      dataKey="oneRM"
                      name="Estimated 1RM"
                      type="linear"
                      stroke="#2867a8"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                      activeDot={{ r: 5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </figure>
          )}
        </>
      )}
    </section>
  )
}
