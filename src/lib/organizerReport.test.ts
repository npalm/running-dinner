import { describe, expect, it } from 'vitest'
import type { Participant, Schedule } from '../types'
import { buildOrganizerReportData, meetingKey } from './organizerReport'

const participants: Participant[] = [
  {
    id: 'A',
    name: 'Alice en Adam',
    count: 2,
    address: 'A-straat 1',
    coordinates: null,
    preference: 'starter',
    canCook: true,
  },
  {
    id: 'B',
    name: 'Bob en Bea',
    count: 2,
    address: 'B-straat 2',
    coordinates: null,
    preference: 'main',
    canCook: true,
    dietaryWishes: 'vegetarisch',
  },
  {
    id: 'C',
    name: 'Chris',
    count: 1,
    address: 'C-straat 3',
    coordinates: null,
    preference: 'dessert',
    canCook: true,
  },
]

const schedule: Schedule = {
  generatedAt: '2026-05-19T20:00:00.000Z',
  tables: [
    { id: 'starter-1', course: 'starter', hostId: 'A', guestIds: ['B', 'C'] },
    { id: 'main-1', course: 'main', hostId: 'B', guestIds: ['A', 'C'] },
    { id: 'dessert-1', course: 'dessert', hostId: 'C', guestIds: ['A', 'B'] },
  ],
}

describe('buildOrganizerReportData', () => {
  it('builds table, journey and totals data', () => {
    const report = buildOrganizerReportData(schedule, participants)

    expect(report.participantCount).toBe(3)
    expect(report.personCount).toBe(5)
    expect(report.tableCount).toBe(3)
    expect(report.tables[0]).toMatchObject({
      course: 'starter',
      tableNumber: 1,
      totalPersons: 5,
    })
    expect(report.tables[0].host?.name).toBe('Alice en Adam')
    expect(report.tables[0].dietaryWishes).toEqual([
      { name: 'Bob en Bea', wishes: 'vegetarisch' },
    ])
  })

  it('marks host and guest roles per course', () => {
    const report = buildOrganizerReportData(schedule, participants)
    const alice = report.journeys.find((journey) => journey.participant.id === 'A')

    expect(alice?.courses.starter?.role).toBe('host')
    expect(alice?.courses.main?.role).toBe('guest')
    expect(alice?.courses.main?.host?.name).toBe('Bob en Bea')
  })

  it('counts pairwise meetings for the matrix', () => {
    const report = buildOrganizerReportData(schedule, participants)

    expect(report.meetingCounts[meetingKey('A', 'B')]).toBe(3)
    expect(report.duplicatePairs).toEqual([
      {
        a: expect.objectContaining({ id: 'A' }),
        b: expect.objectContaining({ id: 'B' }),
        count: 3,
      },
      {
        a: expect.objectContaining({ id: 'A' }),
        b: expect.objectContaining({ id: 'C' }),
        count: 3,
      },
      {
        a: expect.objectContaining({ id: 'B' }),
        b: expect.objectContaining({ id: 'C' }),
        count: 3,
      },
    ])
  })
})
