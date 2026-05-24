import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useParticipantsStore } from '../store/participants'
import { useScheduleStore } from '../store/schedule'
import {
  GENERATION_ATTEMPTS,
  SCORE_WEIGHT_KEYS,
  buildHistoryContext,
  candidateFromSchedule,
  generateAdvancedScheduleAttempt,
  mergeAdvancedSettings,
  parseHistoryExport,
  rankCandidates,
  resolveScoreWeights,
  scoreExistingSchedule,
  type AdvancedPriorityPreset,
  type AdvancedScheduleCandidate,
  type AdvancedPlannerSettings,
  type CourseTableSettings,
  type GenerationEffort,
  type HistoryContext,
  type HistorySource,
  type LargeTableBias,
  type ScoreWeights,
} from '../lib/advancedPlanner'
import type { Course } from '../types'
import { ScheduleTablesView } from '../components/schedule/ScheduleTablesView'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { Select } from '../components/ui/Select'

const STORAGE_KEY = 'running-dinner-advanced-candidates'
const COURSES: Course[] = ['starter', 'main', 'dessert']
const MIN_TABLE_SIZE = 4
const BATCH_SIZE = 8

interface HistoryItem {
  source: HistorySource
}

interface StoredCandidates {
  fingerprint: string
  candidates: AdvancedScheduleCandidate[]
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

function hash(value: string): string {
  let result = 0
  for (let i = 0; i < value.length; i++) result = (result * 31 + value.charCodeAt(i)) | 0
  return String(Math.abs(result))
}

function scheduleSignature(candidate: AdvancedScheduleCandidate): string {
  return candidate.schedule.tables
    .map((table) => `${table.course}:${table.hostId}>${[...table.guestIds].sort().join(',')}`)
    .sort()
    .join('|')
}

function formatScore(score: number, locale: string): string {
  if (!Number.isFinite(score)) return '-'
  return Math.round(score).toLocaleString(locale)
}

function metricTone(value: number): string {
  if (value === 0) return 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
  if (value <= 2) return 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
  return 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'
}

function languageLocale(language: string): string {
  return language.startsWith('nl') ? 'nl-NL' : 'en-GB'
}

function courseLabel(course: Course, t: (key: string) => string): string {
  return t(`schedule.${course}`)
}

function scoreWeightLabel(key: keyof ScoreWeights, t: (key: string) => string): string {
  return t(`advanced.scoreWeight${key.charAt(0).toUpperCase()}${key.slice(1)}`)
}

function eventDateLabel(value: string | null | undefined, locale: string): string {
  if (!value) return '-'
  const date = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })
}

function optionTitle(index: number, isCurrent: boolean, t: (key: string) => string): string {
  return isCurrent ? t('advanced.currentSchedule') : `${t('advanced.option')} ${index + 1}`
}

function localizedAdvancedWarning(warning: string, t: (key: string, options?: Record<string, unknown>) => string): string {
  const tableSize = warning.match(/^(starter|main|dessert) table has (\d+) persons outside (\d+)-(\d+)\.$/)
  if (tableSize) {
    const [, course, persons, min, max] = tableSize
    return t('advanced.warningTableSize', {
      course: t(`schedule.${course}`),
      persons,
      min,
      max,
    })
  }
  return warning
}

function CandidateCard({
  candidate,
  index,
  selected,
  isCurrent,
  replacing,
  disableReplace,
  onSelect,
  onReplace,
}: {
  candidate: AdvancedScheduleCandidate
  index: number
  selected: boolean
  isCurrent: boolean
  replacing: boolean
  disableReplace: boolean
  onSelect: () => void
  onReplace?: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = languageLocale(i18n.language)
  const metrics = candidate.metrics
  const tableOfFourByCourse = metrics.tableOfFourByCourse ?? { starter: 0, main: 0, dessert: 0 }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onSelect()
        }
      }}
      className={[
        'w-full cursor-pointer rounded-lg border p-3 text-left transition-colors',
        selected
          ? 'border-blue-500 bg-blue-50 shadow-sm dark:border-blue-400 dark:bg-blue-900/20'
          : 'border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-gray-600 dark:hover:bg-gray-700/60',
      ].join(' ')}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-gray-900 dark:text-white">
            {optionTitle(index, isCurrent, t)}
          </p>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
            {t('advanced.score')}: {formatScore(metrics.score, locale)}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          {!isCurrent && index === 0 && (
            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-800 dark:bg-blue-900/40 dark:text-blue-300">
              {t('advanced.bestOverall')}
            </span>
          )}
          {!isCurrent && onReplace && (
            <button
              type="button"
              disabled={disableReplace || replacing}
              onClick={(event) => {
                event.stopPropagation()
                onReplace()
              }}
              className="rounded-md px-2 py-1 text-xs font-medium text-gray-500 hover:bg-white hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-blue-300"
            >
              {replacing ? t('advanced.replacingOption') : t('advanced.replaceOption')}
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-1.5 text-xs">
        {[
          [t('advanced.currentRepeats'), metrics.currentRepeatPairs],
          [t('advanced.historyRepeats'), metrics.historicalRepeatPairs],
          [t('advanced.preferenceMisses'), metrics.preferenceMisses],
          [t('advanced.difficultMains'), metrics.difficultMainHosts],
        ].map(([label, value]) => (
          <span
            key={label}
            className={`rounded-md px-2 py-1 font-medium ${metricTone(Number(value))}`}
          >
            {label}: {value}
          </span>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5 text-xs text-gray-500 dark:text-gray-400">
        {COURSES.map((course) => (
          <span key={course} className="rounded bg-gray-100 px-2 py-0.5 dark:bg-gray-700">
            {courseLabel(course, t)}: {t('advanced.courseTableMetric', {
              tables: metrics.tableCounts[course],
              maxPersons: metrics.largestTableSize[course],
            })}
          </span>
        ))}
        {COURSES.filter((course) => tableOfFourByCourse[course] > 0).map((course) => (
          <span key={`four-${course}`} className="rounded bg-amber-100 px-2 py-0.5 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
            {t('advanced.smallTableMetric', {
              course: courseLabel(course, t),
              count: tableOfFourByCourse[course],
            })}
          </span>
        ))}
      </div>
    </div>
  )
}

function DetailList({
  candidate,
  participantsById,
}: {
  candidate: AdvancedScheduleCandidate
  participantsById: Map<string, { name: string }>
}) {
  const { t, i18n } = useTranslation()
  const locale = languageLocale(i18n.language)
  const metrics = candidate.metrics
  const tableOfFourByCourse = metrics.tableOfFourByCourse ?? { starter: 0, main: 0, dessert: 0 }
  const scoreBreakdown = metrics.scoreBreakdown
  const scoreRows = scoreBreakdown
    ? SCORE_WEIGHT_KEYS.map((key) => ({
        key,
        label: scoreWeightLabel(key, t),
        value: scoreBreakdown[key],
      }))
    : []

  const pairName = (a: string, b: string) =>
    `${participantsById.get(a)?.name ?? a} - ${participantsById.get(b)?.name ?? b}`
  const warningLabels = [
    metrics.currentRepeatPairs > 0
      ? t('advanced.warningCurrentRepeats', { count: metrics.currentRepeatPairs })
      : null,
    metrics.historicalRepeatPairs > 0
      ? t('advanced.warningHistoryRepeats', { count: metrics.historicalRepeatPairs })
      : null,
    metrics.preferenceMisses > 0
      ? t('advanced.warningPreferenceMisses', { count: metrics.preferenceMisses })
      : null,
    metrics.preferNotHosts > 0
      ? t('advanced.warningPreferNotHosts', { count: metrics.preferNotHosts })
      : null,
    metrics.difficultMainHosts > 0
      ? t('advanced.warningDifficultMains', { count: metrics.difficultMainHosts })
      : null,
    ...COURSES.filter((course) => tableOfFourByCourse[course] > 0).map((course) =>
      t('advanced.warningTableOfFourCourse', {
        count: tableOfFourByCourse[course],
        course: courseLabel(course, t),
      }),
    ),
    ...metrics.warnings
      .filter((warning) => warning.includes('outside'))
      .map((warning) => localizedAdvancedWarning(warning, t)),
  ].filter((warning): warning is string => Boolean(warning))

  return (
    <details className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
      <summary className="cursor-pointer text-sm font-semibold text-gray-800 dark:text-gray-100">
        {t('advanced.scoreBreakdown')}
      </summary>
      <div className="mt-3 grid gap-3 text-sm text-gray-600 dark:text-gray-300 md:grid-cols-2">
        <div className="md:col-span-2 rounded-md bg-gray-50 p-3 dark:bg-gray-700/50">
          <p>{t('advanced.scoreExplanation')}</p>
          {scoreRows.length > 0 && (
            <div className="mt-2 grid gap-1 sm:grid-cols-2">
              {scoreRows.map((row) => (
                <div key={row.key} className="flex items-center justify-between gap-3">
                  <span>{row.label}</span>
                  <span className="font-medium text-gray-900 dark:text-white">
                    {formatScore(row.value, locale)}
                  </span>
                </div>
              ))}
              <div className="flex items-center justify-between gap-3 border-t border-gray-200 pt-1 font-semibold text-gray-900 dark:border-gray-600 dark:text-white sm:col-span-2">
                <span>{t('advanced.scoreTotal')}</span>
                <span>{formatScore(scoreBreakdown?.total ?? metrics.score, locale)}</span>
              </div>
            </div>
          )}
        </div>
        <div>
          <p className="font-medium text-gray-900 dark:text-white">{t('advanced.historyRepeats')}</p>
          {metrics.historicalRepeatDetails.length === 0 ? (
            <p className="text-gray-400">{t('advanced.none')}</p>
          ) : (
            <ul className="mt-1 space-y-1">
              {metrics.historicalRepeatDetails.map((detail) => (
                <li key={`${detail.participantAId}-${detail.participantBId}`}>
                  {pairName(detail.participantAId, detail.participantBId)}
                  {detail.history?.sources[0] && (
                    <span className="text-gray-400">
                      {' '}({detail.history.sources[0].label}, {detail.history.sources[0].count}x)
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <p className="font-medium text-gray-900 dark:text-white">{t('advanced.currentRepeats')}</p>
          {metrics.currentRepeatDetails.length === 0 ? (
            <p className="text-gray-400">{t('advanced.none')}</p>
          ) : (
            <ul className="mt-1 space-y-1">
              {metrics.currentRepeatDetails.map((detail) => (
                <li key={`${detail.participantAId}-${detail.participantBId}`}>
                  {pairName(detail.participantAId, detail.participantBId)} ({detail.count}x)
                </li>
              ))}
            </ul>
          )}
        </div>
        {warningLabels.length > 0 && (
          <div className="md:col-span-2">
            <p className="font-medium text-gray-900 dark:text-white">{t('advanced.warnings')}</p>
            <ul className="mt-1 list-inside list-disc space-y-1">
              {warningLabels.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </details>
  )
}

export function AdvancedPlannerPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const locale = languageLocale(i18n.language)
  const participants = useParticipantsStore((state) => state.participants)
  const schedule = useScheduleStore((state) => state.schedule)
  const plannedEventDate = useScheduleStore((state) => state.plannedEventDate)
  const updateEventDate = useScheduleStore((state) => state.updateEventDate)
  const setSchedule = useScheduleStore((state) => state.setSchedule)

  const [settings, setSettings] = useState<AdvancedPlannerSettings>(() => mergeAdvancedSettings({}))
  const [effort, setEffort] = useState<GenerationEffort>('balanced')
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([])
  const [historyEnabled, setHistoryEnabled] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [candidates, setCandidates] = useState<AdvancedScheduleCandidate[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const [replacingId, setReplacingId] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const [stale, setStale] = useState(false)
  const cancelRef = useRef(false)

  const participantsById = useMemo(
    () => new Map(participants.map((participant) => [participant.id, participant])),
    [participants],
  )

  const activeSettings = useMemo(
    () => ({ ...settings, useHistory: historyEnabled && historyItems.length > 0 }),
    [historyEnabled, historyItems.length, settings],
  )
  const resolvedScoreWeights = useMemo(() => resolveScoreWeights(settings), [settings])
  const hasCustomScoreWeights = SCORE_WEIGHT_KEYS.some((key) => settings.scoreWeights[key] !== undefined)

  const matchedHistoryContext: HistoryContext | null = useMemo(() => {
    if (historyItems.length === 0) return null
    return buildHistoryContext(participants, historyItems.map((item) => item.source))
  }, [historyItems, participants])

  const historyContext: HistoryContext | null = activeSettings.useHistory ? matchedHistoryContext : null

  const fingerprint = useMemo(() => hash(JSON.stringify({
    participants: participants.map((participant) => ({
      id: participant.id,
      count: participant.count,
      address: participant.address,
      preference: participant.preference,
      canCook: participant.canCook,
    })),
    settings: activeSettings,
    history: historyItems.map((item) => ({
      id: item.source.id,
      label: item.source.label,
      eventDate: item.source.eventDate,
    })),
    eventDate: plannedEventDate,
  })), [activeSettings, historyItems, participants, plannedEventDate])

  const baseline = useMemo(() => {
    if (!schedule) return null
    return scoreExistingSchedule(schedule, participants, activeSettings, historyContext)
  }, [activeSettings, historyContext, participants, schedule])

  const selectedCandidate =
    (baseline?.id === selectedId ? baseline : null) ??
    candidates.find((candidate) => candidate.id === selectedId) ??
    baseline ??
    candidates[0] ??
    null
  const hasStaleCandidates = stale && candidates.length > 0

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY)
      if (!raw) return
      const stored = JSON.parse(raw) as StoredCandidates
      setCandidates(stored.candidates ?? [])
      setSelectedId(stored.candidates?.[0]?.id ?? null)
      setStale((stored.candidates?.length ?? 0) > 0 && stored.fingerprint !== fingerprint)
    } catch {
      /* ignore */
    }
  // Load once. Later fingerprint changes are handled by the next effect.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (candidates.length === 0) {
      setStale(false)
      return
    }
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY)
      if (!raw) return
      const stored = JSON.parse(raw) as StoredCandidates
      setStale(stored.fingerprint !== fingerprint)
    } catch {
      setStale(true)
    }
  }, [candidates.length, fingerprint])

  const updateCourseSetting = (course: Course, field: keyof CourseTableSettings, value: number) => {
    const bounded = Math.max(MIN_TABLE_SIZE, Math.min(12, Number.isFinite(value) ? value : 6))
    setSettings((current) => ({
      ...current,
      courseSettings: {
        ...current.courseSettings,
        [course]: (() => {
          const next = {
            ...mergeAdvancedSettings(current).courseSettings[course],
            [field]: bounded,
          }
          if (field === 'minSize') {
            next.targetSize = Math.max(next.targetSize, bounded)
            next.maxSize = Math.max(next.maxSize, bounded)
          } else if (field === 'targetSize') {
            next.minSize = Math.min(next.minSize, bounded)
            next.maxSize = Math.max(next.maxSize, bounded)
          } else {
            next.minSize = Math.min(next.minSize, bounded)
            next.targetSize = Math.min(next.targetSize, bounded)
          }
          return next
        })(),
      },
    }))
  }

  const updateScoreWeight = (key: keyof ScoreWeights, value: number) => {
    const bounded = Math.max(0, Math.min(2_000, Number.isFinite(value) ? value : 0))
    setSettings((current) => ({
      ...current,
      scoreWeights: {
        ...current.scoreWeights,
        [key]: bounded,
      },
    }))
  }

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setUploadError(null)
    const loaded: HistoryItem[] = []
    for (const file of Array.from(files)) {
      try {
        const source = parseHistoryExport(JSON.parse(await file.text()), file.name)
        loaded.push({ source })
      } catch {
        setUploadError(t('advanced.historyUploadError'))
      }
    }
    if (loaded.length > 0) {
      setHistoryItems((current) => [...current, ...loaded])
      setHistoryEnabled(true)
    }
  }

  const removeHistory = (id: string) => {
    setHistoryItems((items) => items.filter((item) => item.source.id !== id))
  }

  const persistCandidates = (nextCandidates: AdvancedScheduleCandidate[]) => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ fingerprint, candidates: nextCandidates }))
  }

  const generateOptions = async () => {
    if (participants.length === 0) return
    cancelRef.current = false
    setGenerating(true)
    setProgress(0)
    setCandidates([])
    setSelectedId(null)
    setStale(false)

    const attempts = GENERATION_ATTEMPTS[effort]
    const pool: AdvancedScheduleCandidate[] = []
    const generationHistory = activeSettings.useHistory ? historyContext : null

    for (let done = 0; done < attempts; done++) {
      if (cancelRef.current) break
      const generated = generateAdvancedScheduleAttempt(
        participants,
        activeSettings,
        generationHistory,
        plannedEventDate,
      )
      if (generated) {
        pool.push(candidateFromSchedule(generated, participants, activeSettings, generationHistory))
      }
      if ((done + 1) % BATCH_SIZE === 0 || done + 1 === attempts) {
        const ranked = rankCandidates(pool, activeSettings.candidateLimit, activeSettings)
        setCandidates(ranked)
        setSelectedId((current) => current ?? ranked[0]?.id ?? null)
        setProgress(done + 1)
        await sleep(0)
      }
    }

    const ranked = rankCandidates(pool, activeSettings.candidateLimit, activeSettings)
    setCandidates(ranked)
    setSelectedId((current) => current ?? ranked[0]?.id ?? null)
    persistCandidates(ranked)
    setGenerating(false)
  }

  const replaceCandidate = async (candidateId: string) => {
    if (generating || replacingId) return
    const remaining = candidates.filter((candidate) => candidate.id !== candidateId)
    const existing = new Set(remaining.map(scheduleSignature))
    const generationHistory = activeSettings.useHistory ? historyContext : null
    let best: AdvancedScheduleCandidate | null = null

    setReplacingId(candidateId)
    for (let attempt = 0; attempt < GENERATION_ATTEMPTS.fast; attempt++) {
      const generated = generateAdvancedScheduleAttempt(
        participants,
        activeSettings,
        generationHistory,
        plannedEventDate,
      )
      if (generated) {
        const candidate = candidateFromSchedule(generated, participants, activeSettings, generationHistory)
        if (!existing.has(scheduleSignature(candidate)) && (!best || candidate.metrics.score < best.metrics.score)) {
          best = candidate
        }
      }
      if ((attempt + 1) % BATCH_SIZE === 0) await sleep(0)
    }

    const nextCandidates = rankCandidates(best ? [...remaining, best] : remaining, activeSettings.candidateLimit, activeSettings)
    setCandidates(nextCandidates)
    persistCandidates(nextCandidates)
    setSelectedId((current) => {
      if (current && current !== candidateId) return current
      return best?.id ?? nextCandidates[0]?.id ?? baseline?.id ?? null
    })
    setReplacingId(null)
  }

  const cancelGeneration = () => {
    cancelRef.current = true
    setGenerating(false)
  }

  const useCandidate = () => {
    if (!selectedCandidate || selectedCandidate.id === 'current-schedule') {
      navigate('/schedule')
      return
    }
    if (schedule && !window.confirm(t('advanced.replaceConfirm'))) return
    setSchedule({
      ...selectedCandidate.schedule,
      eventDate: plannedEventDate ?? selectedCandidate.schedule.eventDate ?? null,
    })
    navigate('/schedule')
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
            {t('advanced.eyebrow')}
          </p>
          <h2 className="mt-1 text-2xl font-bold text-gray-900 dark:text-white">
            {t('advanced.title')}
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-gray-500 dark:text-gray-400">
            {t('advanced.subtitle')}
          </p>
        </div>
        <Button variant="secondary" onClick={() => navigate('/schedule')}>
          {t('advanced.backToSchedule')}
        </Button>
      </div>

      <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
        <aside className="flex flex-col gap-4">
          <section className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{t('advanced.event')}</h3>
            <Input
              className="mt-3"
              type="date"
              label={t('advanced.eventDate')}
              value={plannedEventDate ?? ''}
              onChange={(event) => updateEventDate(event.target.value || null)}
            />
          </section>

          <section className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{t('advanced.priorities')}</h3>
            <div className="mt-3 grid gap-3">
              <Select
                label={t('advanced.priority')}
                value={settings.preset}
                options={[
                  { value: 'meet-new-people', label: t('advanced.presetMeet') },
                  { value: 'cooking-wishes', label: t('advanced.presetCooking') },
                  { value: 'avoid-difficult-mains', label: t('advanced.presetMain') },
                  { value: 'balanced', label: t('advanced.presetBalanced') },
                ]}
                onChange={(event) =>
                  setSettings((current) => ({
                    ...current,
                    preset: event.target.value as AdvancedPriorityPreset,
                    scoreWeights: {},
                  }))
                }
              />
              <Select
                label={t('advanced.effort')}
                value={effort}
                options={[
                  { value: 'fast', label: t('advanced.effortFast') },
                  { value: 'balanced', label: t('advanced.effortBalanced') },
                  { value: 'thorough', label: t('advanced.effortThorough') },
                ]}
                onChange={(event) => setEffort(event.target.value as GenerationEffort)}
              />
              <label className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
                <input
                  type="checkbox"
                  checked={settings.treatPreferNotAsCannotCook}
                  onChange={(event) =>
                    setSettings((current) => ({
                      ...current,
                      treatPreferNotAsCannotCook: event.target.checked,
                    }))
                  }
                  className="mt-0.5 h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
                <span>{t('advanced.preferNotHard')}</span>
              </label>
              <details className="rounded-md bg-gray-50 p-3 dark:bg-gray-700/50">
                <summary className="cursor-pointer text-sm font-semibold text-gray-900 dark:text-white">
                  {t('advanced.scoreWeights')}
                </summary>
                <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                  {t('advanced.scoreWeightsHint')}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {SCORE_WEIGHT_KEYS.map((key) => (
                    <Input
                      key={key}
                      type="number"
                      min={0}
                      max={2000}
                      label={scoreWeightLabel(key, t)}
                      value={resolvedScoreWeights[key]}
                      onChange={(event) => updateScoreWeight(key, Number(event.target.value))}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  disabled={!hasCustomScoreWeights}
                  onClick={() => setSettings((current) => ({ ...current, scoreWeights: {} }))}
                  className="mt-3 rounded-md px-2 py-1 text-xs font-medium text-gray-600 hover:bg-white hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-50 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-blue-300"
                >
                  {t('advanced.resetScoreWeights')}
                </button>
              </details>
            </div>
          </section>

          <section className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{t('advanced.tableSettings')}</h3>
            <div className="mt-3 grid gap-3">
              <Select
                label={t('advanced.largeTableBias')}
                value={settings.largeTableBias}
                options={[
                  { value: 'dessert', label: t('advanced.largeTableBiasDessert') },
                  { value: 'balanced', label: t('advanced.largeTableBiasBalanced') },
                  { value: 'starter', label: t('advanced.largeTableBiasStarter') },
                ]}
                onChange={(event) =>
                  setSettings((current) => ({
                    ...current,
                    largeTableBias: event.target.value as LargeTableBias,
                  }))
                }
              />
              {COURSES.map((course) => (
                <div key={course} className="rounded-md bg-gray-50 p-3 dark:bg-gray-700/50">
                  <p className="text-sm font-medium text-gray-800 dark:text-gray-100">
                    {courseLabel(course, t)}
                  </p>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    <Input
                      type="number"
                      min={MIN_TABLE_SIZE}
                      max={12}
                      label={t('advanced.min')}
                      value={settings.courseSettings[course].minSize}
                      onChange={(event) => updateCourseSetting(course, 'minSize', Number(event.target.value))}
                    />
                    <Input
                      type="number"
                      min={MIN_TABLE_SIZE}
                      max={12}
                      label={t('advanced.target')}
                      value={settings.courseSettings[course].targetSize}
                      onChange={(event) => updateCourseSetting(course, 'targetSize', Number(event.target.value))}
                    />
                    <Input
                      type="number"
                      min={MIN_TABLE_SIZE}
                      max={12}
                      label={t('advanced.max')}
                      value={settings.courseSettings[course].maxSize}
                      onChange={(event) => updateCourseSetting(course, 'maxSize', Number(event.target.value))}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{t('advanced.history')}</h3>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t('advanced.historyHint')}</p>
              </div>
              <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
                <input
                  type="checkbox"
                  checked={historyEnabled}
                  disabled={historyItems.length === 0}
                  onChange={(event) => setHistoryEnabled(event.target.checked)}
                  className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
                {t('advanced.useHistory')}
              </label>
            </div>
            <input
              id="advanced-history-upload"
              type="file"
              accept="application/json,.json"
              multiple
              onChange={(event) => void handleUpload(event.target.files)}
              className="sr-only"
            />
            <label
              htmlFor="advanced-history-upload"
              className="mt-3 inline-flex cursor-pointer items-center justify-center rounded-md bg-gray-200 px-3 py-2 text-sm font-medium text-gray-800 transition-colors hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600"
            >
              {t('advanced.uploadHistory')}
            </label>
            {uploadError && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{uploadError}</p>}
            {historyItems.length === 0 ? (
              <p className="mt-3 text-xs text-gray-400">{t('advanced.noHistory')}</p>
            ) : (
              <div className="mt-3 space-y-2">
                {historyItems.map((item) => {
                  const summary = matchedHistoryContext?.summaries.find((entry) => entry.sourceId === item.source.id)
                  return (
                    <div key={item.source.id} className="rounded-md bg-gray-50 p-2 text-xs dark:bg-gray-700/50">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-gray-800 dark:text-gray-100">{item.source.label}</span>
                        <button
                          type="button"
                          onClick={() => removeHistory(item.source.id)}
                          className="text-red-600 hover:text-red-700 dark:text-red-400"
                        >
                          {t('common.reset')}
                        </button>
                      </div>
                      <p className="mt-1 text-gray-500 dark:text-gray-400">
                        {eventDateLabel(item.source.eventDate, locale)} · {summary?.matchedHouseholds ?? 0} {t('advanced.matched')} · {summary?.unmatchedHouseholds ?? 0} {t('advanced.ignored')}
                      </p>
                      {summary && summary.ambiguousAddresses.length > 0 && (
                        <details className="mt-1 text-gray-500 dark:text-gray-400">
                          <summary>{summary.ambiguousAddresses.length} {t('advanced.ambiguous')}</summary>
                          <ul className="mt-1 list-inside list-disc">
                            {summary.ambiguousAddresses.map((address) => (
                              <li key={address}>{address}</li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          <div className="flex gap-2">
            {generating ? (
              <Button variant="danger" className="flex-1" onClick={cancelGeneration}>
                {t('advanced.cancel')}
              </Button>
            ) : (
              <Button className="flex-1" disabled={participants.length === 0} onClick={() => void generateOptions()}>
                {t('advanced.generateOptions')}
              </Button>
            )}
          </div>
          {generating && (
            <div className="rounded-lg bg-blue-50 p-3 text-sm text-blue-800 dark:bg-blue-900/20 dark:text-blue-300">
              {t('advanced.generating')} {progress}/{GENERATION_ATTEMPTS[effort]}
            </div>
          )}
        </aside>

        <main className="flex min-w-0 flex-col gap-4">
          {participants.length === 0 && (
            <div className="rounded-lg bg-yellow-50 p-4 text-sm text-yellow-800 dark:bg-yellow-900/20 dark:text-yellow-300">
              {t('schedule.noParticipants')}
            </div>
          )}
          {hasStaleCandidates && (
            <div className="rounded-lg bg-amber-50 p-4 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
              {t('advanced.staleOptions')}
            </div>
          )}

          <section className="grid gap-3 lg:grid-cols-2">
            {baseline && (
              <CandidateCard
                candidate={baseline}
                index={0}
                isCurrent
                replacing={false}
                disableReplace
                selected={selectedCandidate?.id === baseline.id}
                onSelect={() => setSelectedId(baseline.id)}
              />
            )}
            {candidates.map((candidate, index) => (
              <CandidateCard
                key={candidate.id}
                candidate={candidate}
                index={index}
                isCurrent={false}
                replacing={replacingId === candidate.id}
                disableReplace={generating || replacingId !== null || hasStaleCandidates}
                selected={selectedCandidate?.id === candidate.id}
                onSelect={() => setSelectedId(candidate.id)}
                onReplace={() => void replaceCandidate(candidate.id)}
              />
            ))}
          </section>

          {!selectedCandidate ? (
            <div className="rounded-lg border-2 border-dashed border-gray-300 py-16 text-center dark:border-gray-600">
              <p className="text-gray-500 dark:text-gray-400">{t('advanced.noOptions')}</p>
            </div>
          ) : (
            <section className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                    {selectedCandidate.id === 'current-schedule'
                      ? t('advanced.currentSchedule')
                      : t('advanced.preview')}
                  </h3>
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    {t('advanced.eventDate')}: {eventDateLabel(plannedEventDate ?? selectedCandidate.schedule.eventDate, locale)}
                  </p>
                </div>
                <Button
                  disabled={hasStaleCandidates && selectedCandidate.id !== 'current-schedule'}
                  onClick={useCandidate}
                >
                  {selectedCandidate.id === 'current-schedule'
                    ? t('advanced.keepCurrent')
                    : t('advanced.useThisSchedule')}
                </Button>
              </div>
              <DetailList candidate={selectedCandidate} participantsById={participantsById} />
              <ScheduleTablesView schedule={selectedCandidate.schedule} participants={participants} />
            </section>
          )}
        </main>
      </div>
    </div>
  )
}
