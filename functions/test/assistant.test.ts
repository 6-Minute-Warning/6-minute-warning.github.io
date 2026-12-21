import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { initializeApp } from 'firebase-admin/app'
import { Timestamp, getFirestore } from 'firebase-admin/firestore'
import { beforeEach, describe, expect, it } from 'vitest'
import { ApiError, handle } from '../src/assistant'
import { identify, keyId, keyMatches, SHARED, type Caller } from '../src/auth'
import { COLLECTIONS, SUBCOLLECTIONS } from '../src/constants'

initializeApp({ projectId: 'demo-6mw' })
const db = getFirestore()
const NOW = Timestamp.fromDate(new Date('2026-10-08T18:00:00Z'))

const gig = { name: 'Gala', date: '2026-12-05', stage: 'tentative', money: { fee: 100, deposit: 0 } }
const MUSE: Caller = { key: 'f'.repeat(64), label: 'Muse' }
const run = (body: unknown, caller: Caller = MUSE) => handle(db, body, caller, NOW) as Promise<{ audit: Record<string, string>; docs: Record<string, unknown>; doc?: Record<string, unknown> }>
const fails = async (body: unknown, status: number) => {
  const err = await run(body).then(() => null, (e: unknown) => e)
  expect(err).toBeInstanceOf(ApiError)
  expect((err as ApiError).status).toBe(status)
}

async function clear() {
  for (const c of [...COLLECTIONS, 'audit', 'apiKeys']) await db.recursiveDelete(db.collection(c))
}

beforeEach(clear)

describe('writes', () => {
  it('writes the document and its audit row together, signed by the server', async () => {
    const res = await run({ action: 'set', path: 'gigs/g1', data: gig, reason: 'New request' })
    const id = res.audit['gigs/g1']
    const row = (await db.doc(`audit/${id}`).get()).data()!
    expect(row).toMatchObject({ path: 'gigs/g1', before: null, by: 'assistant', reason: 'New request', key: MUSE.key, keyLabel: 'Muse' })
    expect(row.after).toEqual(gig)
    expect(row.at.isEqual(NOW)).toBe(true)
    expect((await db.doc('gigs/g1').get()).data()).toEqual(gig)
  })

  it('records the before and after of an update, with dotted keys and deletes', async () => {
    await db.doc('gigs/g1').set({ ...gig, notes: 'old' })
    const res = await run({ action: 'update', path: 'gigs/g1', data: { 'money.fee': 300, notes: { $delete: true } }, reason: 'Fee raised' })
    const row = (await db.doc(`audit/${res.audit['gigs/g1']}`).get()).data()!
    expect(row.before).toEqual({ ...gig, notes: 'old' })
    expect(row.after).toEqual({ ...gig, money: { fee: 300, deposit: 0 } })
  })

  it('stamps the commit time into the document and the audit copy alike', async () => {
    const res = await run({ action: 'set', path: 'gigs/g1/expenses/e1', data: { kind: 'meals', amount: 40 }, now: ['at'], reason: 'Receipt' })
    const stored = (await db.doc('gigs/g1/expenses/e1').get()).data()!
    const row = (await db.doc(`audit/${res.audit['gigs/g1/expenses/e1']}`).get()).data()!
    expect(stored.at.isEqual(NOW)).toBe(true)
    expect(row.after.at.isEqual(NOW)).toBe(true)
  })

  it('writes timestamps given as {$time}', async () => {
    await run({ action: 'set', path: 'tasks/t1', data: { kind: 'x', createdAt: { $time: '2026-10-01T19:00:00Z' } }, reason: 'Seed' })
    expect(((await db.doc('tasks/t1').get()).data()!.createdAt as Timestamp).toDate().toISOString()).toBe('2026-10-01T19:00:00.000Z')
  })

  it('keeps timestamps already on a document through an update', async () => {
    const at = Timestamp.fromDate(new Date('2026-10-01T00:00:00Z'))
    await db.doc('gigs/g1').set({ ...gig, createdAt: at })
    await run({ action: 'update', path: 'gigs/g1', data: { notes: 'hi' }, reason: 'Note' })
    expect(((await db.doc('gigs/g1').get()).data()!.createdAt as Timestamp).isEqual(at)).toBe(true)
  })

  it('deletes with the removed document in the audit row', async () => {
    await db.doc('venues/v1').set({ name: 'Hall', address: '' })
    const res = await run({ action: 'delete', path: 'venues/v1', reason: 'Duplicate' })
    const row = (await db.doc(`audit/${res.audit['venues/v1']}`).get()).data()!
    expect(row).toMatchObject({ before: { name: 'Hall', address: '' }, after: null })
    expect((await db.doc('venues/v1').get()).exists).toBe(false)
  })

  it('commits several documents atomically with one audit row each', async () => {
    const res = await run({
      action: 'commit',
      reason: 'Gig request',
      changes: [
        { op: 'set', path: 'gigs/g1', data: gig },
        { op: 'set', path: 'venues/hall', data: { name: 'Hall', address: '' } },
      ],
    })
    expect(Object.keys(res.audit).sort()).toEqual(['gigs/g1', 'venues/hall'])
    expect((await db.collection('audit').get()).size).toBe(2)
  })

  it('writes nothing at all when one change in a commit fails', async () => {
    await fails({ action: 'commit', reason: 'Mixed', changes: [{ op: 'set', path: 'venues/v1', data: { name: 'Hall' } }, { op: 'update', path: 'gigs/missing', data: { notes: 'x' } }] }, 404)
    expect((await db.doc('venues/v1').get()).exists).toBe(false)
    expect((await db.collection('audit').get()).size).toBe(0)
  })

  it('shows the change without saving it on a dry run', async () => {
    await db.doc('gigs/g1').set(gig)
    const res = (await run({ action: 'update', path: 'gigs/g1', data: { notes: 'x' }, reason: 'Try', dryRun: true })) as unknown as { dryRun: boolean; changes: { before: unknown; after: { notes: string } }[] }
    expect(res.dryRun).toBe(true)
    expect(res.changes[0].after.notes).toBe('x')
    expect((await db.doc('gigs/g1').get()).data()!.notes).toBeUndefined()
    expect((await db.collection('audit').get()).size).toBe(0)
  })

  it('skips the audit row when nothing changed', async () => {
    await db.doc('gigs/g1').set(gig)
    const res = await run({ action: 'update', path: 'gigs/g1', data: { stage: 'tentative' }, reason: 'No-op' })
    expect(res.audit).toEqual({})
    expect((await db.collection('audit').get()).size).toBe(0)
  })
})

describe('refusals', () => {
  it('needs a reason', () => fails({ action: 'set', path: 'gigs/g1', data: gig }, 400))
  it('refuses users, audit, push tokens and API keys', async () => {
    for (const path of ['users/a@b.c', 'audit/x', 'pushTokens/x', `apiKeys/${'a'.repeat(64)}`]) await fails({ action: 'set', path, data: {}, reason: 'x' }, 400)
    await fails({ action: 'get', path: 'users/a@b.c' }, 400)
    await fails({ action: 'list', collection: 'audit' }, 400)
    await fails({ action: 'list', collection: 'apiKeys' }, 400)
  })
  it('refuses a gig the app could not open', () => fails({ action: 'set', path: 'gigs/g1', data: { name: 'No date' }, reason: 'x' }, 400))
  it('refuses a tour that ends before it starts', () =>
    fails({ action: 'set', path: 'tours/t', data: { name: 'T', start: '2027-05-10', end: '2027-05-01', days: [] }, reason: 'x' }, 400))
  it('refuses runs the app could not open', async () => {
    const tour = (runs: unknown) => ({ action: 'set', path: 'tours/t', data: { name: 'T', start: '2027-05-01', end: '2027-05-10', days: [], runs }, reason: 'x' })
    const r = (id: string, leave: string, home: string) => ({ id, leave, home, version: 1 })
    await fails(tour([{ id: 'r1', home: '2027-05-02', version: 1 }]), 400)
    await fails(tour([r('r1', '2027-05-01', '2027-05-03'), r('r2', '2027-05-03', '2027-05-05')]), 400)
    await fails(tour([r('r1', '2027-05-01', '2027-05-02'), r('r1', '2027-05-04', '2027-05-05')]), 400)
    await fails(tour([{ ...r('r1', '2027-05-01', '2027-05-02'), version: 0 }]), 400)
    await run(tour([r('r1', '2027-05-01', '2027-05-02'), r('r2', '2027-05-08', '2027-05-10')]))
  })
  it('never changes the event log', async () => {
    await run({ action: 'set', path: 'events/e1', data: { gig: 'g1', kind: 'created' }, reason: 'Log' })
    await fails({ action: 'set', path: 'events/e1', data: { gig: 'g1', kind: 'edited' }, reason: 'Log' }, 409)
  })
  it('refuses the same document twice in one commit', () =>
    fails({ action: 'commit', reason: 'x', changes: [{ op: 'set', path: 'venues/v', data: {} }, { op: 'delete', path: 'venues/v' }] }, 400))
  it('refuses an unknown action', () => fails({ action: 'drop' }, 400))
})

describe('reads', () => {
  beforeEach(async () => {
    await db.doc('gigs/a').set({ ...gig, name: 'A', date: '2026-11-01', created: Timestamp.fromDate(new Date('2026-10-01T00:00:00Z')) })
    await db.doc('gigs/b').set({ ...gig, name: 'B', date: '2026-12-01', stage: 'confirmed' })
  })
  it('gets one with timestamps as {$time}', async () => {
    const res = await run({ action: 'get', path: 'gigs/a' })
    expect(res.doc).toMatchObject({ id: 'a', path: 'gigs/a', created: { $time: '2026-10-01T00:00:00.000Z' } })
  })
  it('lists a collection', async () => {
    expect(((await run({ action: 'list', collection: 'gigs' })) as unknown as { docs: unknown[] }).docs).toHaveLength(2)
  })
  it('queries with where, order and limit', async () => {
    const res = (await run({ action: 'query', collection: 'gigs', where: [{ field: 'date', op: '>=', value: '2026-11-15' }], orderBy: [{ field: 'date', desc: true }], limit: 5 })) as unknown as { docs: { id: string }[] }
    expect(res.docs.map((d) => d.id)).toEqual(['b'])
  })
  it('reports a missing document as 404', () => fails({ action: 'get', path: 'gigs/none' }, 404))
})

describe('key check', () => {
  it('accepts only the exact bearer key', () => {
    expect(keyMatches('Bearer abc', 'abc')).toBe(true)
    expect(keyMatches('Bearer abd', 'abc')).toBe(false)
    expect(keyMatches('abc', 'abc')).toBe(false)
    expect(keyMatches(undefined, 'abc')).toBe(false)
    expect(keyMatches('Bearer ', '')).toBe(false)
  })
})

describe('named keys', () => {
  const KEY = `6mw_${'0123456789abcdef'.repeat(4)}`
  const auth = (key: string) => identify(db, `Bearer ${key}`, 'shared-secret')

  beforeEach(async () => {
    await db.doc(`apiKeys/${keyId(KEY)}`).set({ label: 'Muse', hint: KEY.slice(-4), createdBy: 'brett@6minutewarning.com', createdAt: NOW, lastUsedAt: null })
  })

  it('keeps a key under the SHA-256 of the whole key', () => {
    // The same vector is in app/src/__tests__/apiKeys.spec.ts, so the browser and the function agree on the id.
    expect(keyId(`6mw_${'0'.repeat(64)}`)).toBe('da7a9b097dd7120898833a0c56a60ff1f4bf4184f7994b327986f3b1fb8d5ff4')
  })

  it('accepts a stored key, names it and marks when it was used', async () => {
    expect(await auth(KEY)).toEqual({ key: keyId(KEY), label: 'Muse' })
    expect((await db.doc(`apiKeys/${keyId(KEY)}`).get()).get('lastUsedAt')).toBeInstanceOf(Timestamp)
  })

  it('refuses a revoked key on its next call', async () => {
    expect(await auth(KEY)).not.toBeNull()
    await db.doc(`apiKeys/${keyId(KEY)}`).delete()
    expect(await auth(KEY)).toBeNull()
  })

  it('refuses a well-formed key nobody made, and anything not sent as Bearer', async () => {
    expect(await auth(`6mw_${'1'.repeat(64)}`)).toBeNull()
    expect(await identify(db, KEY, 'shared-secret')).toBeNull()
    expect(await identify(db, undefined, 'shared-secret')).toBeNull()
  })

  it('still takes the shared ASSISTANT_API_KEY, recorded as the shared key', async () => {
    expect(await auth('shared-secret')).toEqual(SHARED)
    expect(await auth('wrong-secret')).toBeNull()
    expect(await identify(db, `Bearer ${KEY}`, '')).not.toBeNull()
  })

  it('records the key behind each audit row', async () => {
    const res = await run({ action: 'set', path: 'venues/v1', data: { name: 'Hall' }, reason: 'New venue' }, SHARED)
    expect((await db.doc(`audit/${res.audit['venues/v1']}`).get()).data()).toMatchObject({ key: 'ASSISTANT_API_KEY', keyLabel: 'Shared key' })
  })
})

describe('rules stay in step', () => {
  it('lists the same collections as the audit path rule', () => {
    const rules = readFileSync(join(__dirname, '../../firestore/firestore.rules'), 'utf8')
    const match = /d\.path\.matches\('\^\(([^)]*)\)\/\[\^\/\]\+\(\/\(([^)]*)\)/.exec(rules)!
    expect(match[1].split('|')).toEqual([...COLLECTIONS])
    expect(match[2].split('|')).toEqual([...SUBCOLLECTIONS])
  })
})
