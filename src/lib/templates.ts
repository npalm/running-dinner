import type { CardTemplates } from './cards'
import { DEFAULT_TEMPLATES_EN, DEFAULT_TEMPLATES_NL } from './cards'
import type { Language } from '../i18n'

const STORAGE_KEY = 'running-dinner-templates'

function storageKey(language: Language): string {
  return `${STORAGE_KEY}-${language}`
}

function legacyTemplatesMatchLanguage(templates: Partial<CardTemplates>, language: Language): boolean {
  const text = Object.values(templates).join('\n').toLowerCase()

  if (language === 'nl') {
    return text.includes('hallo') || text.includes('voorgerecht') || text.includes('hoofdgerecht') || text.includes('nagerecht')
  }

  return text.includes('hi ') || text.includes('starter') || text.includes('main course') || text.includes('dessert')
}

export function loadTemplates(defaults: CardTemplates, language: Language): CardTemplates {
  try {
    const raw = localStorage.getItem(storageKey(language))
    if (raw) return { ...defaults, ...JSON.parse(raw) }

    const legacyRaw = localStorage.getItem(STORAGE_KEY)
    if (!legacyRaw) return defaults

    const legacyValues = JSON.parse(legacyRaw) as Partial<CardTemplates>
    const legacyTemplates = { ...defaults, ...legacyValues }
    const defaultLanguage = defaults === DEFAULT_TEMPLATES_NL ? 'nl' : defaults === DEFAULT_TEMPLATES_EN ? 'en' : language
    if (defaultLanguage === language && legacyTemplatesMatchLanguage(legacyValues, language)) {
      localStorage.setItem(storageKey(language), JSON.stringify(legacyTemplates))
      return legacyTemplates
    }

    return defaults
  } catch {
    return defaults
  }
}

export function saveTemplates(templates: CardTemplates, language: Language): void {
  localStorage.setItem(storageKey(language), JSON.stringify(templates))
}
