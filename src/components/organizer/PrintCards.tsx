import { useState } from 'react'
import type { CardData, CardTemplates } from '../../lib/cards'
import { applyTemplate } from '../../lib/cards'
import { exportPrintCardsDocx } from '../../lib/exportDocx'
import { formatEventDate } from '../../lib/hostTemplates'

interface Props {
  cards: CardData[]
  templates: CardTemplates
  eventDate?: string | null
}

const TYPE_LABEL: Record<CardData['type'], string> = {
  welcome: 'start',
  'starter-to-main': 'openen na voorgerecht',
  'main-to-dessert': 'openen na hoofdgerecht',
}

/** Keep only the street + number; drop Dutch postcode and city. */
function streetOnly(address: string): string {
  return address.replace(/,?\s*\d{4}\s*[A-Z]{2}\b.*/i, '').replace(/,.*$/, '').trim()
}

function templateForCard(card: CardData, templates: CardTemplates): string {
  if (card.type === 'welcome') return templates.welcome
  if (card.type === 'starter-to-main') return templates.starterToMain
  return templates.mainToDessert
}

function emailHref(card: CardData, templates: CardTemplates, eventDate?: string | null): string {
  const subject = encodeURIComponent(`Running Dinner – ${TYPE_LABEL[card.type]}`)
  const tmpl = templateForCard(card, templates)
  const message = applyTemplate(tmpl, card.householdName, eventDate)
  const body = encodeURIComponent(`${message}\n\n📍 ${card.nextAddress}`)
  return `mailto:${card.householdEmail ?? ''}?subject=${subject}&body=${body}`
}

function InstructionCard({ card, template, eventDate }: { card: CardData; template: string; eventDate?: string | null }) {
  const message = applyTemplate(template, card.householdName, eventDate)

  return (
    <div
      className="print-card"
      style={{
        width: '95mm',
        minHeight: '130mm',
        boxSizing: 'border-box',
        border: '1px solid #e5e7eb',
        borderRadius: '6px',
        padding: '8mm 8mm 6mm',
        display: 'flex',
        flexDirection: 'column',
        gap: '3mm',
        pageBreakInside: 'avoid',
        breakInside: 'avoid',
        backgroundColor: '#fff',
        position: 'relative',
        fontFamily: 'Calibri, Arial, sans-serif',
      }}
    >
      <div style={{ position: 'absolute', top: '4mm', right: '4mm', fontSize: '11pt', color: '#1a1a18', textAlign: 'right', lineHeight: 1.25, fontWeight: 300 }}>
        <span style={{ fontWeight: 700 }}>{TYPE_LABEL[card.type]}</span>
        {eventDate && (
          <>
            <br />
            {formatEventDate(eventDate)}
          </>
        )}
        <br />
        {streetOnly(card.organizerLabel.split('·').pop()?.trim() ?? '')}
      </div>

      <p style={{ fontSize: '15pt', color: '#1a1a18', lineHeight: 1.35, whiteSpace: 'pre-line', marginTop: '23mm', textAlign: 'center' }}>
        {message}
      </p>

      <div style={{ textAlign: 'center', fontSize: '18pt', fontWeight: 700, color: '#1a1a18', lineHeight: 1.2, wordBreak: 'break-word', marginTop: '2mm', marginBottom: 'auto', padding: '2mm 0' }}>
        {streetOnly(card.nextAddress)}
      </div>

      <p style={{ fontSize: '11pt', color: '#1a1a18', marginTop: '1mm', textAlign: 'center', fontWeight: 300 }}>
        Geniet ervan en eetsmakelijk! 🍽️
      </p>
    </div>
  )
}

function CompactRow({ card, templates, eventDate }: { card: CardData; templates: CardTemplates; eventDate?: string | null }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-mono text-gray-500 dark:text-gray-400">{TYPE_LABEL[card.type]}</span>
          <span className="font-semibold text-gray-900 dark:text-white">{card.householdName}</span>
        </div>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          📍 {streetOnly(card.nextAddress)}
          <span className="mx-1.5 text-gray-300 dark:text-gray-600">·</span>
          <span className="text-xs text-gray-400 dark:text-gray-500">bezorgen: {streetOnly(card.deliveryAddress)}</span>
        </p>
      </div>
      <a
        href={emailHref(card, templates, eventDate)}
        target="_blank"
        rel="noreferrer"
        className="shrink-0 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs text-gray-600 hover:bg-orange-50 hover:border-orange-300 hover:text-orange-700 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-orange-900/20 dark:hover:text-orange-400 transition-colors"
      >
        ✉️ E-mail
      </a>
    </div>
  )
}

const CARD_POSITIONS = [
  { left: 0, top: 0 },
  { left: 95, top: 0 },
  { left: 0, top: 130 },
  { left: 95, top: 130 },
]

type CutDirection = 'none' | 'left' | 'right' | 'up' | 'down' | 'full'

interface CutMark {
  key: string
  left: string
  top: string
  horizontal: CutDirection
  vertical: CutDirection
}

function cutMarksForCardCount(count: number): CutMark[] {
  const cards = CARD_POSITIONS.slice(0, count).map((position) => ({
    left: position.left,
    top: position.top,
    right: position.left + 95,
    bottom: position.top + 130,
  }))
  const points = new Set<string>()

  for (const card of cards) {
    for (const x of [card.left, card.right]) {
      for (const y of [card.top, card.bottom]) {
        points.add(`${x}-${y}`)
      }
    }
  }

  return [...points].map((key) => {
    const [x, y] = key.split('-').map(Number)
    const topLeft = cards.some((card) => card.right === x && card.bottom === y)
    const topRight = cards.some((card) => card.left === x && card.bottom === y)
    const bottomLeft = cards.some((card) => card.right === x && card.top === y)
    const bottomRight = cards.some((card) => card.left === x && card.top === y)

    const hasLeft = topLeft || bottomLeft
    const hasRight = topRight || bottomRight
    const hasUp = topLeft || topRight
    const hasDown = bottomLeft || bottomRight
    const horizontal: CutDirection = hasLeft && hasRight ? 'full' : hasLeft ? 'left' : hasRight ? 'right' : 'none'
    const vertical: CutDirection = hasUp && hasDown ? 'full' : hasUp ? 'up' : hasDown ? 'down' : 'none'

    return {
      key,
      left: `${x}mm`,
      top: `${y}mm`,
      horizontal,
      vertical,
    }
  })
}

export function PrintCards({ cards, templates, eventDate }: Props) {
  const [view, setView] = useState<'compact' | 'cards'>('compact')

  if (cards.length === 0) {
    return <p className="text-sm text-gray-400 dark:text-gray-500">Geen kaartjes te genereren.</p>
  }

  const cardPages = (
    <div id="print-cards-root" className={view === 'compact' ? 'print-cards-screen-hidden' : undefined}>
      {Array.from({ length: Math.ceil(cards.length / 4) }, (_, pageIdx) => {
        const pageCards = cards.slice(pageIdx * 4, pageIdx * 4 + 4)
        return (
          <div key={pageIdx} className="print-page-grid mb-4 grid grid-cols-2 gap-3">
            {cutMarksForCardCount(pageCards.length).map((mark) => (
              <span
                key={mark.key}
                className={`cut-cross cut-cross-h-${mark.horizontal} cut-cross-v-${mark.vertical} hidden`}
                aria-hidden="true"
                style={{ left: mark.left, top: mark.top }}
              />
            ))}
            {pageCards.map((card) => (
              <div key={`${card.householdId}-${card.type}`} className="print-card-frame flex flex-col gap-2">
                <InstructionCard card={card} template={templateForCard(card, templates)} eventDate={eventDate} />
                <a href={emailHref(card, templates, eventDate)} target="_blank" rel="noreferrer"
                  className="print:hidden inline-flex items-center gap-1.5 self-start rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs text-gray-600 hover:bg-orange-50 hover:border-orange-300 hover:text-orange-700 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-300 transition-colors">
                  ✉️ Opstellen als e-mail
                </a>
              </div>
            ))}
          </div>
        )
      })}
    </div>
  )

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <button onClick={() => setView('compact')} className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${view === 'compact' ? 'bg-orange-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600'}`}>
          📋 Lijst
        </button>
        <button onClick={() => setView('cards')} className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${view === 'cards' ? 'bg-orange-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600'}`}>
          🪪 Kaartjes
        </button>
        <button
          onClick={() => exportPrintCardsDocx(cards, templates, eventDate)}
          className="rounded-lg px-3 py-1.5 text-sm font-medium bg-gray-100 text-gray-600 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-blue-900/20 dark:hover:text-blue-400 transition-colors"
          title="Exporteer kaartjes als Word-bestand"
        >
          📄 Word
        </button>
      </div>

      <style>{`
        .print-cards-screen-hidden { display: none; }

        @media print {
          body[data-print-mode="cards"] * { visibility: hidden !important; }
          body[data-print-mode="cards"] #print-cards-root,
          body[data-print-mode="cards"] #print-cards-root * { visibility: visible !important; }
          body[data-print-mode="cards"] #print-cards-root { position: absolute !important; top: 0; left: 0; width: 190mm; color-scheme: light; }
          body[data-print-mode="cards"] .print-cards-screen-hidden { display: block !important; }
          @page { size: A4 portrait; margin: 8mm; }
          body[data-print-mode="cards"] .print-page-grid { position: relative !important; display: grid !important; grid-template-columns: 95mm 95mm !important; grid-template-rows: 130mm 130mm !important; gap: 0 !important; width: 190mm !important; height: 260mm !important; page-break-after: always !important; break-after: page !important; }
          body[data-print-mode="cards"] .print-page-grid:last-child { page-break-after: auto !important; break-after: auto !important; }
          body[data-print-mode="cards"] .print-card-frame { position: relative !important; z-index: 1 !important; display: block !important; width: 95mm !important; height: 130mm !important; page-break-inside: avoid !important; break-inside: avoid !important; }
          body[data-print-mode="cards"] .print-card { width: 95mm !important; height: 130mm !important; min-height: 130mm !important; border-color: transparent !important; box-shadow: none !important; }
          body[data-print-mode="cards"] .cut-cross { display: block !important; position: absolute !important; z-index: 2 !important; width: 6mm !important; height: 6mm !important; pointer-events: none !important; transform: translate(-50%, -50%) !important; }
          body[data-print-mode="cards"] .cut-cross::before,
          body[data-print-mode="cards"] .cut-cross::after { content: "" !important; position: absolute !important; background: #111827 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          body[data-print-mode="cards"] .cut-cross::before { left: 50% !important; top: 50% !important; width: 0 !important; height: 0.25mm !important; transform: translateY(-50%) !important; }
          body[data-print-mode="cards"] .cut-cross::after { left: 50% !important; top: 50% !important; width: 0.25mm !important; height: 0 !important; transform: translateX(-50%) !important; }
          body[data-print-mode="cards"] .cut-cross-h-left::before { left: 0 !important; width: 50% !important; }
          body[data-print-mode="cards"] .cut-cross-h-right::before { left: 50% !important; width: 50% !important; }
          body[data-print-mode="cards"] .cut-cross-h-full::before { left: 0 !important; width: 100% !important; }
          body[data-print-mode="cards"] .cut-cross-v-up::after { top: 0 !important; height: 50% !important; }
          body[data-print-mode="cards"] .cut-cross-v-down::after { top: 50% !important; height: 50% !important; }
          body[data-print-mode="cards"] .cut-cross-v-full::after { top: 0 !important; height: 100% !important; }
        }
      `}</style>

      {view === 'compact' ? (
        <div className="flex flex-col gap-2">
          {cards.map((card) => (
            <CompactRow
              key={`${card.householdId}-${card.type}`}
              card={card}
              templates={templates}
              eventDate={eventDate}
            />
          ))}
          {cardPages}
        </div>
      ) : (
        cardPages
      )}
    </div>
  )
}
