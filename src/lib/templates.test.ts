import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_TEMPLATES_EN, DEFAULT_TEMPLATES_NL } from './cards'
import { loadTemplates, saveTemplates } from './templates'

describe('card template storage', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('stores templates per language', () => {
    const customNl = {
      ...DEFAULT_TEMPLATES_NL,
      welcome: 'Hallo [namen], welkom.',
    }
    const customEn = {
      ...DEFAULT_TEMPLATES_EN,
      welcome: 'Hi [namen], welcome.',
    }

    saveTemplates(customNl, 'nl')
    saveTemplates(customEn, 'en')

    expect(loadTemplates(DEFAULT_TEMPLATES_NL, 'nl').welcome).toBe(customNl.welcome)
    expect(loadTemplates(DEFAULT_TEMPLATES_EN, 'en').welcome).toBe(customEn.welcome)
  })

  it('falls back to defaults when no templates are stored', () => {
    expect(loadTemplates(DEFAULT_TEMPLATES_NL, 'nl')).toEqual(DEFAULT_TEMPLATES_NL)
    expect(loadTemplates(DEFAULT_TEMPLATES_EN, 'en')).toEqual(DEFAULT_TEMPLATES_EN)
  })

  it('migrates matching legacy Dutch templates to language-specific storage', () => {
    const legacyNl = {
      ...DEFAULT_TEMPLATES_NL,
      welcome: 'Hallo [namen], jullie eerste adres voor het voorgerecht is:',
    }
    localStorage.setItem('running-dinner-templates', JSON.stringify(legacyNl))

    expect(loadTemplates(DEFAULT_TEMPLATES_NL, 'nl')).toEqual(legacyNl)
    expect(JSON.parse(localStorage.getItem('running-dinner-templates-nl') ?? '{}')).toEqual(legacyNl)
  })

  it('migrates matching legacy English templates to language-specific storage', () => {
    const legacyEn = {
      ...DEFAULT_TEMPLATES_EN,
      welcome: 'Hi [namen], your first address for the starter is:',
    }
    localStorage.setItem('running-dinner-templates', JSON.stringify(legacyEn))

    expect(loadTemplates(DEFAULT_TEMPLATES_EN, 'en')).toEqual(legacyEn)
    expect(JSON.parse(localStorage.getItem('running-dinner-templates-en') ?? '{}')).toEqual(legacyEn)
  })

  it('does not load legacy English templates for Dutch UI language', () => {
    localStorage.setItem(
      'running-dinner-templates',
      JSON.stringify({
        ...DEFAULT_TEMPLATES_EN,
        welcome: 'Hi [namen]! Your first address for the starter is:',
      }),
    )

    expect(loadTemplates(DEFAULT_TEMPLATES_NL, 'nl').welcome).toBe(DEFAULT_TEMPLATES_NL.welcome)
  })

  it('does not treat Dutch defaults as proof that partial legacy templates are Dutch', () => {
    localStorage.setItem(
      'running-dinner-templates',
      JSON.stringify({
        welcome: 'Hi [namen]! Your first address for the starter is:',
      }),
    )

    expect(loadTemplates(DEFAULT_TEMPLATES_NL, 'nl').welcome).toBe(DEFAULT_TEMPLATES_NL.welcome)
  })

  it('detects legacy Dutch templates from any course keyword', () => {
    const cases = [
      { starterToMain: 'Open dit na het voorgerecht.' },
      { starterToMain: 'Ga door naar het hoofdgerecht.' },
      { mainToDessert: 'Daarna is er nagerecht.' },
    ]

    for (const legacyValues of cases) {
      localStorage.clear()
      localStorage.setItem('running-dinner-templates', JSON.stringify(legacyValues))

      expect(loadTemplates(DEFAULT_TEMPLATES_NL, 'nl')).toMatchObject(legacyValues)
    }
  })

  it('detects legacy English templates from any course keyword', () => {
    const cases = [
      { welcome: 'Your starter address is below.' },
      { starterToMain: 'Open this after the main course.' },
      { mainToDessert: 'Time for dessert.' },
    ]

    for (const legacyValues of cases) {
      localStorage.clear()
      localStorage.setItem('running-dinner-templates', JSON.stringify(legacyValues))

      expect(loadTemplates(DEFAULT_TEMPLATES_EN, 'en')).toMatchObject(legacyValues)
    }
  })

  it('falls back to defaults when stored templates are invalid JSON', () => {
    localStorage.setItem('running-dinner-templates-nl', '{not-json')

    expect(loadTemplates(DEFAULT_TEMPLATES_NL, 'nl')).toEqual(DEFAULT_TEMPLATES_NL)
  })
})
