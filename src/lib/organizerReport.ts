import type { Course, LatLng, Participant, Schedule } from '../types'
import { computeMeetings } from './schedule'

export const REPORT_COURSES: Course[] = ['starter', 'main', 'dessert']

export interface ReportPerson {
  id: string
  name: string
  count: number
  address: string
  coordinates: LatLng | null
  email?: string
  dietaryWishes?: string
}

export interface ReportTable {
  id: string
  course: Course
  tableNumber: number
  host: ReportPerson | null
  guests: ReportPerson[]
  totalPersons: number
  dietaryWishes: Array<{ name: string; wishes: string }>
}

export interface ReportJourneyCourse {
  course: Course
  host: ReportPerson | null
  role: 'host' | 'guest'
  tablemates: ReportPerson[]
}

export interface ReportJourney {
  participant: ReportPerson
  courses: Record<Course, ReportJourneyCourse | null>
}

export interface OrganizerReportData {
  generatedAt: string
  eventDate?: string | null
  participantCount: number
  personCount: number
  tableCount: number
  tables: ReportTable[]
  journeys: ReportJourney[]
  meetingCounts: Record<string, number>
  duplicatePairs: Array<{ a: ReportPerson; b: ReportPerson; count: number }>
  dietaryWishes: Array<{ participant: ReportPerson; wishes: string }>
  nonCookingParticipants: ReportPerson[]
}

function personFromParticipant(participant: Participant): ReportPerson {
  return {
    id: participant.id,
    name: participant.name,
    count: participant.count,
    address: participant.address,
    coordinates: participant.coordinates,
    email: participant.email,
    dietaryWishes: participant.dietaryWishes,
  }
}

export function meetingKey(aId: string, bId: string): string {
  return [aId, bId].sort().join('::')
}

export function buildOrganizerReportData(
  schedule: Schedule,
  participants: Participant[],
): OrganizerReportData {
  const personMap = new Map(participants.map((participant) => [participant.id, personFromParticipant(participant)]))
  const tableCountByCourse = new Map<Course, number>()

  const tables: ReportTable[] = REPORT_COURSES.flatMap((course) =>
    schedule.tables
      .filter((table) => table.course === course)
      .map((table) => {
        const tableNumber = (tableCountByCourse.get(course) ?? 0) + 1
        tableCountByCourse.set(course, tableNumber)

        const host = personMap.get(table.hostId) ?? null
        const guests = table.guestIds.flatMap((id) => {
          const person = personMap.get(id)
          return person ? [person] : []
        })
        const all = host ? [host, ...guests] : guests

        return {
          id: table.id,
          course,
          tableNumber,
          host,
          guests,
          totalPersons: all.reduce((sum, person) => sum + person.count, 0),
          dietaryWishes: all
            .filter((person) => person.dietaryWishes)
            .map((person) => ({ name: person.name, wishes: person.dietaryWishes! })),
        }
      }),
  )

  const journeyByParticipant = new Map<string, ReportJourney>()
  for (const participant of participants) {
    journeyByParticipant.set(participant.id, {
      participant: personFromParticipant(participant),
      courses: { starter: null, main: null, dessert: null },
    })
  }

  for (const table of schedule.tables) {
    const host = personMap.get(table.hostId) ?? null
    const allIds = [table.hostId, ...table.guestIds]

    for (const participantId of allIds) {
      const journey = journeyByParticipant.get(participantId)
      if (!journey) continue

      journey.courses[table.course] = {
        course: table.course,
        host,
        role: participantId === table.hostId ? 'host' : 'guest',
        tablemates: allIds
          .filter((id) => id !== participantId)
          .flatMap((id) => {
            const person = personMap.get(id)
            return person ? [person] : []
          }),
      }
    }
  }

  const meetingCounts: Record<string, number> = {}
  for (const table of schedule.tables) {
    const allIds = [table.hostId, ...table.guestIds]
    for (let i = 0; i < allIds.length; i++) {
      for (let j = i + 1; j < allIds.length; j++) {
        const key = meetingKey(allIds[i], allIds[j])
        meetingCounts[key] = (meetingCounts[key] ?? 0) + 1
      }
    }
  }

  const meetings = computeMeetings(schedule, participants)
  const duplicatePairs = meetings.duplicatePairs.flatMap(([aId, bId, count]) => {
    const a = personMap.get(aId)
    const b = personMap.get(bId)
    return a && b ? [{ a, b, count }] : []
  })

  const hostIds = new Set(schedule.tables.map((table) => table.hostId))
  const nonCookingParticipants = participants
    .filter((participant) => !hostIds.has(participant.id))
    .map(personFromParticipant)

  return {
    generatedAt: schedule.generatedAt,
    eventDate: schedule.eventDate ?? null,
    participantCount: participants.length,
    personCount: participants.reduce((sum, participant) => sum + participant.count, 0),
    tableCount: schedule.tables.length,
    tables,
    journeys: participants.flatMap((participant) => {
      const journey = journeyByParticipant.get(participant.id)
      return journey ? [journey] : []
    }),
    meetingCounts,
    duplicatePairs,
    dietaryWishes: participants
      .filter((participant) => participant.dietaryWishes)
      .map((participant) => ({
        participant: personFromParticipant(participant),
        wishes: participant.dietaryWishes!,
      })),
    nonCookingParticipants,
  }
}
