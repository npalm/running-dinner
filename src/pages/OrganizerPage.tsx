import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParticipantsStore } from '../store/participants'
import { useScheduleStore } from '../store/schedule'
import { buildCards, buildHostCards, DEFAULT_TEMPLATES_NL, DEFAULT_TEMPLATES_EN } from '../lib/cards'
import type { CardTemplates } from '../lib/cards'
import { exportData } from '../lib/storage'
import { exportScheduleCsv, downloadCsv } from '../lib/csv'
import { loadTemplates } from '../lib/templates'
import { loadHostTemplate } from '../lib/hostTemplates'
import { PrintCards } from '../components/organizer/PrintCards'
import { HostCards } from '../components/organizer/HostCards'
import { TemplateEditor } from '../components/organizer/TemplateEditor'
import { OrganizerReport } from '../components/organizer/OrganizerReport'
import { Collapsible } from '../components/ui/Collapsible'
import { Button } from '../components/ui/Button'

export function OrganizerPage() {
  const { t, i18n } = useTranslation()
  const participants = useParticipantsStore((s) => s.participants)
  const schedule = useScheduleStore((s) => s.schedule)

  const language = i18n.language === 'en' ? 'en' : 'nl'
  const defaultTemplates = language === 'nl' ? DEFAULT_TEMPLATES_NL : DEFAULT_TEMPLATES_EN
  const [templates, setTemplates] = useState<CardTemplates>(() => loadTemplates(defaultTemplates, language))
  const [hostTemplate, setHostTemplate] = useState(() => loadHostTemplate())

  useEffect(() => {
    setTemplates(loadTemplates(defaultTemplates, language))
  }, [defaultTemplates, language])

  const cards = schedule ? buildCards(schedule, participants) : []
  const hostCards = schedule ? buildHostCards(schedule, participants) : []

  const printFromHiddenFrame = (mode: 'cards' | 'organizer-report') => {
    const sourceId = mode === 'cards' ? 'print-cards-root' : 'organizer-report-root'
    const source = document.getElementById(sourceId)
    if (!source) return

    const iframe = document.createElement('iframe')
    iframe.setAttribute('aria-hidden', 'true')
    iframe.style.position = 'fixed'
    iframe.style.right = '0'
    iframe.style.bottom = '0'
    iframe.style.width = '0'
    iframe.style.height = '0'
    iframe.style.border = '0'

    document.body.appendChild(iframe)

    const doc = iframe.contentDocument
    const win = iframe.contentWindow
    if (!doc || !win) {
      iframe.remove()
      return
    }

    const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .map((node) => node.outerHTML)
      .join('\n')

    doc.open()
    doc.write(`<!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Running Dinner</title>
          ${styles}
        </head>
        <body data-print-mode="${mode}">
          ${source.outerHTML}
        </body>
      </html>`)
    doc.close()

    const cleanup = () => {
      win.removeEventListener('afterprint', cleanup)
      window.setTimeout(() => iframe.remove(), 0)
    }
    win.addEventListener('afterprint', cleanup)

    const images = Array.from(doc.images)
    const imageLoads = images.map((img) => {
      if (img.complete) return Promise.resolve()
      return new Promise<void>((resolve) => {
        img.onload = () => resolve()
        img.onerror = () => resolve()
      })
    })

    void Promise.all(imageLoads).then(() => {
      window.setTimeout(() => {
        win.focus()
        win.print()
        window.setTimeout(() => {
          if (document.body.contains(iframe)) iframe.remove()
        }, 60_000)
      }, 100)
    })
  }

  const handleExport = () => {
    exportData(participants, schedule)
  }

  const handleExportScheduleCsv = () => {
    if (!schedule) return
    const csv = exportScheduleCsv(schedule, participants)
    downloadCsv(csv, 'indeling.csv')
  }

  const noSchedule = (
    <div className="rounded-lg border-2 border-dashed border-gray-300 py-8 text-center dark:border-gray-600">
      <p className="text-gray-500 dark:text-gray-400">{t('organizer.noSchedule')}</p>
    </div>
  )

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
          {t('organizer.title')}
        </h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          {t('organizer.subtitle')}
        </p>
      </div>

      {/* Organizer report */}
      <Collapsible
        title={t('organizer.sectionOrganizerReport')}
        subtitle={t('organizer.sectionOrganizerReportSubtitle')}
        badge={schedule ? 'PDF' : undefined}
        defaultOpen
      >
        {!schedule ? noSchedule : (
          <OrganizerReport
            schedule={schedule}
            participants={participants}
            cards={cards}
            templates={templates}
            language={language}
            onPrint={() => printFromHiddenFrame('organizer-report')}
          />
        )}
      </Collapsible>

      {/* Host cards — send 2 weeks before */}
      <Collapsible
        title={t('organizer.sectionHostCards')}
        subtitle={t('organizer.sectionHostCardsSubtitle')}
        badge={schedule ? String(hostCards.length) : undefined}
      >
        {!schedule ? noSchedule : (
          <div className="flex flex-col gap-3">
            <p className="text-xs text-gray-400 dark:text-gray-500">
              {t('organizer.printCardsHint')}
            </p>
            <HostCards
              cards={hostCards}
              template={hostTemplate}
              eventDate={schedule.eventDate}
              onTemplateChange={setHostTemplate}
            />
          </div>
        )}
      </Collapsible>

      {/* Evening routing cards */}
      <Collapsible
        title={t('organizer.sectionCards')}
        subtitle={t('organizer.sectionCardsSubtitle')}
        badge={schedule ? String(cards.length) : undefined}
      >
        {!schedule ? noSchedule : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-gray-400 dark:text-gray-500">
                {t('organizer.printCardsHint')}
              </p>
              {cards.length > 0 && (
                <Button variant="primary" size="sm" onClick={() => printFromHiddenFrame('cards')}>
                  🖨️ {t('organizer.printCards')}
                </Button>
              )}
            </div>
            <PrintCards cards={cards} templates={templates} eventDate={schedule.eventDate} />
          </div>
        )}
      </Collapsible>

      {/* Message templates for evening cards */}
      <Collapsible
        title={t('organizer.sectionTemplates')}
        subtitle="Pas de tekst op de avondkaartjes aan"
      >
        <TemplateEditor templates={templates} language={language} onChange={setTemplates} />
      </Collapsible>

      {/* Export */}
      <Collapsible title={t('organizer.sectionExport')}>
        <div className="flex flex-col gap-3">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Exporteer alle deelnemers en de indeling als JSON bestand.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={handleExport}>
              📥 {t('organizer.exportJson')}
            </Button>
            {schedule && (
              <Button variant="secondary" onClick={handleExportScheduleCsv}>
                📊 {t('organizer.exportScheduleCsv')}
              </Button>
            )}
          </div>
        </div>
      </Collapsible>
    </div>
  )
}
