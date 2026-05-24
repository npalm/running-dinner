import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ADVANCED_SETTINGS,
  buildHistoryContext,
  generateAdvancedCandidates,
  mergeAdvancedSettings,
  normalizeAddress,
  parseHistoryExport,
  presetScoreWeights,
  rankCandidates,
  resolveScoreWeights,
  scoreExistingSchedule,
  type AdvancedScheduleCandidate,
  type HistorySource,
} from './advancedPlanner'
import type { Participant, Schedule } from '../types'

let idCounter = 0

function makeParticipant(overrides: Partial<Participant> = {}): Participant {
  const id = String(++idCounter)
  return {
    id,
    name: `Participant ${id}`,
    count: 1,
    address: `Street ${id}, Eindhoven`,
    coordinates: { lat: 51.4 + idCounter * 0.001, lng: 5.4 + idCounter * 0.001 },
    preference: null,
    canCook: true,
    ...overrides,
  }
}

function makeParticipants(count: number): Participant[] {
  idCounter = 0
  return Array.from({ length: count }, () => makeParticipant())
}

function tableSize(schedule: Schedule, participants: Participant[], tableId: string): number {
  const pMap = new Map(participants.map((participant) => [participant.id, participant]))
  const table = schedule.tables.find((candidate) => candidate.id === tableId)!
  return [table.hostId, ...table.guestIds].reduce((sum, id) => sum + (pMap.get(id)?.count ?? 1), 0)
}

describe('normalizeAddress', () => {
  it('normalizes punctuation, casing and spacing', () => {
    expect(normalizeAddress('  Marktstraat 1-A, Eindhoven  ')).toBe('marktstraat 1 a eindhoven')
  })
})

describe('buildHistoryContext', () => {
  it('reports ambiguous address matches and duplicate source pair counts', () => {
    const current = [
      makeParticipant({ id: 'a1', address: 'Shared 1, Eindhoven' }),
      makeParticipant({ id: 'a2', address: 'Shared 1, Eindhoven' }),
      makeParticipant({ id: 'b', address: 'Beta 2, Eindhoven' }),
    ]
    const oldParticipants = [
      makeParticipant({ id: 'old-a', address: 'Shared 1, Eindhoven' }),
      makeParticipant({ id: 'old-b', address: 'Beta 2, Eindhoven' }),
      makeParticipant({ id: 'old-c', address: 'Gamma 3, Eindhoven' }),
    ]
    const source: HistorySource = {
      id: 'history',
      label: 'history.json',
      eventDate: '2025-01-01',
      participants: oldParticipants,
      schedule: {
        generatedAt: '2025-01-01T10:00:00Z',
        tables: [
          { id: 't1', course: 'starter', hostId: 'old-a', guestIds: ['old-b'] },
          { id: 't2', course: 'main', hostId: 'old-a', guestIds: ['old-b', 'old-c'] },
        ],
      },
    }

    const history = buildHistoryContext(current, [source])

    expect(history.summaries[0].ambiguousAddresses).toEqual(['Shared 1, Eindhoven'])
    expect(history.summaries[0].unmatchedHouseholds).toBe(1)
    expect(history.pairCounts.size).toBe(0)
  })

  it('matches history by exact normalized address and ignores unmatched households', () => {
    const current = [
      makeParticipant({ id: 'current-a', address: 'Alpha 1, Eindhoven' }),
      makeParticipant({ id: 'current-b', address: 'Beta 2, Eindhoven' }),
    ]
    const oldParticipants = [
      makeParticipant({ id: 'old-a', address: 'alpha 1 eindhoven' }),
      makeParticipant({ id: 'old-b', address: 'Beta 2, Eindhoven' }),
      makeParticipant({ id: 'old-c', address: 'Other 3, Eindhoven' }),
    ]
    const source: HistorySource = {
      id: 'history',
      label: 'history.json',
      eventDate: '2025-01-01',
      participants: oldParticipants,
      schedule: {
        generatedAt: '2025-01-01T10:00:00Z',
        eventDate: '2025-01-01',
        tables: [{ id: 't1', course: 'starter', hostId: 'old-a', guestIds: ['old-b', 'old-c'] }],
      },
    }

    const history = buildHistoryContext(current, [source])

    expect(history.summaries[0].matchedHouseholds).toBe(2)
    expect(history.summaries[0].unmatchedHouseholds).toBe(1)
    expect(history.pairCounts.size).toBe(1)
  })

  it('weights the most recent history source more strongly', () => {
    const current = [
      makeParticipant({ id: 'a', address: 'A 1, Eindhoven' }),
      makeParticipant({ id: 'b', address: 'B 1, Eindhoven' }),
      makeParticipant({ id: 'c', address: 'C 1, Eindhoven' }),
    ]
    const old = current.map((participant) => ({ ...participant, id: `old-${participant.id}` }))
    const sources: HistorySource[] = [
      {
        id: 'older',
        label: '2024.json',
        eventDate: '2024-01-01',
        participants: old,
        schedule: {
          generatedAt: '2024-01-01T10:00:00Z',
          tables: [{ id: 't-old', course: 'starter', hostId: 'old-a', guestIds: ['old-c'] }],
        },
      },
      {
        id: 'latest',
        label: '2025.json',
        eventDate: '2025-01-01',
        participants: old,
        schedule: {
          generatedAt: '2025-01-01T10:00:00Z',
          tables: [{ id: 't-new', course: 'starter', hostId: 'old-a', guestIds: ['old-b'] }],
        },
      },
    ]

    const history = buildHistoryContext(current, sources)

    expect(history.pairCounts.get('a::b')?.weightedCount).toBeGreaterThan(
      history.pairCounts.get('a::c')?.weightedCount ?? 0,
    )
  })
})

describe('parseHistoryExport', () => {
  it('parses a valid history export and falls back to generated date metadata', () => {
    const participants = [makeParticipant({ id: 'p1' }), makeParticipant({ id: 'p2' })]
    const source = parseHistoryExport({
      participants,
      schedule: {
        generatedAt: '2025-01-01T10:00:00Z',
        tables: [{ id: 't1', course: 'starter', hostId: 'p1', guestIds: ['p2'] }],
      },
    }, 'history.json', 'fixed-id')

    expect(source.id).toBe('fixed-id')
    expect(source.label).toBe('history.json')
    expect(source.eventDate).toBe('2025-01-01T10:00:00Z')
  })

  it('rejects invalid history exports', () => {
    expect(() => parseHistoryExport(null, 'bad.json')).toThrow('expected JSON object')
    expect(() => parseHistoryExport({ participants: [] }, 'bad.json')).toThrow('missing participants or schedule')
  })
})

describe('advanced settings helpers', () => {
  it('merges partial course settings and score weights with defaults', () => {
    const settings = mergeAdvancedSettings({
      preset: 'balanced',
      courseSettings: {
        main: { maxSize: 7 },
      },
      scoreWeights: {
        tableSize: 9,
      },
    })

    expect(settings.courseSettings.main).toEqual({ minSize: 4, targetSize: 6, maxSize: 7 })
    expect(settings.courseSettings.starter).toEqual(DEFAULT_ADVANCED_SETTINGS.courseSettings.starter)
    expect(resolveScoreWeights(settings).tableSize).toBe(9)
    expect(presetScoreWeights('balanced').currentRepeat).toBe(800)
  })
})

describe('generateAdvancedCandidates', () => {
  it('returns valid top candidates with course-specific max sizes', () => {
    const participants = makeParticipants(24)
    const candidates = generateAdvancedCandidates(participants, DEFAULT_ADVANCED_SETTINGS, 30)

    expect(candidates.length).toBeGreaterThan(0)
    for (const candidate of candidates) {
      const hostIds = candidate.schedule.tables.map((table) => table.hostId)
      expect(new Set(hostIds).size).toBe(hostIds.length)

      for (const table of candidate.schedule.tables) {
        const size = tableSize(candidate.schedule, participants, table.id)
        expect(size).toBeGreaterThanOrEqual(4)
        expect(size).toBeLessThanOrEqual(DEFAULT_ADVANCED_SETTINGS.courseSettings[table.course].maxSize)
      }
    }
  })

  it('avoids 4-person starter and dessert tables in generated options', () => {
    idCounter = 0
    const counts: Array<1 | 2 | 3> = [2, 2, 2, 2, 3, 2, 2, 2, 2, 2, 2]
    const participants = counts.map((count) => makeParticipant({ count }))
    const candidates = generateAdvancedCandidates(participants, DEFAULT_ADVANCED_SETTINGS, 80)

    expect(candidates.length).toBeGreaterThan(0)
    for (const candidate of candidates) {
      for (const table of candidate.schedule.tables) {
        const size = tableSize(candidate.schedule, participants, table.id)
        if (table.course === 'starter' || table.course === 'dessert') {
          expect(size).toBeGreaterThanOrEqual(5)
        }
      }
    }
  })

  it('uses a flexible main-course maximum to reduce current-event repeats', () => {
    idCounter = 0
    const participants = [
      makeParticipant({ name: 'Niek en Susan', count: 2, preference: 'dessert' }),
      makeParticipant({ name: 'Thorsten en Marijke', count: 2, preference: 'starter' }),
      makeParticipant({ name: 'Mauro en Kathelijne', count: 2, preference: 'dessert' }),
      makeParticipant({ name: 'Frans en Astrid', count: 2, preference: 'main' }),
      makeParticipant({ name: 'Beant, Zubin en Ameli', count: 3, preference: 'main' }),
      makeParticipant({ name: 'Loek en Reem', count: 2, preference: 'starter' }),
      makeParticipant({ name: 'Ann en Wouter', count: 2, preference: 'dessert' }),
      makeParticipant({ name: 'Lieuwe en Janne', count: 2, preference: 'dessert' }),
      makeParticipant({ name: 'Carst en Sabien', count: 2, preference: 'main' }),
      makeParticipant({ name: 'Paul en Margriet', count: 2, preference: 'dessert' }),
      makeParticipant({ name: 'Rik en Susan', count: 2, preference: 'main' }),
    ]
    const settings = {
      ...DEFAULT_ADVANCED_SETTINGS,
      courseSettings: {
        ...DEFAULT_ADVANCED_SETTINGS.courseSettings,
        main: { minSize: 4, targetSize: 6, maxSize: 7 },
      },
    }

    const candidates = generateAdvancedCandidates(participants, settings, 500)

    expect(candidates.length).toBeGreaterThan(0)
    expect(candidates[0].metrics.currentRepeatPairs).toBeLessThanOrEqual(1)
    expect(candidates[0].metrics.largestTableSize.main).toBe(7)
  }, 10_000)
})

describe('rankCandidates', () => {
  it('prioritizes fewer current-event repeats over lower raw score', () => {
    const schedule: Schedule = { generatedAt: '2026-01-01T10:00:00Z', tables: [] }
    const worseRawScore: AdvancedScheduleCandidate = {
      id: 'no-current-repeats',
      schedule,
      metrics: {
        score: 5000,
        tableCounts: { starter: 1, main: 1, dessert: 1 },
        largestTableSize: { starter: 6, main: 6, dessert: 6 },
        tableOfFourByCourse: { starter: 0, main: 0, dessert: 0 },
        currentRepeatPairs: 0,
        historicalRepeatPairs: 12,
        preferenceMisses: 3,
        preferNotHosts: 0,
        difficultMainHosts: 0,
        tableOfFourCount: 0,
        warnings: [],
        currentRepeatDetails: [],
        historicalRepeatDetails: [],
        preferenceIssueParticipantIds: [],
        preferNotHostParticipantIds: [],
        difficultMainParticipantIds: [],
      },
    }
    const betterRawScore: AdvancedScheduleCandidate = {
      ...worseRawScore,
      id: 'has-current-repeats',
      metrics: {
        ...worseRawScore.metrics,
        score: 10,
        currentRepeatPairs: 1,
        historicalRepeatPairs: 0,
      },
    }

    expect(rankCandidates([betterRawScore, worseRawScore], 2)[0].id).toBe('no-current-repeats')
  })

  it('prefers fuller mains and less oversized starters when repeat counts are tied', () => {
    const schedule: Schedule = { generatedAt: '2026-01-01T10:00:00Z', tables: [] }
    const base: AdvancedScheduleCandidate = {
      id: 'base',
      schedule,
      metrics: {
        score: 100,
        tableCounts: { starter: 3, main: 4, dessert: 3 },
        largestTableSize: { starter: 8, main: 6, dessert: 8 },
        tableOfFourByCourse: { starter: 0, main: 0, dessert: 0 },
        currentRepeatPairs: 1,
        historicalRepeatPairs: 0,
        preferenceMisses: 0,
        preferNotHosts: 0,
        difficultMainHosts: 0,
        tableOfFourCount: 0,
        warnings: [],
        currentRepeatDetails: [],
        historicalRepeatDetails: [],
        preferenceIssueParticipantIds: [],
        preferNotHostParticipantIds: [],
        difficultMainParticipantIds: [],
      },
    }
    const betterShape: AdvancedScheduleCandidate = {
      ...base,
      id: 'fuller-main-compact-starter',
      metrics: {
        ...base.metrics,
        score: 120,
        tableCounts: { starter: 4, main: 4, dessert: 3 },
        largestTableSize: { starter: 6, main: 7, dessert: 8 },
      },
    }

    expect(rankCandidates([base, betterShape], 2)[0].id).toBe('fuller-main-compact-starter')
  })

  it('prefers fuller dessert tables when repeat counts are tied', () => {
    const schedule: Schedule = { generatedAt: '2026-01-01T10:00:00Z', tables: [] }
    const smallerDesserts: AdvancedScheduleCandidate = {
      id: 'smaller-desserts',
      schedule,
      metrics: {
        score: 100,
        tableCounts: { starter: 3, main: 4, dessert: 4 },
        largestTableSize: { starter: 8, main: 7, dessert: 6 },
        tableOfFourByCourse: { starter: 0, main: 1, dessert: 0 },
        currentRepeatPairs: 1,
        historicalRepeatPairs: 0,
        preferenceMisses: 0,
        preferNotHosts: 0,
        difficultMainHosts: 0,
        tableOfFourCount: 1,
        warnings: [],
        currentRepeatDetails: [],
        historicalRepeatDetails: [],
        preferenceIssueParticipantIds: [],
        preferNotHostParticipantIds: [],
        difficultMainParticipantIds: [],
      },
    }
    const fullerDesserts: AdvancedScheduleCandidate = {
      ...smallerDesserts,
      id: 'fuller-desserts',
      metrics: {
        ...smallerDesserts.metrics,
        score: 120,
        tableCounts: { starter: 3, main: 4, dessert: 3 },
        largestTableSize: { starter: 8, main: 7, dessert: 8 },
      },
    }

    expect(rankCandidates([smallerDesserts, fullerDesserts], 2)[0].id).toBe('fuller-desserts')
  })

  it('lets the large-table bias switch ranking between dessert and starter', () => {
    const schedule: Schedule = { generatedAt: '2026-01-01T10:00:00Z', tables: [] }
    const fullerStarter: AdvancedScheduleCandidate = {
      id: 'fuller-starter',
      schedule,
      metrics: {
        score: 100,
        tableCounts: { starter: 3, main: 4, dessert: 4 },
        largestTableSize: { starter: 8, main: 7, dessert: 6 },
        tableOfFourByCourse: { starter: 0, main: 1, dessert: 0 },
        currentRepeatPairs: 1,
        historicalRepeatPairs: 0,
        preferenceMisses: 0,
        preferNotHosts: 0,
        difficultMainHosts: 0,
        tableOfFourCount: 1,
        warnings: [],
        currentRepeatDetails: [],
        historicalRepeatDetails: [],
        preferenceIssueParticipantIds: [],
        preferNotHostParticipantIds: [],
        difficultMainParticipantIds: [],
      },
    }
    const fullerDessert: AdvancedScheduleCandidate = {
      ...fullerStarter,
      id: 'fuller-dessert',
      metrics: {
        ...fullerStarter.metrics,
        tableCounts: { starter: 4, main: 4, dessert: 3 },
        largestTableSize: { starter: 6, main: 7, dessert: 8 },
      },
    }
    const starterSettings = {
      ...DEFAULT_ADVANCED_SETTINGS,
      largeTableBias: 'starter' as const,
    }

    expect(rankCandidates([fullerStarter, fullerDessert], 2)[0].id).toBe('fuller-dessert')
    expect(rankCandidates([fullerStarter, fullerDessert], 2, starterSettings)[0].id).toBe('fuller-starter')
  })
})

describe('scoreExistingSchedule', () => {
  it('uses custom score weights in the score breakdown', () => {
    const participants = [
      makeParticipant({ id: 'a', preference: 'dessert' }),
      makeParticipant({ id: 'b' }),
      makeParticipant({ id: 'c' }),
      makeParticipant({ id: 'd' }),
    ]
    const schedule: Schedule = {
      generatedAt: '2026-01-01T10:00:00Z',
      tables: [{ id: 's', course: 'starter', hostId: 'a', guestIds: ['b', 'c', 'd'] }],
    }
    const settings = {
      ...DEFAULT_ADVANCED_SETTINGS,
      scoreWeights: {
        preferenceMiss: 100,
      },
    }

    const scored = scoreExistingSchedule(schedule, participants, settings, null)

    expect(scored.metrics.preferenceMisses).toBe(1)
    expect(scored.metrics.scoreBreakdown?.preferenceMiss).toBe(100)
  })

  it('scores historical repeat pairs on an existing schedule baseline', () => {
    const participants = [
      makeParticipant({ id: 'a', address: 'A 1, Eindhoven' }),
      makeParticipant({ id: 'b', address: 'B 1, Eindhoven' }),
      makeParticipant({ id: 'c', address: 'C 1, Eindhoven' }),
      makeParticipant({ id: 'd', address: 'D 1, Eindhoven' }),
    ]
    const history = buildHistoryContext(participants, [
      {
        id: 'history',
        label: 'history.json',
        eventDate: '2025-01-01',
        participants: participants.map((participant) => ({ ...participant, id: `old-${participant.id}` })),
        schedule: {
          generatedAt: '2025-01-01T10:00:00Z',
          tables: [{ id: 'h1', course: 'starter', hostId: 'old-a', guestIds: ['old-b'] }],
        },
      },
    ])
    const schedule: Schedule = {
      generatedAt: '2026-01-01T10:00:00Z',
      tables: [
        { id: 's', course: 'starter', hostId: 'a', guestIds: ['b', 'c', 'd'] },
        { id: 'm', course: 'main', hostId: 'b', guestIds: ['a', 'c', 'd'] },
        { id: 'd', course: 'dessert', hostId: 'c', guestIds: ['a', 'b', 'd'] },
      ],
    }

    const scored = scoreExistingSchedule(schedule, participants, DEFAULT_ADVANCED_SETTINGS, history)

    expect(scored.metrics.historicalRepeatPairs).toBe(1)
    expect(scored.metrics.currentRepeatPairs).toBeGreaterThan(0)
  })

  it('does not let one course max overrun dominate the whole baseline score', () => {
    const participants = [
      makeParticipant({ id: 'host', count: 3 }),
      makeParticipant({ id: 'guest-a', count: 2 }),
      makeParticipant({ id: 'guest-b', count: 2 }),
    ]
    const schedule: Schedule = {
      generatedAt: '2026-01-01T10:00:00Z',
      tables: [
        { id: 'main-over', course: 'main', hostId: 'host', guestIds: ['guest-a', 'guest-b'] },
      ],
    }

    const scored = scoreExistingSchedule(schedule, participants, DEFAULT_ADVANCED_SETTINGS, null)

    expect(scored.metrics.largestTableSize.main).toBe(7)
    expect(scored.metrics.score).toBeLessThan(1000)
    expect(scored.metrics.warnings.some((warning) => warning.includes('outside'))).toBe(true)
  })
})
