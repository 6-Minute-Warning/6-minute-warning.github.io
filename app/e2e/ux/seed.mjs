/* Resets the Firestore emulator to the OSAC Saskatchewan tour the UX jobs run against: node e2e/ux/seed.mjs */
import { readFileSync } from 'node:fs';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

const HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const PROJECT = 'six-minute-warning';
const TOUR = 'osac-2028';

const iso = t => new Date(t).toISOString().slice(0, 10);
const span = (a, z) => { const out = []; for (let t = Date.parse(`${a}T12:00:00Z`); t <= Date.parse(`${z}T12:00:00Z`); t += 86400000) out.push(iso(t)); return out; };
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export async function seed() {
  process.env.FIRESTORE_EMULATOR_HOST = HOST;
  if (!/^(127\.0\.0\.1|localhost)(:|$)/.test(HOST)) throw new Error(`refusing to wipe ${HOST}: the seed only runs against a local emulator`);
  await fetch(`http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });

  initializeApp({ projectId: PROJECT });
  const db = getFirestore();
  const data = JSON.parse(readFileSync(new URL('./osac-2028.json', import.meta.url)));
  const singers = [['brett', 'Brett Ludwig', 'T1'], ['taylor', 'Taylor Fawcett', 'T2'], ['russell', 'Russell Ault', 'T3/VP'], ['joseph', 'Joseph Tong', 'T4'], ['bryan', 'Bryan LeGrow', 'Bari/VP'], ['bernard', 'Bernard Quilala', 'Bass']];
  const b = db.batch();
  for (const [id, name, voice] of singers) b.set(db.doc(`people/${id}`), { name, status: 'active', part: '', phone: '', emails: [`${id}@example.test`], voice, jobs: [], covers: [] });
  b.set(db.doc('people/kyle'), { name: 'Kyle Carter', status: 'sub', part: '', phone: '', emails: [], voice: 'T2', jobs: [], covers: ['taylor'] });
  b.set(db.doc('users/brett@example.test'), { name: 'Brett Ludwig', role: 'admin', person: 'brett' });
  b.set(db.doc('users/taylor@example.test'), { name: 'Taylor Fawcett', role: 'member', person: 'taylor' });

  const runs = data.map((r, i) => ({ id: `r${i + 1}`, leave: r.leave, home: r.home, version: 1, driveOut: r.driveOut, driveHome: r.driveHome, hotels: r.hotels, pay: r.pay, note: r.note }));
  const days = [];
  for (const r of data) {
    const dates = span(r.leave, r.home);
    dates.forEach((date, i) => {
      const show = r.shows.find(s => s.date === date);
      if (!show) { days.push({ date, kind: i === 0 || i === dates.length - 1 ? 'travel' : 'free', place: '' }); return; }
      const gig = `${date}-osac-${slug(show.town)}`;
      days.push({ date, kind: 'show', place: show.town, gig });
      const notes = [show.status === 'confirmed' ? 'Presenter confirmed.' : show.status === 'january' ? 'Presenter decides in January.' : 'Presenter not confirmed yet.', show.moved ? 'Date moved in the latest OSAC list.' : ''].filter(Boolean).join(' ');
      b.set(db.doc(`gigs/${gig}`), { name: `OSAC: ${show.town}`, date, time: show.time, venue: '', stage: 'tentative', notes, contact: { name: show.presenter, email: '', phone: '' }, money: { fee: 3250, deposit: 0, paid: 0, merch: 0 }, contract: 'none', performers: [], soundTech: '', tour: TOUR, createdBy: 'brett@example.test' });
    });
  }
  const now = Date.now();
  b.set(db.doc(`tours/${TOUR}`), {
    name: 'OSAC Saskatchewan tour', start: data[0].leave, end: data.at(-1).home, rough: false, places: 'Saskatchewan arts councils',
    days, runs, version: 1, covered: 'hotels (2 to a room), mileage at $0.55/km and $45 a day for meals', notCovered: '', perSinger: 0, commitBy: '', notes: '', stage: 'planning',
    call: { openedBy: 'brett@example.test', openedAt: now - 86400000, asked: singers.map(([id]) => id), subbing: [] },
    createdAt: Timestamp.now(), createdBy: 'brett@example.test',
  });
  const said = { brett: [1, 1, 1, 1, 1, 1, 1], taylor: [1, 1, 1, 0, 1, null, null], russell: [1, 1, 1, 0, 1, 1, 1], joseph: [1, 1, 1, 1, 1, null, null], bryan: [1, 1, 1, null, 1, 1, 1], bernard: [1, 1, 1, 1, 0, 1, null] };
  for (const [who, list] of Object.entries(said)) {
    const r = Object.fromEntries(list.flatMap((v, i) => (v === null ? [] : [[`r${i + 1}`, { in: v === 1, v: 1 }]])));
    b.set(db.doc(`tours/${TOUR}/answers/${who}`), { answer: 'runs', runs: r, by: `${who}@example.test`, at: Timestamp.fromMillis(now - 3600000), version: 1 });
  }
  await b.commit();
  console.log(`seeded ${days.length} days, ${runs.length} runs: Taylor answered runs 1, 2, 3, 5 in and run 4 can't; runs 6 and 7 are open`);
}

if (import.meta.url === `file://${process.argv[1]}`) await seed();
