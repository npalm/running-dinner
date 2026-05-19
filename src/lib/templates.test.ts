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
})
