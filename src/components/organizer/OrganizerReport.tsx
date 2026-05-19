import type { CardData, CardTemplates } from '../../lib/cards'
import { applyTemplate } from '../../lib/cards'
import { computeDistanceStats } from '../../lib/stats'
import {
  REPORT_COURSES,
  buildOrganizerReportData,
  meetingKey,
  type OrganizerReportData,
  type ReportPerson,
  type ReportTable,
} from '../../lib/organizerReport'
import type { Course, Participant, Schedule } from '../../types'
import type { Language } from '../../i18n'
import { Button } from '../ui/Button'

interface Props {
  schedule: Schedule
  participants: Participant[]
  cards: CardData[]
  templates: CardTemplates
  language: Language
  onPrint: () => void
}

const COURSE_META: Record<Course, { nl: string; en: string; time: string }> = {
  starter: { nl: 'Voorgerecht', en: 'Starter', time: '18:00' },
  main: { nl: 'Hoofdgerecht', en: 'Main course', time: '19:15' },
  dessert: { nl: 'Nagerecht', en: 'Dessert', time: '21:00' },
}

const CARD_LABELS: Record<CardData['type'], { nl: string; en: string }> = {
  welcome: { nl: 'start', en: 'start' },
  'starter-to-main': { nl: 'openen na voorgerecht', en: 'open after starter' },
  'main-to-dessert': { nl: 'openen na hoofdgerecht', en: 'open after main course' },
}

const COURSE_COLORS: Record<Course | 'none', string> = {
  starter: '#16a34a',
  main: '#ea580c',
  dessert: '#7c3aed',
  none: '#6b7280',
}

const COPY = {
  nl: {
    title: 'Organisatordocument',
    subtitle: 'Volledig overzicht voor de avond zelf',
    generated: 'Gegenereerd',
    households: 'Huishoudens',
    persons: 'Personen',
    tables: 'Tafels',
    cards: 'Kaartjes',
    createPdf: 'Organizer PDF maken',
    intro:
      'Print dit document of kies "Opslaan als PDF". Het bevat planning, reisschema, tafels, ontmoetingen en kaartjesoverzicht.',
    summary: 'Samenvatting',
    attention: 'Aandachtspunten',
    noWarnings: 'Geen aandachtspunten.',
    planning: 'Planning: wie kookt wanneer',
    journey: 'Reisschema per koppel',
    tablesByCourse: 'Tafels per gang',
    addressMap: 'Kaart met adressen',
    addressMapHint: 'Schematische kaart op basis van beschikbare coördinaten. Nummers verwijzen naar de adreslijst.',
    noMapCoordinates: 'Geen coördinaten beschikbaar voor een kaart.',
    missingMapCoordinates: 'Zonder coördinaten',
    openInMaps: 'Maps',
    mapNumber: 'Nr.',
    matrix: 'Ontmoetingsmatrix',
    cardOverview: 'Kaartjesoverzicht',
    distances: 'Loopafstanden',
    dietary: 'Dieetwensen en allergieën',
    noDietary: 'Geen dieetwensen opgegeven.',
    noDuplicates: 'Geen herhaalde ontmoetingen.',
    duplicatePairs: 'Herhaalde ontmoetingen',
    nonCooking: 'Kookt niet',
    host: 'Kok',
    guests: 'Gasten',
    role: 'Rol',
    at: 'Bij',
    address: 'Adres',
    deliverTo: 'Bezorgen bij',
    destination: 'Bestemming',
    message: 'Tekst',
    total: 'Totaal',
    course: 'Gang',
    household: 'Koppel',
    table: 'Tafel',
    count: 'Aantal',
    email: 'E-mail',
    wishes: 'Wensen',
    tablemates: 'Tafelgenoten',
    hostRole: 'kookt',
    guestRole: 'gast',
    unknown: 'Onbekend',
    none: 'Geen',
    metersDisclaimer: 'Luchtlijnafstanden, werkelijke looproute kan langer zijn.',
  },
  en: {
    title: 'Organizer document',
    subtitle: 'Complete overview for the event evening',
    generated: 'Generated',
    households: 'Households',
    persons: 'Persons',
    tables: 'Tables',
    cards: 'Cards',
    createPdf: 'Create organizer PDF',
    intro:
      'Print this document or choose "Save as PDF". It includes planning, journeys, tables, meetings and card overview.',
    summary: 'Summary',
    attention: 'Attention points',
    noWarnings: 'No attention points.',
    planning: 'Planning: who cooks when',
    journey: 'Journey per household',
    tablesByCourse: 'Tables per course',
    addressMap: 'Map with addresses',
    addressMapHint: 'Schematic map based on available coordinates. Numbers refer to the address list.',
    noMapCoordinates: 'No coordinates available for a map.',
    missingMapCoordinates: 'Without coordinates',
    openInMaps: 'Maps',
    mapNumber: 'No.',
    matrix: 'Meeting matrix',
    cardOverview: 'Card overview',
    distances: 'Walking distances',
    dietary: 'Dietary wishes and allergies',
    noDietary: 'No dietary wishes provided.',
    noDuplicates: 'No repeated meetings.',
    duplicatePairs: 'Repeated meetings',
    nonCooking: 'Not cooking',
    host: 'Host',
    guests: 'Guests',
    role: 'Role',
    at: 'At',
    address: 'Address',
    deliverTo: 'Deliver to',
    destination: 'Destination',
    message: 'Message',
    total: 'Total',
    course: 'Course',
    household: 'Household',
    table: 'Table',
    count: 'Count',
    email: 'Email',
    wishes: 'Wishes',
    tablemates: 'Tablemates',
    hostRole: 'hosts',
    guestRole: 'guest',
    unknown: 'Unknown',
    none: 'None',
    metersDisclaimer: 'Straight-line distances, actual walking route may be longer.',
  },
} as const

type ReportCopy = typeof COPY.nl | typeof COPY.en

function courseLabel(course: Course, language: Language): string {
  return COURSE_META[course][language]
}

function cardTemplate(card: CardData, templates: CardTemplates): string {
  if (card.type === 'welcome') return templates.welcome
  if (card.type === 'starter-to-main') return templates.starterToMain
  return templates.mainToDessert
}

function streetOnly(address: string): string {
  return address.replace(/,?\s*\d{4}\s*[A-Z]{2}\b.*/i, '').replace(/,.*$/, '').trim()
}

function formatDate(value: string, language: Language): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString(language === 'nl' ? 'nl-NL' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function formatM(m: number | null): string {
  if (m === null) return '-'
  if (m >= 1000) return `${(m / 1000).toFixed(1)} km`
  return `${m} m`
}

function mapsUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
}

function lonToWorldX(lng: number, zoom: number): number {
  return ((lng + 180) / 360) * 256 * 2 ** zoom
}

function latToWorldY(lat: number, zoom: number): number {
  const latRad = (lat * Math.PI) / 180
  return ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * 256 * 2 ** zoom
}

function localizedWarning(warning: string, language: Language): string {
  if (language === 'en') return warning

  const variableTables = warning.match(
    /^Cook constraint: only (\d+) hosts for (\d+) courses\. Using variable table counts \(([^)]+)\) so everyone can cook\.$/,
  )
  if (variableTables) {
    const [, hosts, courses, counts] = variableTables
    return `Kookbeperking: er zijn maar ${hosts} kookadressen voor ${courses} gangen. Variabel aantal tafels gebruikt (${counts}), zodat iedereen kan koken.`
  }

  const nonCooking = warning.match(
    /^Cook constraint: (\d+) participant\(s\) will not host\. Enable variable tables to allow everyone to cook\.$/,
  )
  if (nonCooking) {
    const [, count] = nonCooking
    return `Kookbeperking: ${count} deelnemer(s) koken niet. Schakel variabele tafels in zodat iedereen kan koken.`
  }

  const tableSize = warning.match(/^Table (.+) \((starter|main|dessert)\) has (\d+) persons — outside 4–8 range\.$/)
  if (tableSize) {
    const [, tableId, course, persons] = tableSize
    return `Tafel ${tableId} (${courseLabel(course as Course, language)}) heeft ${persons} personen — buiten de marge van 4-8.`
  }

  const missingCourse = warning.match(/^Participant (.+) does not appear in all 3 courses \(found: (\d+)\)\.$/)
  if (missingCourse) {
    const [, name, found] = missingCourse
    return `Deelnemer ${name} komt niet in alle 3 gangen voor (${found} gevonden).`
  }

  return warning
}

function personLine(person: ReportPerson | null, copy: ReportCopy): string {
  if (!person) return copy.unknown
  return `${person.name} (${person.count})`
}

function names(people: ReportPerson[], copy: ReportCopy): string {
  return people.length > 0 ? people.map((person) => person.name).join(', ') : copy.none
}

function tableTitle(table: ReportTable, language: Language, copy: ReportCopy): string {
  return `${courseLabel(table.course, language)} · ${copy.table} ${table.tableNumber}`
}

function MatrixCell({ count }: { count: number }) {
  const className =
    count === 0
      ? 'org-report-cell-zero'
      : count === 1
        ? 'org-report-cell-one'
        : count === 2
          ? 'org-report-cell-two'
          : 'org-report-cell-many'

  return <td className={`org-report-matrix-cell ${className}`}>{count}</td>
}

function AddressMapPage({
  report,
  language,
}: {
  report: OrganizerReportData
  language: Language
}) {
  const copy = COPY[language]
  const hostCourse = new Map<string, Course>()
  for (const table of report.tables) {
    if (table.host) hostCourse.set(table.host.id, table.course)
  }

  const people = report.journeys.map((journey) => journey.participant)
  const mappedPeople = people.filter((person) => person.coordinates)
  const missingPeople = people.filter((person) => !person.coordinates)
  const width = 760
  const height = 430
  const padding = 34

  const latValues = mappedPeople.map((person) => person.coordinates!.lat)
  const lngValues = mappedPeople.map((person) => person.coordinates!.lng)
  const minLat = latValues.length > 0 ? Math.min(...latValues) : 0
  const maxLat = latValues.length > 0 ? Math.max(...latValues) : 0
  const minLng = lngValues.length > 0 ? Math.min(...lngValues) : 0
  const maxLng = lngValues.length > 0 ? Math.max(...lngValues) : 0
  const zoom = mappedPeople.length === 1
    ? 15
    : Array.from({ length: 9 }, (_, index) => 18 - index).find((candidateZoom) => {
        const xSpan = Math.abs(lonToWorldX(maxLng, candidateZoom) - lonToWorldX(minLng, candidateZoom))
        const ySpan = Math.abs(latToWorldY(minLat, candidateZoom) - latToWorldY(maxLat, candidateZoom))
        return xSpan <= width - padding * 2 && ySpan <= height - padding * 2
      }) ?? 10

  const centerX = mappedPeople.length === 1
    ? lonToWorldX(mappedPeople[0].coordinates!.lng, zoom)
    : (lonToWorldX(minLng, zoom) + lonToWorldX(maxLng, zoom)) / 2
  const centerY = mappedPeople.length === 1
    ? latToWorldY(mappedPeople[0].coordinates!.lat, zoom)
    : (latToWorldY(minLat, zoom) + latToWorldY(maxLat, zoom)) / 2
  const mapLeft = centerX - width / 2
  const mapTop = centerY - height / 2
  const tileMinX = Math.floor(mapLeft / 256)
  const tileMaxX = Math.floor((mapLeft + width) / 256)
  const tileMinY = Math.floor(mapTop / 256)
  const tileMaxY = Math.floor((mapTop + height) / 256)
  const maxTile = 2 ** zoom
  const tiles = []

  for (let tileX = tileMinX; tileX <= tileMaxX; tileX++) {
    for (let tileY = tileMinY; tileY <= tileMaxY; tileY++) {
      if (tileY < 0 || tileY >= maxTile) continue
      const wrappedTileX = ((tileX % maxTile) + maxTile) % maxTile
      tiles.push({
        key: `${zoom}-${wrappedTileX}-${tileY}`,
        href: `https://tile.openstreetmap.org/${zoom}/${wrappedTileX}/${tileY}.png`,
        x: tileX * 256 - mapLeft,
        y: tileY * 256 - mapTop,
      })
    }
  }

  const pointFor = (person: ReportPerson) => {
    if (mappedPeople.length === 1) {
      return { x: width / 2, y: height / 2 }
    }

    const coordinates = person.coordinates!
    return {
      x: lonToWorldX(coordinates.lng, zoom) - mapLeft,
      y: latToWorldY(coordinates.lat, zoom) - mapTop,
    }
  }

  return (
    <section className="org-report-page">
      <h2>{copy.addressMap}</h2>
      <p className="org-report-note">{copy.addressMapHint}</p>

      {mappedPeople.length === 0 ? (
        <div className="org-report-panel">
          <p>{copy.noMapCoordinates}</p>
        </div>
      ) : (
        <>
          <svg
            className="org-report-address-map"
            viewBox={`0 0 ${width} ${height}`}
            width={width}
            height={height}
            role="img"
          >
            <rect x="0" y="0" width={width} height={height} rx="10" fill="#f9fafb" />
            <clipPath id="org-report-map-clip">
              <rect x="0" y="0" width={width} height={height} rx="10" />
            </clipPath>
            <g clipPath="url(#org-report-map-clip)">
              {tiles.map((tile) => (
                <image
                  key={tile.key}
                  href={tile.href}
                  x={tile.x}
                  y={tile.y}
                  width="256"
                  height="256"
                  preserveAspectRatio="none"
                />
              ))}
            </g>
            <rect x="0" y="0" width={width} height={height} rx="10" fill="none" stroke="#d1d5db" strokeWidth="1.5" />
            {mappedPeople.map((person) => (
              <line
                key={`leader-${person.id}`}
                x1={pointFor(person).x + 8}
                y1={pointFor(person).y - 8}
                x2={pointFor(person).x + 64}
                y2={pointFor(person).y - 24}
                stroke="#ffffff"
                strokeWidth="5"
                strokeLinecap="round"
                opacity="0.85"
              />
            ))}
            {mappedPeople.map((person, index) => {
              const { x, y } = pointFor(person)
              const course = hostCourse.get(person.id) ?? 'none'
              return (
                <g key={person.id}>
                  <circle cx={x} cy={y} r="9" fill={COURSE_COLORS[course]} />
                  <text x={x} y={y + 0.5} textAnchor="middle" dominantBaseline="middle" fill="#ffffff" fontSize="8" fontWeight="700">
                    {index + 1}
                  </text>
                  <text x={x + 12} y={y - 9} fill="#111827" fontSize="10" fontWeight="700">
                    {person.name}
                  </text>
                  <text x={x + 12} y={y + 5} fill="#4b5563" fontSize="8">
                    {streetOnly(person.address)}
                  </text>
                </g>
              )
            })}
            <rect x={width - 188} y={height - 22} width="184" height="18" rx="4" fill="#ffffff" opacity="0.9" />
            <text x={width - 96} y={height - 10} textAnchor="middle" fill="#4b5563" fontSize="8">
              © OpenStreetMap contributors
            </text>
          </svg>

          <div className="org-report-map-legend">
            {([...REPORT_COURSES, 'none'] as Array<Course | 'none'>).map((course) => (
              <span key={course}>
                <i style={{ background: COURSE_COLORS[course] }} />
                {course === 'none' ? copy.nonCooking : courseLabel(course, language)}
              </span>
            ))}
          </div>

          <table className="org-report-map-list">
            <thead>
              <tr>
                <th>{copy.mapNumber}</th>
                <th>{copy.household}</th>
                <th>{copy.course}</th>
                <th>{copy.address}</th>
                <th>{copy.openInMaps}</th>
              </tr>
            </thead>
            <tbody>
              {mappedPeople.map((person, index) => {
                const course = hostCourse.get(person.id)
                return (
                  <tr key={person.id}>
                    <td>{index + 1}</td>
                    <td>{person.name}</td>
                    <td>{course ? courseLabel(course, language) : copy.nonCooking}</td>
                    <td>{person.address}</td>
                    <td><a href={mapsUrl(person.address)}>{copy.openInMaps}</a></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </>
      )}

      {missingPeople.length > 0 && (
        <div className="org-report-panel org-report-map-missing">
          <h3>{copy.missingMapCoordinates}</h3>
          <table>
            <thead>
              <tr>
                <th>{copy.household}</th>
                <th>{copy.address}</th>
                <th>{copy.openInMaps}</th>
              </tr>
            </thead>
            <tbody>
              {missingPeople.map((person) => (
                <tr key={person.id}>
                  <td>{person.name}</td>
                  <td>{person.address}</td>
                  <td><a href={mapsUrl(person.address)}>{copy.openInMaps}</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function SummaryPage({
  report,
  schedule,
  language,
  cardCount,
}: {
  report: OrganizerReportData
  schedule: Schedule
  language: Language
  cardCount: number
}) {
  const copy = COPY[language]
  const warnings = [
    ...(schedule.warnings ?? []).map((warning) => localizedWarning(warning, language)),
    ...report.duplicatePairs.map((pair) => `${pair.a.name} / ${pair.b.name}: ${pair.count}x`),
    ...report.nonCookingParticipants.map((person) => `${copy.nonCooking}: ${person.name}`),
  ]

  return (
    <section className="org-report-page org-report-cover">
      <div>
        <p className="org-report-eyebrow">Running Dinner</p>
        <h1>{copy.title}</h1>
        <p className="org-report-subtitle">{copy.subtitle}</p>
      </div>

      <div className="org-report-kpis">
        <div><strong>{report.participantCount}</strong><span>{copy.households}</span></div>
        <div><strong>{report.personCount}</strong><span>{copy.persons}</span></div>
        <div><strong>{report.tableCount}</strong><span>{copy.tables}</span></div>
      </div>

      <div className="org-report-grid-2">
        <div className="org-report-panel">
          <h2>{copy.summary}</h2>
          <dl className="org-report-dl">
            <div><dt>{copy.generated}</dt><dd>{formatDate(report.generatedAt, language)}</dd></div>
            <div><dt>{copy.cards}</dt><dd>{cardCount}</dd></div>
            {REPORT_COURSES.map((course) => (
              <div key={course}>
                <dt>{courseLabel(course, language)}</dt>
                <dd>{report.tables.filter((table) => table.course === course).length} {copy.tables.toLowerCase()}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="org-report-panel">
          <h2>{copy.attention}</h2>
          {warnings.length === 0 ? (
            <p>{copy.noWarnings}</p>
          ) : (
            <ul>
              {warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="org-report-panel">
        <h2>{copy.dietary}</h2>
        {report.dietaryWishes.length === 0 ? (
          <p>{copy.noDietary}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>{copy.household}</th>
                <th>{copy.wishes}</th>
              </tr>
            </thead>
            <tbody>
              {report.dietaryWishes.map(({ participant, wishes }) => (
                <tr key={participant.id}>
                  <td>{participant.name}</td>
                  <td>{wishes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  )
}

function PlanningPage({
  report,
  language,
}: {
  report: OrganizerReportData
  language: Language
}) {
  const copy = COPY[language]

  return (
    <section className="org-report-page">
      <h2>{copy.planning}</h2>
      <table>
        <thead>
          <tr>
            <th>{copy.course}</th>
            <th>{copy.at}</th>
            <th>{copy.host}</th>
            <th>{copy.address}</th>
            <th>{copy.guests}</th>
            <th>{copy.total}</th>
          </tr>
        </thead>
        <tbody>
          {report.tables.map((table) => (
            <tr key={table.id}>
              <td className={`org-report-course-cell org-report-course-${table.course}`}>{courseLabel(table.course, language)}</td>
              <td>{COURSE_META[table.course].time}</td>
              <td>{table.host?.name ?? copy.unknown}</td>
              <td>{table.host?.address ?? '-'}</td>
              <td>{names(table.guests, copy)}</td>
              <td>{table.totalPersons}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function JourneyPage({
  report,
  language,
}: {
  report: OrganizerReportData
  language: Language
}) {
  const copy = COPY[language]

  return (
    <section className="org-report-page org-report-page-wide">
      <h2>{copy.journey}</h2>
      <table className="org-report-journey-table">
        <thead>
          <tr>
            <th>{copy.household}</th>
            {REPORT_COURSES.map((course) => (
              <th key={course}>{courseLabel(course, language)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {report.journeys.map((journey) => (
            <tr key={journey.participant.id}>
              <td>
                <strong>{journey.participant.name}</strong>
                <br />
                <span>{streetOnly(journey.participant.address)}</span>
              </td>
              {REPORT_COURSES.map((course) => {
                const entry = journey.courses[course]
                return (
                  <td key={course}>
                    {entry ? (
                      <>
                        <strong>{entry.role === 'host' ? copy.hostRole : copy.guestRole}</strong>
                        <br />
                        {personLine(entry.host, copy)}
                        <br />
                        <span>{entry.host?.address ?? '-'}</span>
                        <br />
                        <small>{copy.tablemates}: {names(entry.tablemates, copy)}</small>
                      </>
                    ) : (
                      '-'
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function TablesByCoursePage({
  report,
  language,
}: {
  report: OrganizerReportData
  language: Language
}) {
  const copy = COPY[language]

  return (
    <section className="org-report-page">
      <h2>{copy.tablesByCourse}</h2>
      {REPORT_COURSES.map((course) => (
        <div key={course} className={`org-report-course-block org-report-course-${course}`}>
          <h3>{courseLabel(course, language)}</h3>
          <div className="org-report-table-cards">
            {report.tables
              .filter((table) => table.course === course)
              .map((table) => (
                <article key={table.id} className={`org-report-table-card org-report-course-${table.course}`}>
                  <h4>{tableTitle(table, language, copy)} · {table.totalPersons} {copy.persons.toLowerCase()}</h4>
                  <p><strong>{copy.host}:</strong> {personLine(table.host, copy)}</p>
                  <p><strong>{copy.address}:</strong> {table.host?.address ?? '-'}</p>
                  <p><strong>{copy.guests}:</strong> {names(table.guests, copy)}</p>
                  {table.dietaryWishes.length > 0 && (
                    <p><strong>{copy.dietary}:</strong> {table.dietaryWishes.map((wish) => `${wish.name}: ${wish.wishes}`).join('; ')}</p>
                  )}
                </article>
              ))}
          </div>
        </div>
      ))}
    </section>
  )
}

function MatrixPage({
  report,
  language,
}: {
  report: OrganizerReportData
  language: Language
}) {
  const copy = COPY[language]

  return (
    <section className="org-report-page org-report-page-wide org-report-matrix-page">
      <h2>{copy.matrix}</h2>
      <table className="org-report-matrix">
        <thead>
          <tr>
            <th className="org-report-matrix-name" />
            {report.journeys.map((journey) => (
              <th key={journey.participant.id} className="org-report-matrix-head">
                <span>{journey.participant.name}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {report.journeys.map((row) => (
            <tr key={row.participant.id}>
              <th className="org-report-matrix-name">{row.participant.name}</th>
              {report.journeys.map((col) => {
                if (row.participant.id === col.participant.id) {
                  return <td key={col.participant.id} className="org-report-matrix-cell org-report-cell-self">-</td>
                }
                return (
                  <MatrixCell
                    key={col.participant.id}
                    count={report.meetingCounts[meetingKey(row.participant.id, col.participant.id)] ?? 0}
                  />
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="org-report-note">
        {report.duplicatePairs.length === 0
          ? copy.noDuplicates
          : `${copy.duplicatePairs}: ${report.duplicatePairs.map((pair) => `${pair.a.name} / ${pair.b.name} (${pair.count}x)`).join('; ')}`}
      </p>
    </section>
  )
}

function CardsPage({
  cards,
  templates,
  language,
}: {
  cards: CardData[]
  templates: CardTemplates
  language: Language
}) {
  const copy = COPY[language]

  return (
    <section className="org-report-page">
      <h2>{copy.cardOverview}</h2>
      <table>
        <thead>
          <tr>
            <th>{copy.household}</th>
            <th>{copy.cardOverview}</th>
            <th>{copy.deliverTo}</th>
            <th>{copy.destination}</th>
            <th>{copy.message}</th>
          </tr>
        </thead>
        <tbody>
          {cards.map((card) => (
            <tr key={`${card.householdId}-${card.type}`}>
              <td>{card.householdName}</td>
              <td>{CARD_LABELS[card.type][language]}</td>
              <td>{streetOnly(card.deliveryAddress)}</td>
              <td>{streetOnly(card.nextAddress)}</td>
              <td>{applyTemplate(cardTemplate(card, templates), card.householdName).replace(/\s+/g, ' ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function DistancesPage({
  schedule,
  participants,
  language,
}: {
  schedule: Schedule
  participants: Participant[]
  language: Language
}) {
  const copy = COPY[language]
  const stats = computeDistanceStats(schedule, participants)

  return (
    <section className="org-report-page">
      <h2>{copy.distances}</h2>
      <p className="org-report-note">{copy.metersDisclaimer}</p>
      <table>
        <thead>
          <tr>
            <th>{copy.household}</th>
            <th>Thuis → {courseLabel('starter', language)}</th>
            <th>{courseLabel('starter', language)} → {courseLabel('main', language)}</th>
            <th>{courseLabel('main', language)} → {courseLabel('dessert', language)}</th>
            <th>{copy.total}</th>
          </tr>
        </thead>
        <tbody>
          {stats.participants.map((participant) => (
            <tr key={participant.participantId}>
              <td>{participant.name}</td>
              <td>{formatM(participant.homeToStarter)}</td>
              <td>{formatM(participant.starterToMain)}</td>
              <td>{formatM(participant.mainToDessert)}</td>
              <td><strong>{formatM(participant.totalM)}</strong></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

export function OrganizerReport({
  schedule,
  participants,
  cards,
  templates,
  language,
  onPrint,
}: Props) {
  const copy = COPY[language]
  const report = buildOrganizerReportData(schedule, participants)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-800/60">
        <div>
          <p className="text-sm font-semibold text-gray-900 dark:text-white">{copy.title}</p>
          <p className="mt-1 max-w-2xl text-sm text-gray-500 dark:text-gray-400">{copy.intro}</p>
        </div>
        <Button variant="primary" size="sm" onClick={onPrint}>
          📄 {copy.createPdf}
        </Button>
      </div>

      <style>{`
        .organizer-report-screen-hidden { display: none; }

        @media print {
          body[data-print-mode="organizer-report"] * { visibility: hidden !important; }
          body[data-print-mode="organizer-report"] #organizer-report-root,
          body[data-print-mode="organizer-report"] #organizer-report-root * { visibility: visible !important; }
          body[data-print-mode="organizer-report"] #organizer-report-root {
            --rd-ink: #18202a;
            --rd-muted: #64707d;
            --rd-soft: #f4f1ea;
            --rd-line: #d8d2c6;
            --rd-starter: #16784f;
            --rd-main: #b84c22;
            --rd-dessert: #6952a7;
            --rd-gold: #b8892d;
            display: block !important;
            position: absolute !important;
            top: 0;
            left: 0;
            width: auto;
            background: #fffdf8;
            color: var(--rd-ink);
            font-family: Aptos, Calibri, "Segoe UI", Helvetica, Arial, sans-serif;
            font-size: 9pt;
            line-height: 1.35;
            color-scheme: light;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          body[data-print-mode="organizer-report"] .organizer-report-screen-hidden { display: block !important; }
          @page { size: A4 portrait; margin: 8mm; }
          @page org-report-landscape { size: A4 landscape; margin: 8mm; }
          body[data-print-mode="organizer-report"] .org-report-page {
            position: relative;
            box-sizing: border-box;
            width: 190mm;
            min-height: 260mm;
            break-after: page;
            page-break-after: always;
            padding: 0 0 9mm;
            background:
              linear-gradient(90deg, rgba(24, 32, 42, 0.09), transparent 22mm) 0 0 / 100% 0.35mm no-repeat,
              #fffdf8;
          }
          body[data-print-mode="organizer-report"] .org-report-matrix-page {
            page: org-report-landscape;
            width: 281mm;
            min-height: 173mm;
          }
          body[data-print-mode="organizer-report"] .org-report-page::after {
            content: "Running Dinner";
            position: absolute;
            right: 0;
            bottom: 0;
            left: 0;
            border-top: 0.25mm solid var(--rd-line);
            padding-top: 2mm;
            color: var(--rd-muted);
            font-size: 7.5pt;
            letter-spacing: 0;
          }
          body[data-print-mode="organizer-report"] .org-report-page:last-child {
            break-after: auto;
            page-break-after: auto;
          }
          body[data-print-mode="organizer-report"] h1 {
            margin: 0;
            max-width: 140mm;
            font-family: Aptos, Calibri, "Segoe UI", Helvetica, Arial, sans-serif;
            font-size: 32pt;
            font-weight: 800;
            line-height: 0.98;
            letter-spacing: 0;
            color: var(--rd-ink);
          }
          body[data-print-mode="organizer-report"] h2 {
            display: inline-block;
            margin: 0 0 5mm;
            border-bottom: 0.55mm solid var(--rd-gold);
            padding: 0 11mm 1.7mm 0;
            font-family: Aptos, Calibri, "Segoe UI", Helvetica, Arial, sans-serif;
            font-size: 16pt;
            font-weight: 800;
            letter-spacing: 0;
            color: var(--rd-ink);
          }
          body[data-print-mode="organizer-report"] h3 {
            margin: 5mm 0 2mm;
            font-size: 12pt;
            color: var(--rd-ink);
          }
          body[data-print-mode="organizer-report"] h4 {
            margin: 0 0 1.5mm;
            font-size: 10pt;
            color: var(--rd-ink);
          }
          body[data-print-mode="organizer-report"] p,
          body[data-print-mode="organizer-report"] ul,
          body[data-print-mode="organizer-report"] dl { margin: 0; }
          body[data-print-mode="organizer-report"] table {
            width: 100%;
            border-collapse: collapse;
            font-size: 8pt;
            background: #ffffff;
          }
          body[data-print-mode="organizer-report"] th,
          body[data-print-mode="organizer-report"] td {
            border: 0.2mm solid var(--rd-line);
            padding: 1.6mm 1.9mm;
            vertical-align: top;
          }
          body[data-print-mode="organizer-report"] th {
            background: #ebe4d6;
            color: var(--rd-ink);
            font-weight: 700;
            text-align: left;
          }
          body[data-print-mode="organizer-report"] tbody tr:nth-child(even) td {
            background: #fbf8f1;
          }
          body[data-print-mode="organizer-report"] tr,
          body[data-print-mode="organizer-report"] .org-report-panel,
          body[data-print-mode="organizer-report"] .org-report-table-card {
            break-inside: avoid;
            page-break-inside: avoid;
          }
          body[data-print-mode="organizer-report"] .org-report-cover {
            display: flex;
            flex-direction: column;
            gap: 8mm;
            border-top: 2.6mm solid var(--rd-ink);
            padding-top: 8mm;
          }
          body[data-print-mode="organizer-report"] .org-report-eyebrow {
            margin-bottom: 2mm;
            color: var(--rd-main);
            font-size: 10pt;
            font-weight: 700;
            letter-spacing: 0;
            text-transform: uppercase;
          }
          body[data-print-mode="organizer-report"] .org-report-subtitle {
            margin-top: 3mm;
            color: var(--rd-muted);
            font-size: 14pt;
          }
          body[data-print-mode="organizer-report"] .org-report-kpis {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 4mm;
          }
          body[data-print-mode="organizer-report"] .org-report-kpis div,
          body[data-print-mode="organizer-report"] .org-report-panel,
          body[data-print-mode="organizer-report"] .org-report-table-card {
            border: 0.25mm solid var(--rd-line);
            border-radius: 2.2mm;
            padding: 4mm;
            background: #fff;
          }
          body[data-print-mode="organizer-report"] .org-report-kpis div {
            border-top: 1mm solid var(--rd-gold);
          }
          body[data-print-mode="organizer-report"] .org-report-kpis strong {
            display: block;
            font-size: 24pt;
            line-height: 1;
            color: var(--rd-ink);
          }
          body[data-print-mode="organizer-report"] .org-report-kpis span {
            display: block;
            margin-top: 1mm;
            color: var(--rd-muted);
            font-size: 9pt;
          }
          body[data-print-mode="organizer-report"] .org-report-grid-2 {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 4mm;
          }
          body[data-print-mode="organizer-report"] .org-report-dl div {
            display: grid;
            grid-template-columns: 32mm 1fr;
            gap: 2mm;
            border-bottom: 0.2mm solid #eee6d7;
            padding: 1.5mm 0;
          }
          body[data-print-mode="organizer-report"] .org-report-dl dt {
            color: var(--rd-muted);
          }
          body[data-print-mode="organizer-report"] .org-report-dl dd {
            margin: 0;
            font-weight: 700;
          }
          body[data-print-mode="organizer-report"] .org-report-course-block + .org-report-course-block {
            margin-top: 5mm;
          }
          body[data-print-mode="organizer-report"] .org-report-course-block h3 {
            border-left: 1.4mm solid var(--rd-ink);
            padding-left: 2mm;
          }
          body[data-print-mode="organizer-report"] .org-report-course-starter h3,
          body[data-print-mode="organizer-report"] .org-report-table-card.org-report-course-starter {
            border-left-color: var(--rd-starter);
          }
          body[data-print-mode="organizer-report"] .org-report-course-main h3,
          body[data-print-mode="organizer-report"] .org-report-table-card.org-report-course-main {
            border-left-color: var(--rd-main);
          }
          body[data-print-mode="organizer-report"] .org-report-course-dessert h3,
          body[data-print-mode="organizer-report"] .org-report-table-card.org-report-course-dessert {
            border-left-color: var(--rd-dessert);
          }
          body[data-print-mode="organizer-report"] .org-report-table-cards {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 3mm;
          }
          body[data-print-mode="organizer-report"] .org-report-table-card {
            border-left-width: 1mm;
          }
          body[data-print-mode="organizer-report"] .org-report-table-card p + p {
            margin-top: 1mm;
          }
          body[data-print-mode="organizer-report"] .org-report-course-cell {
            font-weight: 700;
            color: #fff;
          }
          body[data-print-mode="organizer-report"] .org-report-course-cell.org-report-course-starter { background: var(--rd-starter); }
          body[data-print-mode="organizer-report"] .org-report-course-cell.org-report-course-main { background: var(--rd-main); }
          body[data-print-mode="organizer-report"] .org-report-course-cell.org-report-course-dessert { background: var(--rd-dessert); }
          body[data-print-mode="organizer-report"] .org-report-journey-table {
            font-size: 7.2pt;
          }
          body[data-print-mode="organizer-report"] .org-report-journey-table span,
          body[data-print-mode="organizer-report"] small {
            color: var(--rd-muted);
          }
          body[data-print-mode="organizer-report"] .org-report-address-map {
            display: block;
            width: 100%;
            height: 107mm;
            margin-top: 4mm;
            border: 0.3mm solid var(--rd-line);
            border-radius: 2mm;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
            background: #e8ece7;
          }
          body[data-print-mode="organizer-report"] .org-report-map-legend {
            display: flex;
            flex-wrap: wrap;
            gap: 5mm;
            margin: 3mm 0;
            font-size: 8pt;
          }
          body[data-print-mode="organizer-report"] .org-report-map-legend span {
            display: inline-flex;
            align-items: center;
            gap: 1.5mm;
          }
          body[data-print-mode="organizer-report"] .org-report-map-legend i {
            display: inline-block;
            width: 3mm;
            height: 3mm;
            border-radius: 999px;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          body[data-print-mode="organizer-report"] .org-report-map-list {
            font-size: 7.2pt;
          }
          body[data-print-mode="organizer-report"] .org-report-map-list a,
          body[data-print-mode="organizer-report"] .org-report-map-missing a {
            color: #1d4ed8;
            text-decoration: underline;
          }
          body[data-print-mode="organizer-report"] .org-report-map-list th:first-child,
          body[data-print-mode="organizer-report"] .org-report-map-list td:first-child {
            width: 10mm;
            text-align: center;
          }
          body[data-print-mode="organizer-report"] .org-report-map-missing {
            margin-top: 4mm;
          }
          body[data-print-mode="organizer-report"] .org-report-matrix {
            width: 100%;
            max-width: 100%;
            table-layout: fixed;
            font-size: 7pt;
          }
          body[data-print-mode="organizer-report"] .org-report-matrix-page h2 {
            margin-bottom: 3mm;
          }
          body[data-print-mode="organizer-report"] .org-report-matrix-page .org-report-note {
            margin-top: 4mm;
            border-left: 1mm solid var(--rd-gold);
            padding: 2mm 3mm;
            background: #fff7e5;
          }
          body[data-print-mode="organizer-report"] .org-report-matrix-name {
            width: 42mm;
            max-width: 42mm;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            font-size: 6.8pt;
          }
          body[data-print-mode="organizer-report"] .org-report-matrix-head {
            height: 44mm;
            padding: 0.5mm;
            vertical-align: bottom;
          }
          body[data-print-mode="organizer-report"] .org-report-matrix-head span {
            display: block;
            transform: rotate(180deg);
            writing-mode: vertical-rl;
            white-space: nowrap;
          }
          body[data-print-mode="organizer-report"] .org-report-matrix-cell {
            width: 4.5mm;
            height: 5.4mm;
            padding: 0;
            text-align: center;
            vertical-align: middle;
            font-size: 6.8pt;
            font-weight: 700;
          }
          body[data-print-mode="organizer-report"] .org-report-cell-self { background: #e5e7eb; color: #6b7280; }
          body[data-print-mode="organizer-report"] .org-report-cell-zero { background: #fff; color: #9ca3af; }
          body[data-print-mode="organizer-report"] .org-report-cell-one { background: #bbf7d0; color: #14532d; }
          body[data-print-mode="organizer-report"] .org-report-cell-two { background: #fed7aa; color: #7c2d12; }
          body[data-print-mode="organizer-report"] .org-report-cell-many { background: #fca5a5; color: #7f1d1d; }
          body[data-print-mode="organizer-report"] .org-report-note {
            margin-top: 3mm;
            color: var(--rd-muted);
            font-size: 8pt;
          }
        }
      `}</style>

      <div id="organizer-report-root" className="organizer-report-screen-hidden" aria-hidden="true">
        <SummaryPage report={report} schedule={schedule} language={language} cardCount={cards.length} />
        <AddressMapPage report={report} language={language} />
        <PlanningPage report={report} language={language} />
        <JourneyPage report={report} language={language} />
        <TablesByCoursePage report={report} language={language} />
        <MatrixPage report={report} language={language} />
        <CardsPage cards={cards} templates={templates} language={language} />
        <DistancesPage schedule={schedule} participants={participants} language={language} />
      </div>
    </div>
  )
}
