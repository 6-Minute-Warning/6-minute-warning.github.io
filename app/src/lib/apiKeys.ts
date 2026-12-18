import { ago } from '@/lib/inquiries'

/** Every key made here starts with this, so the assistant function can tell it from the old shared key. */
export const KEY_PREFIX = '6mw_'
export const LABEL_MAX = 80

type Stamp = { toMillis(): number } | null | undefined

/** An `apiKeys/{id}` document: the id is the SHA-256 of the whole key; the key itself is never stored. */
export interface ApiKey {
  id: string
  label: string
  hint: string
  createdBy: string
  createdAt?: Stamp
  lastUsedAt?: Stamp
}

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')

/** A new key: the prefix and 32 random bytes as 64 hex characters. */
export function newKey(random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array = (b) => crypto.getRandomValues(b)) {
  return KEY_PREFIX + hex(random(new Uint8Array(32)))
}

/** The id the key is kept under, the same SHA-256 the assistant function looks it up by. */
export async function keyId(key: string) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))))
}

export const cleanLabel = (label: string) => label.trim().replace(/\s+/g, ' ')

/** Why a label cannot be used, or '' when it can. */
export function labelProblem(label: string, keys: Pick<ApiKey, 'label'>[]) {
  const clean = cleanLabel(label)
  if (!clean) return 'Say what the key is for, so you can tell which one to revoke later.'
  if (clean.length > LABEL_MAX) return `Keep it to ${LABEL_MAX} characters.`
  if (keys.some((k) => k.label.toLowerCase() === clean.toLowerCase())) return `There is already a key for “${clean}”. Give this one a different name.`
  return ''
}

export const usedText = (k: Pick<ApiKey, 'lastUsedAt'>, now = Date.now()) => (k.lastUsedAt ? `Last used ${ago(k.lastUsedAt.toMillis(), now)}` : 'Never used')

/** Newest first. */
export const sortKeys = (keys: ApiKey[]) => [...keys].sort((a, b) => (b.createdAt?.toMillis() ?? Infinity) - (a.createdAt?.toMillis() ?? Infinity))

/** The closed section's one line: how many keys, and when any of them was last used. */
export function keysSummary(keys: Pick<ApiKey, 'lastUsedAt'>[], now = Date.now()) {
  if (!keys.length) return 'None yet'
  const last = Math.max(...keys.map((k) => k.lastUsedAt?.toMillis() ?? 0))
  const count = keys.length === 1 ? '1 key' : `${keys.length} keys`
  return `${count}, ${last ? usedText({ lastUsedAt: { toMillis: () => last } }, now).toLowerCase() : 'never used'}`
}
