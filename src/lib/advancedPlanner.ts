import type { Course, Participant, Schedule, Table } from '../types'
import { buildNeighborGraph } from './coordinates'

const COURSES: Course[] = ['starter', 'main', 'dessert']
const MIN_TABLE_SIZE = 4
const DEFAULT_LIMIT = 6

export type AdvancedPriorityPreset =
  | 'meet-new-people'
  | 'cooking-wishes'
  | 'avoid-difficult-mains'
  | 'balanced'

export type GenerationEffort = 'fast' | 'balanced' | 'thorough'
export type LargeTableBias = 'dessert' | 'balanced' | 'starter'

export const GENERATION_ATTEMPTS: Record<GenerationEffort, number> = {
  fast: 50,
  balanced: 200,
  thorough: 500,
}

export interface CourseTableSettings {
  minSize: number
  targetSize: number
  maxSize: number
}

export interface AdvancedPlannerSettings {
  preset: AdvancedPriorityPreset
  largeTableBias: LargeTableBias
  courseSettings: Record<Course, CourseTableSettings>
  scoreWeights: Partial<ScoreWeights>
  treatPreferNotAsCannotCook: boolean
  useHistory: boolean
  candidateLimit: number
}

type PartialAdvancedPlannerSettings = Partial<Omit<AdvancedPlannerSettings, 'courseSettings'>> & {
  courseSettings?: Partial<Record<Course, Partial<CourseTableSettings>>>
}

export const DEFAULT_ADVANCED_SETTINGS: AdvancedPlannerSettings = {
  preset: 'meet-new-people',
  largeTableBias: 'dessert',
  courseSettings: {
    starter: { minSize: 5, targetSize: 6, maxSize: 8 },
    main: { minSize: 4, targetSize: 6, maxSize: 6 },
    dessert: { minSize: 5, targetSize: 6, maxSize: 8 },
  },
  scoreWeights: {},
  treatPreferNotAsCannotCook: false,
  useHistory: true,
  candidateLimit: DEFAULT_LIMIT,
}

export interface HistoricalExportPayload {
  participants: Participant[]
  schedule?: Schedule | null
  exportedAt?: string
}

export interface HistorySource {
  id: string
  label: string
  participants: Participant[]
  schedule: Schedule
  eventDate?: string | null
  exportedAt?: string
}

export interface HistoryMatchSummary {
  sourceId: string
  label: string
  eventDate: string | null
  matchedHouseholds: number
  unmatchedHouseholds: number
  ambiguousAddresses: string[]
}

export interface HistoricalPairSource {
  sourceId: string
  label: string
  eventDate: string | null
  count: number
}

export interface HistoricalPairInfo {
  participantAId: string
  participantBId: string
  count: number
  weightedCount: number
  sources: HistoricalPairSource[]
}

export interface HistoryContext {
  pairCounts: Map<string, HistoricalPairInfo>
  summaries: HistoryMatchSummary[]
}

export interface CandidatePairDetail {
  participantAId: string
  participantBId: string
  count: number
  personWeight: number
  history?: HistoricalPairInfo
}

export interface AdvancedScoreBreakdown {
  currentRepeat: number
  historicalRepeat: number
  preferenceMiss: number
  preferNotHost: number
  difficultMain: number
  tableSize: number
  total: number
}

export interface AdvancedCandidateMetrics {
  score: number
  scoreBreakdown?: AdvancedScoreBreakdown
  tableCounts: Record<Course, number>
  largestTableSize: Record<Course, number>
  tableOfFourByCourse: Record<Course, number>
  currentRepeatPairs: number
  historicalRepeatPairs: number
  preferenceMisses: number
  preferNotHosts: number
  difficultMainHosts: number
  tableOfFourCount: number
  warnings: string[]
  currentRepeatDetails: CandidatePairDetail[]
  historicalRepeatDetails: CandidatePairDetail[]
  preferenceIssueParticipantIds: string[]
  preferNotHostParticipantIds: string[]
  difficultMainParticipantIds: string[]
}

export interface AdvancedScheduleCandidate {
  id: string
  schedule: Schedule
  metrics: AdvancedCandidateMetrics
}

interface TableCountPlan {
  counts: Record<Course, number>
  score: number
}

export interface ScoreWeights {
  currentRepeat: number
  historicalRepeat: number
  preferenceMiss: number
  preferNotHost: number
  difficultMain: number
  tableSize: number
}

export const SCORE_WEIGHT_KEYS: Array<keyof ScoreWeights> = [
  'currentRepeat',
  'historicalRepeat',
  'preferenceMiss',
  'preferNotHost',
  'difficultMain',
  'tableSize',
]

const PRESET_WEIGHTS: Record<AdvancedPriorityPreset, ScoreWeights> = {
  'meet-new-people': {
    currentRepeat: 900,
    historicalRepeat: 95,
    preferenceMiss: 12,
    preferNotHost: 35,
    difficultMain: 18,
    tableSize: 4,
  },
  'cooking-wishes': {
    currentRepeat: 700,
    historicalRepeat: 45,
    preferenceMiss: 65,
    preferNotHost: 90,
    difficultMain: 50,
    tableSize: 3,
  },
  'avoid-difficult-mains': {
    currentRepeat: 750,
    historicalRepeat: 55,
    preferenceMiss: 25,
    preferNotHost: 55,
    difficultMain: 110,
    tableSize: 4,
  },
  balanced: {
    currentRepeat: 800,
    historicalRepeat: 70,
    preferenceMiss: 35,
    preferNotHost: 55,
    difficultMain: 45,
    tableSize: 5,
  },
}

export function presetScoreWeights(preset: AdvancedPriorityPreset): ScoreWeights {
  return { ...PRESET_WEIGHTS[preset] }
}

export function resolveScoreWeights(settings: AdvancedPlannerSettings): ScoreWeights {
  return {
    ...PRESET_WEIGHTS[settings.preset],
    ...settings.scoreWeights,
  }
}

function randomId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `id-${Math.random().toString(36).slice(2)}`
}

function hashString(value: string): string {
  let hash = 0
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0
  }
  return Math.abs(hash).toString(36)
}

export function normalizeAddress(address: string): string {
  return address
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{Letter}\p{Number}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function pairKey(a: string, b: string): string {
  return [a, b].sort().join('::')
}

function parseTime(value: string | null | undefined, fallback: number): number {
  if (!value) return fallback
  const time = new Date(value).getTime()
  return Number.isNaN(time) ? fallback : time
}

function sourceEventDate(source: HistorySource): string | null {
  return source.eventDate ?? source.schedule.eventDate ?? source.exportedAt ?? source.schedule.generatedAt ?? null
}

export function parseHistoryExport(
  value: unknown,
  label: string,
  id = randomId(),
): HistorySource {
  if (typeof value !== 'object' || value === null) {
    throw new Error('Invalid history file: expected JSON object')
  }
  const obj = value as Partial<HistoricalExportPayload>
  if (!Array.isArray(obj.participants) || !obj.schedule || !Array.isArray(obj.schedule.tables)) {
    throw new Error('Invalid history file: missing participants or schedule')
  }
  return {
    id,
    label,
    participants: obj.participants,
    schedule: obj.schedule,
    eventDate: obj.schedule.eventDate ?? obj.exportedAt ?? obj.schedule.generatedAt ?? null,
    exportedAt: obj.exportedAt,
  }
}

export function buildHistoryContext(
  currentParticipants: Participant[],
  sources: HistorySource[],
): HistoryContext {
  const currentByAddress = new Map<string, Participant[]>()
  for (const participant of currentParticipants) {
    const key = normalizeAddress(participant.address)
    if (!key) continue
    currentByAddress.set(key, [...(currentByAddress.get(key) ?? []), participant])
  }

  const sortedSources = sources
    .map((source, index) => ({
      source,
      index,
      time: parseTime(sourceEventDate(source), sources.length - index),
    }))
    .sort((a, b) => b.time - a.time || a.index - b.index)

  const rankBySource = new Map(sortedSources.map(({ source }, rank) => [source.id, rank]))
  const pairCounts = new Map<string, HistoricalPairInfo>()
  const summaries: HistoryMatchSummary[] = []

  for (const source of sources) {
    const oldToCurrent = new Map<string, string>()
    const matchedCurrent = new Set<string>()
    const unmatched = new Set<string>()
    const ambiguous = new Set<string>()

    for (const oldParticipant of source.participants) {
      const normalized = normalizeAddress(oldParticipant.address)
      const matches = currentByAddress.get(normalized) ?? []
      if (matches.length === 1) {
        oldToCurrent.set(oldParticipant.id, matches[0].id)
        matchedCurrent.add(matches[0].id)
      } else if (matches.length > 1) {
        ambiguous.add(oldParticipant.address)
      } else {
        unmatched.add(oldParticipant.id)
      }
    }

    const rank = rankBySource.get(source.id) ?? 0
    const multiplier = rank === 0 ? 3 : 1

    for (const table of source.schedule.tables) {
      const currentIds = [...new Set([table.hostId, ...table.guestIds].flatMap((id) => {
        const currentId = oldToCurrent.get(id)
        return currentId ? [currentId] : []
      }))]

      for (let i = 0; i < currentIds.length; i++) {
        for (let j = i + 1; j < currentIds.length; j++) {
          const key = pairKey(currentIds[i], currentIds[j])
          const [participantAId, participantBId] = key.split('::')
          const existing = pairCounts.get(key) ?? {
            participantAId,
            participantBId,
            count: 0,
            weightedCount: 0,
            sources: [],
          }

          existing.count += 1
          existing.weightedCount += multiplier
          const sourceEntry = existing.sources.find((entry) => entry.sourceId === source.id)
          if (sourceEntry) {
            sourceEntry.count += 1
          } else {
            existing.sources.push({
              sourceId: source.id,
              label: source.label,
              eventDate: sourceEventDate(source),
              count: 1,
            })
          }
          pairCounts.set(key, existing)
        }
      }
    }

    summaries.push({
      sourceId: source.id,
      label: source.label,
      eventDate: sourceEventDate(source),
      matchedHouseholds: matchedCurrent.size,
      unmatchedHouseholds: unmatched.size,
      ambiguousAddresses: [...ambiguous].sort(),
    })
  }

  return { pairCounts, summaries }
}

function participantMap(participants: Participant[]): Map<string, Participant> {
  return new Map(participants.map((participant) => [participant.id, participant]))
}

function tablePersonCount(table: Table, participantsById: Map<string, Participant>): number {
  return [table.hostId, ...table.guestIds].reduce(
    (sum, id) => sum + (participantsById.get(id)?.count ?? 1),
    0,
  )
}

function configuredMinTableSize(course: Course, settings: AdvancedPlannerSettings): number {
  return Math.max(MIN_TABLE_SIZE, settings.courseSettings[course].minSize)
}

function eligibleHosts(participants: Participant[], settings: AdvancedPlannerSettings): Participant[] {
  return participants.filter(
    (participant) =>
      participant.canCook !== false &&
      (!settings.treatPreferNotAsCannotCook || participant.preference !== 'prefer-not'),
  )
}

function tableCountOptions(totalPersons: number, course: Course, settings: AdvancedPlannerSettings): number[] {
  const maxSize = settings.courseSettings[course].maxSize
  const minTables = Math.ceil(totalPersons / maxSize)
  const maxTables = Math.floor(totalPersons / configuredMinTableSize(course, settings))
  if (minTables > maxTables) return []
  return Array.from({ length: maxTables - minTables + 1 }, (_, i) => minTables + i)
}

function preferredCourseTarget(course: Course, settings: AdvancedPlannerSettings): number {
  const { targetSize, maxSize } = settings.courseSettings[course]
  if (course === 'main') return Math.min(maxSize, Math.max(targetSize, 7))
  if (course === 'dessert' && settings.largeTableBias === 'dessert') return Math.min(maxSize, Math.max(targetSize, 8))
  if (course === 'starter' && settings.largeTableBias === 'starter') return Math.min(maxSize, Math.max(targetSize, 8))
  if (settings.largeTableBias === 'balanced') return Math.min(maxSize, Math.max(targetSize, 7))
  return targetSize
}

function planScore(totalPersons: number, counts: Record<Course, number>, settings: AdvancedPlannerSettings): number {
  let score = 0
  for (const course of COURSES) {
    const average = totalPersons / counts[course]
    const effectiveTarget = preferredCourseTarget(course, settings)
    const aboveTarget = Math.max(0, average - effectiveTarget)
    const belowTarget = Math.max(0, effectiveTarget - average)
    const isLargeTableCourse = settings.largeTableBias === course
    const isOppositeLargeCourse =
      (settings.largeTableBias === 'dessert' && course === 'starter') ||
      (settings.largeTableBias === 'starter' && course === 'dessert')
    const overflowWeight = isLargeTableCourse ? 1 : isOppositeLargeCourse ? 24 : course === 'main' ? 12 : 10
    const belowTargetWeight = course === 'main' ? 16 : isLargeTableCourse ? 28 : 12
    score += Math.abs(average - effectiveTarget) * (course === 'main' ? 10 : 5)
    score += aboveTarget * overflowWeight
    score += belowTarget * belowTargetWeight
    if (average < configuredMinTableSize(course, settings) + 0.25) score += course === 'main' ? 25 : 300
  }
  return score
}

function buildTableCountPlans(participants: Participant[], settings: AdvancedPlannerSettings): TableCountPlan[] {
  const totalPersons = participants.reduce((sum, participant) => sum + participant.count, 0)
  const eligibleCount = eligibleHosts(participants, settings).length
  const options = Object.fromEntries(
    COURSES.map((course) => [course, tableCountOptions(totalPersons, course, settings)]),
  ) as Record<Course, number[]>

  const plans: TableCountPlan[] = []
  for (const starter of options.starter) {
    for (const main of options.main) {
      for (const dessert of options.dessert) {
        const counts = { starter, main, dessert }
        const hostSlots = starter + main + dessert
        if (hostSlots > eligibleCount) continue
        plans.push({ counts, score: planScore(totalPersons, counts, settings) + hostSlots })
      }
    }
  }

  return plans.sort((a, b) => a.score - b.score)
}

function pickPlan(plans: TableCountPlan[]): TableCountPlan | null {
  if (plans.length === 0) return null
  const pool = plans.slice(0, Math.min(8, plans.length))
  const weighted = pool.map((plan, index) => ({
    plan,
    weight: 1 / (index + 1) ** 1.2,
  }))
  const totalWeight = weighted.reduce((sum, item) => sum + item.weight, 0)
  let cursor = Math.random() * totalWeight
  for (const item of weighted) {
    cursor -= item.weight
    if (cursor <= 0) return item.plan
  }
  return pool[0]
}

function courseGenerationOrder(settings: AdvancedPlannerSettings): Course[] {
  if (settings.largeTableBias === 'starter') return ['main', 'starter', 'dessert']
  if (settings.largeTableBias === 'balanced') return ['main', 'starter', 'dessert']
  return ['main', 'dessert', 'starter']
}

function hostScore(participant: Participant, course: Course, settings: AdvancedPlannerSettings): number {
  const preference = participant.preference
  let score = Math.random() * 4

  if (preference === course) score += 35
  else if (preference === null) score += course === 'main' ? 8 : 4
  else if (preference === 'prefer-not') score -= 90
  else score -= 18

  if (course === 'main' && (preference === 'starter' || preference === 'dessert')) {
    score -= 45
  }

  if (settings.preset === 'cooking-wishes' && preference === course) score += 18
  if (settings.preset === 'avoid-difficult-mains' && course === 'main' && preference === null) score += 10

  return score
}

function selectHostsForCourse(
  participants: Participant[],
  course: Course,
  count: number,
  alreadyHosting: Set<string>,
  settings: AdvancedPlannerSettings,
): Participant[] | null {
  const candidates = eligibleHosts(participants, settings)
    .filter((participant) => !alreadyHosting.has(participant.id))
    .map((participant) => ({ participant, score: hostScore(participant, course, settings) }))
    .sort((a, b) => b.score - a.score)

  if (candidates.length < count) return null
  return candidates.slice(0, count).map((candidate) => candidate.participant)
}

function buildPairCounts(tables: Table[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const table of tables) {
    const all = [table.hostId, ...table.guestIds]
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const key = pairKey(all[i], all[j])
        counts.set(key, (counts.get(key) ?? 0) + 1)
      }
    }
  }
  return counts
}

function cloneSchedule(schedule: Schedule): Schedule {
  return {
    ...schedule,
    tables: schedule.tables.map((table) => ({
      ...table,
      guestIds: [...table.guestIds],
    })),
  }
}

function isCourseValid(schedule: Schedule, course: Course, participantsById: Map<string, Participant>, settings: AdvancedPlannerSettings): boolean {
  return schedule.tables
    .filter((table) => table.course === course)
    .every((table) => {
      const size = tablePersonCount(table, participantsById)
      return size >= configuredMinTableSize(course, settings) && size <= settings.courseSettings[course].maxSize
    })
}

function currentRepeatWeight(metrics: AdvancedCandidateMetrics): number {
  return metrics.currentRepeatDetails.reduce(
    (sum, detail) => sum + (detail.count - 1) * detail.personWeight,
    0,
  )
}

function mainCourseFullnessPriority(metrics: AdvancedCandidateMetrics): number {
  return metrics.tableCounts.main * 20 - metrics.largestTableSize.main
}

function dessertFullnessPriority(metrics: AdvancedCandidateMetrics): number {
  return metrics.tableCounts.dessert * 20 - metrics.largestTableSize.dessert
}

function starterFullnessPriority(metrics: AdvancedCandidateMetrics): number {
  return metrics.tableCounts.starter * 20 - metrics.largestTableSize.starter
}

function starterCompactnessPriority(metrics: AdvancedCandidateMetrics): number {
  return metrics.largestTableSize.starter - metrics.tableCounts.starter * 20
}

function largeTableBiasPriority(metrics: AdvancedCandidateMetrics, settings: AdvancedPlannerSettings): number {
  if (settings.largeTableBias === 'starter') return starterFullnessPriority(metrics) - dessertFullnessPriority(metrics)
  if (settings.largeTableBias === 'balanced') return Math.abs(metrics.largestTableSize.starter - metrics.largestTableSize.dessert)
  return dessertFullnessPriority(metrics) + starterCompactnessPriority(metrics)
}

function compareMetrics(
  a: AdvancedCandidateMetrics,
  b: AdvancedCandidateMetrics,
  settings: AdvancedPlannerSettings,
): number {
  return (
    a.currentRepeatPairs - b.currentRepeatPairs ||
    currentRepeatWeight(a) - currentRepeatWeight(b) ||
    a.historicalRepeatPairs - b.historicalRepeatPairs ||
    mainCourseFullnessPriority(a) - mainCourseFullnessPriority(b) ||
    largeTableBiasPriority(a, settings) - largeTableBiasPriority(b, settings) ||
    a.difficultMainHosts - b.difficultMainHosts ||
    a.preferenceMisses - b.preferenceMisses ||
    a.score - b.score
  )
}

function assignGuestsForCourse(
  tables: Table[],
  nonHosts: Participant[],
  allParticipants: Participant[],
  existingTables: Table[],
  history: HistoryContext | null,
  settings: AdvancedPlannerSettings,
): boolean {
  const participantsById = participantMap(allParticipants)
  const tablePersons = new Map(tables.map((table) => [table.id, tablePersonCount(table, participantsById)]))
  const tableOccupants = new Map(tables.map((table) => [table.id, [table.hostId]]))
  const currentPairCounts = buildPairCounts(existingTables)
  const neighborGraph = buildNeighborGraph(allParticipants)
  const maxSize = settings.courseSettings[tables[0]?.course ?? 'starter'].maxSize
  const targetSize = preferredCourseTarget(tables[0]?.course ?? 'starter', settings)
  const course = tables[0]?.course ?? 'starter'
  const minSize = configuredMinTableSize(course, settings)

  function scoreTable(table: Table, guest: Participant): number {
    const current = tablePersons.get(table.id) ?? 0
    const after = current + guest.count
    if (after > maxSize) return -Infinity

    const occupants = tableOccupants.get(table.id) ?? []
    const underMinBoost = current < minSize ? (minSize - current) * 100 : 0
    const targetPenalty = Math.abs(after - targetSize) * 8
    const smallTablePenalty = after < minSize ? 600 : after === MIN_TABLE_SIZE ? 18 : 0
    const overflowPenalty = Math.max(0, after - targetSize) * (table.course === 'dessert' ? 1 : table.course === 'starter' ? 16 : 10)

    let repeatPenalty = 0
    let historyPenalty = 0
    for (const occupantId of occupants) {
      const key = pairKey(guest.id, occupantId)
      const occupant = participantsById.get(occupantId)
      const personWeight = guest.count * (occupant?.count ?? 1)
      repeatPenalty += (currentPairCounts.get(key) ?? 0) * personWeight * 800
      historyPenalty += (history?.pairCounts.get(key)?.weightedCount ?? 0) * personWeight * 35
    }

    const neighborPenalty = occupants.some((occupantId) => neighborGraph.get(guest.id)?.has(occupantId)) ? 8 : 0
    return underMinBoost - targetPenalty - smallTablePenalty - overflowPenalty - repeatPenalty - historyPenalty - neighborPenalty + Math.random()
  }

  const guests = [...nonHosts].sort((a, b) => b.count - a.count || Math.random() - 0.5)

  for (const guest of guests) {
    let bestTable: Table | null = null
    let bestScore = -Infinity
    for (const table of tables) {
      const score = scoreTable(table, guest)
      if (score > bestScore) {
        bestScore = score
        bestTable = table
      }
    }
    if (!bestTable || bestScore === -Infinity) return false
    bestTable.guestIds.push(guest.id)
    tablePersons.set(bestTable.id, (tablePersons.get(bestTable.id) ?? 0) + guest.count)
    tableOccupants.get(bestTable.id)!.push(guest.id)
  }

  return tables.every((table) => {
    const size = tablePersons.get(table.id) ?? 0
    return size >= configuredMinTableSize(table.course, settings) && size <= maxSize
  })
}

function optimizeGuestAssignments(
  schedule: Schedule,
  participants: Participant[],
  settings: AdvancedPlannerSettings,
  history: HistoryContext | null,
): Schedule {
  const participantsById = participantMap(participants)
  let bestSchedule = cloneSchedule(schedule)
  let bestMetrics = scoreSchedule(bestSchedule, participants, settings, history)

  for (let pass = 0; pass < 8; pass++) {
    if (bestMetrics.currentRepeatPairs === 0) break
    const repeatedParticipantIds = new Set(
      bestMetrics.currentRepeatDetails.flatMap((detail) => [detail.participantAId, detail.participantBId]),
    )
    let passBestSchedule: Schedule | null = null
    let passBestMetrics = bestMetrics

    search:
    for (const course of ['main', 'dessert', 'starter'] as Course[]) {
      const tableIndexes = bestSchedule.tables
        .map((table, index) => ({ table, index }))
        .filter(({ table }) => table.course === course)

      for (const from of tableIndexes) {
        for (const to of tableIndexes) {
          if (from.index === to.index) continue

          for (let guestIndex = 0; guestIndex < from.table.guestIds.length; guestIndex++) {
            const guestId = from.table.guestIds[guestIndex]
            if (!repeatedParticipantIds.has(guestId)) continue
            const moved = cloneSchedule(bestSchedule)
            const [movedGuestId] = moved.tables[from.index].guestIds.splice(guestIndex, 1)
            moved.tables[to.index].guestIds.push(movedGuestId)
            if (isCourseValid(moved, course, participantsById, settings)) {
              const metrics = scoreSchedule(moved, participants, settings, history)
              if (compareMetrics(metrics, passBestMetrics, settings) < 0) {
                passBestSchedule = moved
                passBestMetrics = metrics
                break search
              }
            }
          }

          for (let fromGuestIndex = 0; fromGuestIndex < from.table.guestIds.length; fromGuestIndex++) {
            for (let toGuestIndex = 0; toGuestIndex < to.table.guestIds.length; toGuestIndex++) {
              const fromGuest = from.table.guestIds[fromGuestIndex]
              const toGuest = to.table.guestIds[toGuestIndex]
              if (!repeatedParticipantIds.has(fromGuest) && !repeatedParticipantIds.has(toGuest)) continue
              const swapped = cloneSchedule(bestSchedule)
              swapped.tables[from.index].guestIds[fromGuestIndex] = toGuest
              swapped.tables[to.index].guestIds[toGuestIndex] = fromGuest
              if (isCourseValid(swapped, course, participantsById, settings)) {
                const metrics = scoreSchedule(swapped, participants, settings, history)
                if (compareMetrics(metrics, passBestMetrics, settings) < 0) {
                  passBestSchedule = swapped
                  passBestMetrics = metrics
                  break search
                }
              }
            }
          }
        }
      }
    }

    if (!passBestSchedule) break
    bestSchedule = passBestSchedule
    bestMetrics = passBestMetrics
  }

  return bestSchedule
}

export function generateAdvancedScheduleAttempt(
  participants: Participant[],
  settings: AdvancedPlannerSettings = DEFAULT_ADVANCED_SETTINGS,
  history: HistoryContext | null = null,
  eventDate?: string | null,
): Schedule | null {
  if (participants.length === 0) return null
  const plans = buildTableCountPlans(participants, settings)
  const plan = pickPlan(plans)
  if (!plan) return null

  const tables: Table[] = []
  const alreadyHosting = new Set<string>()

  // Main stays first; the large-table bias decides whether starter or dessert gets first pick next.
  for (const course of courseGenerationOrder(settings)) {
    const hosts = selectHostsForCourse(participants, course, plan.counts[course], alreadyHosting, settings)
    if (!hosts) return null
    for (const host of hosts) alreadyHosting.add(host.id)

    const courseTables = hosts.map((host) => ({
      id: randomId(),
      course,
      hostId: host.id,
      guestIds: [],
    }))
    const hostIds = new Set(hosts.map((host) => host.id))
    const nonHosts = participants.filter((participant) => !hostIds.has(participant.id))

    if (!assignGuestsForCourse(courseTables, nonHosts, participants, tables, history, settings)) {
      return null
    }
    tables.push(...courseTables)
  }

  const orderedTables = COURSES.flatMap((course) => tables.filter((table) => table.course === course))
  const schedule = {
    tables: orderedTables,
    generatedAt: new Date().toISOString(),
    ...(eventDate !== undefined ? { eventDate } : {}),
  }
  return optimizeGuestAssignments(schedule, participants, settings, history)
}

function scheduleKey(schedule: Schedule): string {
  return schedule.tables
    .map((table) => `${table.course}:${table.hostId}>${[...table.guestIds].sort().join(',')}`)
    .sort()
    .join('|')
}

function hostAssignmentKey(schedule: Schedule): string {
  return schedule.tables
    .map((table) => `${table.course}:${table.hostId}`)
    .sort()
    .join('|')
}

function pairDetails(
  pairCounts: Map<string, number>,
  participantsById: Map<string, Participant>,
  predicate: (key: string, count: number) => boolean,
  history: HistoryContext | null,
): CandidatePairDetail[] {
  return [...pairCounts.entries()].flatMap(([key, count]) => {
    if (!predicate(key, count)) return []
    const [participantAId, participantBId] = key.split('::')
    const a = participantsById.get(participantAId)
    const b = participantsById.get(participantBId)
    return [{
      participantAId,
      participantBId,
      count,
      personWeight: (a?.count ?? 1) * (b?.count ?? 1),
      history: history?.pairCounts.get(key),
    }]
  })
}

export function scoreSchedule(
  schedule: Schedule,
  participants: Participant[],
  settings: AdvancedPlannerSettings = DEFAULT_ADVANCED_SETTINGS,
  history: HistoryContext | null = null,
): AdvancedCandidateMetrics {
  const participantsById = participantMap(participants)
  const pairCounts = buildPairCounts(schedule.tables)
  const weights = resolveScoreWeights(settings)
  const hostCourse = new Map(schedule.tables.map((table) => [table.hostId, table.course]))

  const currentRepeatDetails = pairDetails(
    pairCounts,
    participantsById,
    (_key, count) => count > 1,
    history,
  )
  const historicalRepeatDetails = pairDetails(
    pairCounts,
    participantsById,
    (key) => settings.useHistory && Boolean(history?.pairCounts.has(key)),
    history,
  )

  const preferenceIssueParticipantIds: string[] = []
  const preferNotHostParticipantIds: string[] = []
  const difficultMainParticipantIds: string[] = []

  for (const participant of participants) {
    const assigned = hostCourse.get(participant.id) ?? null
    if (participant.preference === 'prefer-not') {
      if (assigned) preferNotHostParticipantIds.push(participant.id)
    } else if (participant.preference && assigned !== participant.preference) {
      preferenceIssueParticipantIds.push(participant.id)
    }
    if (assigned === 'main' && (participant.preference === 'starter' || participant.preference === 'dessert')) {
      difficultMainParticipantIds.push(participant.id)
    }
  }

  const tableCounts = Object.fromEntries(
    COURSES.map((course) => [course, schedule.tables.filter((table) => table.course === course).length]),
  ) as Record<Course, number>
  const largestTableSize = Object.fromEntries(COURSES.map((course) => [course, 0])) as Record<Course, number>
  const tableOfFourByCourse = Object.fromEntries(COURSES.map((course) => [course, 0])) as Record<Course, number>
  let tableOfFourCount = 0
  let tableSizePenalty = 0
  const warnings: string[] = []

  for (const table of schedule.tables) {
    const size = tablePersonCount(table, participantsById)
    const { maxSize } = settings.courseSettings[table.course]
    const minSize = configuredMinTableSize(table.course, settings)
    const targetSize = preferredCourseTarget(table.course, settings)
    largestTableSize[table.course] = Math.max(largestTableSize[table.course], size)
    if (size === MIN_TABLE_SIZE) {
      tableOfFourCount++
      tableOfFourByCourse[table.course]++
    }
    if (size < minSize || size > maxSize) {
      warnings.push(`${table.course} table has ${size} persons outside ${minSize}-${maxSize}.`)
      if (size < minSize) {
        tableSizePenalty += 2_500
      } else {
        const overMax = size - maxSize
        tableSizePenalty += overMax * (table.course === 'main' ? 80 : 45)
      }
    }
    tableSizePenalty += Math.abs(size - targetSize) * 2
    if (size === MIN_TABLE_SIZE) tableSizePenalty += 18
    if (size > targetSize) tableSizePenalty += Math.max(0, size - targetSize) * (table.course === 'dessert' ? 1 : table.course === 'starter' ? 8 : 4)
  }

  if (currentRepeatDetails.length > 0) warnings.push(`${currentRepeatDetails.length} pair(s) meet more than once in this event.`)
  if (historicalRepeatDetails.length > 0) warnings.push(`${historicalRepeatDetails.length} pair(s) already met in imported history.`)
  if (preferenceIssueParticipantIds.length > 0) warnings.push(`${preferenceIssueParticipantIds.length} cooking preference(s) not met.`)
  if (preferNotHostParticipantIds.length > 0) warnings.push(`${preferNotHostParticipantIds.length} prefer-not participant(s) assigned to host.`)
  if (difficultMainParticipantIds.length > 0) warnings.push(`${difficultMainParticipantIds.length} starter/dessert preference(s) assigned to main.`)
  if (tableOfFourCount > 0) warnings.push(`${tableOfFourCount} table(s) have only 4 persons.`)

  const currentRepeatWeight = currentRepeatDetails.reduce(
    (sum, detail) => sum + (detail.count - 1) * detail.personWeight,
    0,
  )
  const historicalRepeatWeight = historicalRepeatDetails.reduce(
    (sum, detail) => sum + (detail.history?.weightedCount ?? 0) * detail.personWeight * detail.count,
    0,
  )

  const scoreBreakdown: AdvancedScoreBreakdown = {
    currentRepeat: currentRepeatWeight * weights.currentRepeat,
    historicalRepeat: historicalRepeatWeight * weights.historicalRepeat,
    preferenceMiss: preferenceIssueParticipantIds.length * weights.preferenceMiss,
    preferNotHost: preferNotHostParticipantIds.length * weights.preferNotHost,
    difficultMain: difficultMainParticipantIds.length * weights.difficultMain,
    tableSize: tableSizePenalty * weights.tableSize,
    total: 0,
  }
  scoreBreakdown.total =
    scoreBreakdown.currentRepeat +
    scoreBreakdown.historicalRepeat +
    scoreBreakdown.preferenceMiss +
    scoreBreakdown.preferNotHost +
    scoreBreakdown.difficultMain +
    scoreBreakdown.tableSize
  const score = scoreBreakdown.total

  return {
    score,
    scoreBreakdown,
    tableCounts,
    largestTableSize,
    tableOfFourByCourse,
    currentRepeatPairs: currentRepeatDetails.length,
    historicalRepeatPairs: historicalRepeatDetails.length,
    preferenceMisses: preferenceIssueParticipantIds.length,
    preferNotHosts: preferNotHostParticipantIds.length,
    difficultMainHosts: difficultMainParticipantIds.length,
    tableOfFourCount,
    warnings,
    currentRepeatDetails,
    historicalRepeatDetails,
    preferenceIssueParticipantIds,
    preferNotHostParticipantIds,
    difficultMainParticipantIds,
  }
}

export function candidateFromSchedule(
  schedule: Schedule,
  participants: Participant[],
  settings: AdvancedPlannerSettings = DEFAULT_ADVANCED_SETTINGS,
  history: HistoryContext | null = null,
): AdvancedScheduleCandidate {
  return {
    id: `candidate-${hashString(scheduleKey(schedule))}`,
    schedule,
    metrics: scoreSchedule(schedule, participants, settings, history),
  }
}

export function scoreExistingSchedule(
  schedule: Schedule,
  participants: Participant[],
  settings: AdvancedPlannerSettings = DEFAULT_ADVANCED_SETTINGS,
  history: HistoryContext | null = null,
): AdvancedScheduleCandidate {
  return {
    ...candidateFromSchedule(schedule, participants, settings, history),
    id: 'current-schedule',
  }
}

export function rankCandidates(
  candidates: AdvancedScheduleCandidate[],
  limit = DEFAULT_LIMIT,
  settings: AdvancedPlannerSettings = DEFAULT_ADVANCED_SETTINGS,
): AdvancedScheduleCandidate[] {
  const sorted = [...candidates].sort(
    (a, b) =>
      compareMetrics(a.metrics, b.metrics, settings),
  )
  const exactSeen = new Set<string>()
  const hostSeen = new Set<string>()
  const selected: AdvancedScheduleCandidate[] = []
  const deferred: AdvancedScheduleCandidate[] = []

  for (const candidate of sorted) {
    const exact = scheduleKey(candidate.schedule)
    if (exactSeen.has(exact)) continue
    exactSeen.add(exact)

    const hostKey = hostAssignmentKey(candidate.schedule)
    if (!hostSeen.has(hostKey) && selected.length < limit) {
      hostSeen.add(hostKey)
      selected.push(candidate)
    } else {
      deferred.push(candidate)
    }
  }

  for (const candidate of deferred) {
    if (selected.length >= limit) break
    selected.push(candidate)
  }

  return selected
}

export function generateAdvancedCandidates(
  participants: Participant[],
  settings: AdvancedPlannerSettings = DEFAULT_ADVANCED_SETTINGS,
  attempts = GENERATION_ATTEMPTS.balanced,
  history: HistoryContext | null = null,
  eventDate?: string | null,
): AdvancedScheduleCandidate[] {
  const candidates: AdvancedScheduleCandidate[] = []
  const activeHistory = settings.useHistory ? history : null
  for (let i = 0; i < attempts; i++) {
    const schedule = generateAdvancedScheduleAttempt(participants, settings, activeHistory, eventDate)
    if (!schedule) continue
    candidates.push(candidateFromSchedule(schedule, participants, settings, activeHistory))
  }
  return rankCandidates(candidates, settings.candidateLimit, settings)
}

export function mergeAdvancedSettings(
  partial: PartialAdvancedPlannerSettings,
): AdvancedPlannerSettings {
  return {
    ...DEFAULT_ADVANCED_SETTINGS,
    ...partial,
    courseSettings: Object.fromEntries(
      COURSES.map((course) => [
        course,
        {
          ...DEFAULT_ADVANCED_SETTINGS.courseSettings[course],
          ...partial.courseSettings?.[course],
        },
      ]),
    ) as Record<Course, CourseTableSettings>,
    scoreWeights: {
      ...partial.scoreWeights,
    },
    candidateLimit: partial.candidateLimit ?? DEFAULT_LIMIT,
  }
}
