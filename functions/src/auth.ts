import { createHash, timingSafeEqual } from 'node:crypto'
import { FieldValue, type Firestore } from 'firebase-admin/firestore'
import { API_KEYS, KEY_PATTERN } from './constants'

/** Which key made a call, as the audit record names it. */
export interface Caller {
  key: string
  label: string
}

/** The single Secret Manager key every holder shared before named keys; it works until Muse moves to a named key. */
export const SHARED: Caller = { key: 'ASSISTANT_API_KEY', label: 'Shared key' }

const digest = (s: string) => createHash('sha256').update(s).digest()

/** The id apiKeys keeps a key under: the SHA-256 of the whole key, in hex. */
export const keyId = (key: string) => createHash('sha256').update(key).digest('hex')

const bearer = (header: string | undefined) => /^Bearer (.+)$/.exec(header ?? '')?.[1]?.trim() ?? ''

export function keyMatches(header: string | undefined, key: string): boolean {
  const given = bearer(header)
  return !!given && !!key && timingSafeEqual(digest(given), digest(key))
}

/**
 * The caller behind an Authorization header, or null when it is not a live key. A named key is looked up on every
 * call, so a key revoked on the Access page stops working on its next call; a hit marks the key's lastUsedAt.
 */
export async function identify(db: Firestore, header: string | undefined, sharedKey: string): Promise<Caller | null> {
  const given = bearer(header)
  if (!KEY_PATTERN.test(given)) return keyMatches(header, sharedKey) ? SHARED : null
  const ref = db.collection(API_KEYS).doc(keyId(given))
  const snap = await ref.get()
  if (!snap.exists) return null
  await ref.update({ lastUsedAt: FieldValue.serverTimestamp() }).catch((e: unknown) => console.error('API key use not recorded', e))
  return { key: snap.id, label: String(snap.get('label') ?? '') }
}
