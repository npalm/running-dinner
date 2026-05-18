import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  PageBreak,
  AlignmentType,
  BorderStyle,
  Table,
  TableRow,
  TableCell,
  WidthType,
  VerticalAlign,
  TableLayoutType,
} from 'docx'
import { saveAs } from 'file-saver'
import type { CardData, CardTemplates, HostCardData } from './cards'
import { COURSE_NL, applyTemplate } from './cards'
import { applyHostTemplate, DEFAULT_GUEST_TEMPLATE } from './hostTemplates'

const COURSE_EMOJI: Record<string, string> = {
  starter: '🥗',
  main: '🍲',
  dessert: '🍮',
}

function buildCardText(card: HostCardData, template: string): string {
  if (card.course === null) {
    return applyHostTemplate(DEFAULT_GUEST_TEMPLATE, card.hostName, '', '', 0, [], false, true)
  }
  return applyHostTemplate(
    template,
    card.hostName,
    COURSE_NL[card.course],
    COURSE_EMOJI[card.course],
    card.guestCount,
    card.dietaryWishes,
    card.isStarterHost,
    card.preferenceHonored,
  )
}

function textToParagraphs(text: string): Paragraph[] {
  const lines = text.split('\n')
  return lines.map(
    (line) =>
      new Paragraph({
        alignment: AlignmentType.LEFT,
        children: [new TextRun({ text: line, size: 22 })],
        spacing: { after: 40 },
      }),
  )
}

function cardToParagraphs(card: HostCardData, template: string): Paragraph[] {
  const courseLabel = card.course ? `${COURSE_EMOJI[card.course]} ${COURSE_NL[card.course]}` : '🍽️ Gast'
  const paragraphs: Paragraph[] = []

  // Header with course label
  paragraphs.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      children: [new TextRun({ text: courseLabel, size: 18, color: '6B7280', italics: true })],
      spacing: { after: 200 },
    }),
  )

  // Card body text
  const body = buildCardText(card, template)
  paragraphs.push(...textToParagraphs(body))

  // Closing line
  paragraphs.push(
    new Paragraph({
      alignment: AlignmentType.LEFT,
      children: [
        new TextRun({ text: 'Met vriendelijke groet, de organisatie 🍽️', size: 20, color: '6B7280' }),
      ],
      spacing: { before: 200, after: 100 },
    }),
  )

  // Separator
  paragraphs.push(
    new Paragraph({
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 6, color: 'E5E7EB' },
      },
      spacing: { after: 400 },
    }),
  )

  return paragraphs
}

/** Build a 2x2 table grid: 4 cards per page */
function buildGridDocument(cellContents: Paragraph[][]): Document {
  const CELL_BORDER = { style: BorderStyle.SINGLE, size: 4, color: 'D1D5DB' } as const
  const cellBorders = { top: CELL_BORDER, bottom: CELL_BORDER, left: CELL_BORDER, right: CELL_BORDER }

  // Pad to multiple of 4 with empty cells
  while (cellContents.length % 4 !== 0) {
    cellContents.push([new Paragraph('')])
  }

  const tables: (Table | Paragraph)[] = []

  for (let page = 0; page < cellContents.length; page += 4) {
    const makeCell = (idx: number) =>
      new TableCell({
        children: cellContents[page + idx] ?? [new Paragraph('')],
        width: { size: 50, type: WidthType.PERCENTAGE },
        verticalAlign: VerticalAlign.TOP,
        borders: cellBorders,
        margins: { top: 200, bottom: 200, left: 150, right: 150 },
      })

    const table = new Table({
      layout: TableLayoutType.FIXED,
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({ children: [makeCell(0), makeCell(1)] }),
        new TableRow({ children: [makeCell(2), makeCell(3)] }),
      ],
    })

    tables.push(table)

    // Page break between pages (not after last)
    if (page + 4 < cellContents.length) {
      tables.push(new Paragraph({ children: [new PageBreak()] }))
    }
  }

  return new Document({
    sections: [{ children: tables }],
  })
}

export async function exportHostCardsDocx(cards: HostCardData[], template: string): Promise<void> {
  const cellContents = cards.map((card) => cardToParagraphs(card, template))
  const doc = buildGridDocument(cellContents)
  const blob = await Packer.toBlob(doc)
  saveAs(blob, 'kookkaartjes.docx')
}

/* ─── Print Cards (volgende gang) export ─────────────────────────────────── */

const TYPE_LABEL: Record<CardData['type'], string> = {
  welcome: '🍽️ Start → Voorgerecht',
  'starter-to-main': '🥗 Voorgerecht → Hoofdgerecht',
  'main-to-dessert': '🍲 Hoofdgerecht → Nagerecht',
}

function templateForCard(card: CardData, templates: CardTemplates): string {
  if (card.type === 'welcome') return templates.welcome
  if (card.type === 'starter-to-main') return templates.starterToMain
  return templates.mainToDessert
}

function printCardToParagraphs(card: CardData, templates: CardTemplates): Paragraph[] {
  const paragraphs: Paragraph[] = []
  const message = applyTemplate(templateForCard(card, templates), card.householdName)

  // Header label
  paragraphs.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      children: [new TextRun({ text: TYPE_LABEL[card.type], size: 18, color: '6B7280', italics: true })],
      spacing: { after: 200 },
    }),
  )

  // Message text (centered)
  const lines = message.split('\n')
  for (const line of lines) {
    paragraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: line, size: 22 })],
        spacing: { after: 40 },
      }),
    )
  }

  // Address (bold, centered)
  paragraphs.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: card.nextAddress, size: 28, bold: true })],
      spacing: { before: 200, after: 200 },
    }),
  )

  // Closing
  paragraphs.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: 'Geniet ervan en eetsmakelijk! 🍽️', size: 20, color: '6B7280' })],
      spacing: { after: 100 },
    }),
  )

  // Separator
  paragraphs.push(
    new Paragraph({
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 6, color: 'E5E7EB' },
      },
      spacing: { after: 400 },
    }),
  )

  return paragraphs
}

export async function exportPrintCardsDocx(cards: CardData[], templates: CardTemplates): Promise<void> {
  const cellContents = cards.map((card) => printCardToParagraphs(card, templates))
  const doc = buildGridDocument(cellContents)
  const blob = await Packer.toBlob(doc)
  saveAs(blob, 'kaartjes-volgende-gang.docx')
}
