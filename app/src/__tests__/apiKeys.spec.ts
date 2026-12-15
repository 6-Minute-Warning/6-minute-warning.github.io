import { describe, expect, it } from 'vitest'
import { cleanLabel, keyId, keysSummary, labelProblem, newKey, sortKeys, usedText, type ApiKey } from '@/lib/apiKeys'

const at = (ms: number) => ({ toMillis: () => ms })
const NOW = Date.parse('2026-12-14T18:00:00Z')
const HOUR = 3_600_000

describe('API keys', () => {
  it('makes 6mw_ keys with 64 random hex characters', () => {
    expect(newKey()).toMatch(/^6mw_[0-9a-f]{64}$/)
    expect(newKey()).not.toBe(newKey())
    expect(newKey((b) => b.fill(255))).toBe(`6mw_${'f'.repeat(64)}`)
  })

  it('keeps a key under the same SHA-256 the assistant function looks up', async () => {
    // The same vector is in functions/test/assistant.test.ts.
    expect(await keyId(`6mw_${'0'.repeat(64)}`)).toBe('da7a9b097dd7120898833a0c56a60ff1f4bf4184f7994b327986f3b1fb8d5ff4')
  })

  it('needs a label that tells the keys apart', () => {
    const keys = [{ label: 'Muse' }]
    expect(cleanLabel('  Muse   on zed ')).toBe('Muse on zed')
    expect(labelProblem('  ', keys)).toMatch(/what the key is for/)
    expect(labelProblem('x'.repeat(81), keys)).toMatch(/80 characters/)
    expect(labelProblem(' muse ', keys)).toMatch(/already a key for “muse”/)
    expect(labelProblem('Calendar script', keys)).toBe('')
  })

  it('says when a key was last used', () => {
    expect(usedText({ lastUsedAt: null }, NOW)).toBe('Never used')
    expect(usedText({ lastUsedAt: at(NOW - 3 * HOUR) }, NOW)).toBe('Last used 3 hours ago')
  })

  it('sums up the keys for the closed section', () => {
    expect(keysSummary([], NOW)).toBe('None yet')
    expect(keysSummary([{ lastUsedAt: null }], NOW)).toBe('1 key, never used')
    expect(keysSummary([{ lastUsedAt: at(NOW - 30 * HOUR) }, { lastUsedAt: at(NOW - 3 * HOUR) }, { lastUsedAt: null }], NOW)).toBe('3 keys, last used 3 hours ago')
  })

  it('lists the newest first, with one still being saved on top', () => {
    const k = (id: string, createdAt: ApiKey['createdAt']): ApiKey => ({ id, label: id, hint: '0000', createdBy: '', createdAt })
    expect(sortKeys([k('old', at(1)), k('new', at(2)), k('saving', null)]).map((x) => x.id)).toEqual(['saving', 'new', 'old'])
  })
})
