import { create } from 'zustand'
import type { Participant, Schedule, TableSizeStrategy } from '../types'
import {
  loadPlannedEventDate,
  loadSchedule,
  normalizeEventDate,
  savePlannedEventDate,
  saveSchedule,
} from '../lib/storage'
import { generateSchedule, computeMeetings } from '../lib/schedule'

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** Run the schedule algorithm and show the animation for at least minMs. */
async function generateWithDelay(
  participants: Participant[],
  minMs = 2200,
  strategy?: TableSizeStrategy,
  allowVariableTables = true,
  eventDate?: string | null,
): Promise<Schedule> {
  const [schedule] = await Promise.all([
    Promise.resolve(generateSchedule(participants, strategy, allowVariableTables, eventDate)),
    sleep(minMs),
  ])
  return schedule
}

/**
 * Run `attempts` schedule generations in batches spread over time,
 * calling `onProgress` after each batch so the UI can show live progress.
 * Returns the best schedule found.
 */
async function optimizeWithProgress(
  participants: Participant[],
  attempts: number,
  batchSize: number,
  batchDelayMs: number,
  onProgress: (attempt: number, bestScore: number) => void,
  strategy?: TableSizeStrategy,
  allowVariableTables = true,
  eventDate?: string | null,
): Promise<Schedule> {
  let best: Schedule | null = null
  let bestScore = Infinity
  let done = 0

  while (done < attempts) {
    const batch = Math.min(batchSize, attempts - done)
    for (let i = 0; i < batch; i++) {
      const schedule = generateSchedule(participants, strategy, allowVariableTables, eventDate)
      const { duplicatePairs } = computeMeetings(schedule, participants)
      const score = duplicatePairs.reduce((s, [, , c]) => s + (c - 1), 0)
      if (score < bestScore) {
        bestScore = score
        best = schedule
      }
      done++
    }
    onProgress(done, bestScore)
    if (bestScore === 0) break
    if (done < attempts) await sleep(batchDelayMs)
  }

  return best!
}

interface ScheduleState {
  schedule: Schedule | null
  plannedEventDate: string | null
  generating: boolean
  optimizing: boolean
  optimizeProgress: number   // 0-30 current attempt
  optimizeBestScore: number  // duplicate pairs in best so far
  generate: (participants: Participant[], strategy?: TableSizeStrategy, allowVariableTables?: boolean) => void
  optimize: (participants: Participant[], strategy?: TableSizeStrategy, allowVariableTables?: boolean) => void
  moveGuest: (guestId: string, fromTableId: string, toTableId: string) => void
  setSchedule: (s: Schedule | null) => void
  updateEventDate: (eventDate: string | null) => void
}

function currentEventDate(state: Pick<ScheduleState, 'schedule' | 'plannedEventDate'>): string | null {
  return normalizeEventDate(state.schedule?.eventDate) ?? state.plannedEventDate
}

export const useScheduleStore = create<ScheduleState>((set, get) => {
  const initialSchedule = loadSchedule()
  const initialPlannedEventDate = loadPlannedEventDate() ?? normalizeEventDate(initialSchedule?.eventDate)

  return {
    schedule: initialSchedule,
    plannedEventDate: initialPlannedEventDate,
    generating: false,
    optimizing: false,
    optimizeProgress: 0,
    optimizeBestScore: Infinity,

    generate(participants, strategy, allowVariableTables) {
      const eventDate = currentEventDate(get())
      set({ generating: true })
      generateWithDelay(participants, 2200, strategy, allowVariableTables, eventDate ?? undefined).then((generated) => {
        const latestEventDate = currentEventDate(get()) ?? eventDate
        const schedule = latestEventDate ? { ...generated, eventDate: latestEventDate } : generated
        saveSchedule(schedule)
        savePlannedEventDate(latestEventDate)
        set({ schedule, plannedEventDate: latestEventDate, generating: false })
      })
    },

    optimize(participants, strategy, allowVariableTables) {
      const ATTEMPTS = 30
      const eventDate = currentEventDate(get())
      set({ optimizing: true, optimizeProgress: 0, optimizeBestScore: Infinity })
      optimizeWithProgress(
        participants,
        ATTEMPTS,
        3,           // 3 attempts per batch
        300,         // 300ms between batches -> ~3 s total
        (attempt, bestScore) => set({ optimizeProgress: attempt, optimizeBestScore: bestScore }),
        strategy,
        allowVariableTables,
        eventDate ?? undefined,
      ).then((generated) => {
        const latestEventDate = currentEventDate(get()) ?? eventDate
        const schedule = latestEventDate ? { ...generated, eventDate: latestEventDate } : generated
        saveSchedule(schedule)
        savePlannedEventDate(latestEventDate)
        set({ schedule, plannedEventDate: latestEventDate, optimizing: false, optimizeProgress: ATTEMPTS })
      })
    },

    moveGuest(guestId, fromTableId, toTableId) {
      set((state) => {
        if (!state.schedule) return state
        const tables = state.schedule.tables.map((t) => {
          if (t.id === fromTableId) {
            return { ...t, guestIds: t.guestIds.filter((id) => id !== guestId) }
          }
          if (t.id === toTableId) {
            return { ...t, guestIds: [...t.guestIds, guestId] }
          }
          return t
        })
        const schedule: Schedule = { ...state.schedule, tables }
        saveSchedule(schedule)
        return { schedule }
      })
    },

    setSchedule(s) {
      saveSchedule(s)
      if (s && Object.prototype.hasOwnProperty.call(s, 'eventDate')) {
        const eventDate = normalizeEventDate(s.eventDate)
        savePlannedEventDate(eventDate)
        set({ schedule: s, plannedEventDate: eventDate })
        return
      }
      set({ schedule: s })
    },

    updateEventDate(eventDate) {
      const normalized = normalizeEventDate(eventDate)
      savePlannedEventDate(normalized)
      set((state) => {
        if (!state.schedule) return { plannedEventDate: normalized }
        const schedule: Schedule = { ...state.schedule, eventDate: normalized }
        saveSchedule(schedule)
        return { schedule, plannedEventDate: normalized }
      })
    },
  }
})
