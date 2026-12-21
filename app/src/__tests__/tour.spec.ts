import { describe, expect, it } from 'vitest'
import {
  answerText,
  blankRun,
  coverage,
  daysFor,
  myRunPay,
  needsAnswer,
  nextRunId,
  runPayText,
  openRuns,
  planRuns,
  runsOverlap,
  datesChanged,
  datesText,
  fromDraft,
  blankDraft,
  gaps,
  newTour,
  openTourCall,
  pickLineup,
  planDays,
  spanDates,
  spanText,
  tourState,
  weekdays,
  type Tour,
  type TourAnswer,
} from '@/lib/tour'
import { answerWrite, runAnswerWrite } from '@/lib/tourPoll'

const six = ['a', 'b', 'c', 'd', 'e', 'f']
const all = (at: number, version = 1): TourAnswer => ({ answer: 'all', by: 'x', at, version })
const some = (at: number, days: string[]): TourAnswer => ({ answer: 'some', by: 'x', at, version: 1, days })
const no = (at: number): TourAnswer => ({ answer: 'no', by: 'x', at, version: 1 })

function tour(extra: Partial<Tour> = {}): Tour {
  const t = newTour({ name: 'SING! in Japan', start: '2027-05-10', end: '2027-05-14', rough: true, places: '', covered: '', notCovered: '', perSinger: 0, commitBy: '', notes: '' })
  return { ...t, call: openTourCall(six, 'm', 0), ...extra }
}

describe('tour days', () => {
  it('spans every day from leaving to coming home', () => {
    expect(spanDates('2027-04-29', '2027-05-02')).toEqual(['2027-04-29', '2027-04-30', '2027-05-01', '2027-05-02'])
    expect(spanDates('2027-05-02', '2027-05-01')).toEqual([])
  })

  it('starts with travel days at each end and shows between', () => {
    expect(tour().days.map((d) => d.kind)).toEqual(['travel', 'show', 'show', 'show', 'travel'])
  })

  it('keeps planned days when the dates move', () => {
    const planned = tour().days.map((d) => (d.date === '2027-05-12' ? { ...d, kind: 'free' as const, place: 'Kyoto' } : d))
    const moved = planDays('2027-05-11', '2027-05-16', planned)
    expect(moved.map((d) => d.date)).toEqual(['2027-05-11', '2027-05-12', '2027-05-13', '2027-05-14', '2027-05-15', '2027-05-16'])
    expect(moved[1]).toMatchObject({ kind: 'free', place: 'Kyoto' })
    expect(moved[moved.length - 1]?.kind).toBe('travel')
  })

  it('counts weekdays off work', () => {
    expect(weekdays(spanDates('2027-05-10', '2027-05-16'))).toBe(5)
  })

  it('writes spans and runs of dates for people', () => {
    expect(spanText('2027-05-10', '2027-05-24')).toBe('May 10 – 24, 2027')
    expect(spanText('2027-04-28', '2027-05-03')).toBe('Apr 28 – May 3, 2027')
    expect(datesText(['2027-05-13', '2027-05-11', '2027-05-12', '2027-05-20'])).toBe('May 11 – 13, May 20')
  })

  it('turns a rough form into a tour, never ending before it starts', () => {
    const f = fromDraft({ ...blankDraft(), name: ' Japan ', start: '2027-05-10', end: '2027-05-01', perSinger: '250.4' })
    expect(f).toMatchObject({ name: 'Japan', start: '2027-05-10', end: '2027-05-10', perSinger: 250 })
    expect(fromDraft({ ...blankDraft(), start: '2027-05-10', commitBy: '2027-06-01' }).commitBy).toBe('')
    expect(datesChanged(tour(), { start: '2027-05-10', end: '2027-05-15' })).toBe(true)
  })
})

describe('tour poll', () => {
  it('counts each show day from all-in and some-days answers', () => {
    const answers = { a: all(1), b: all(2), c: all(3), d: all(4), e: all(5), f: some(6, ['2027-05-11']) }
    const cover = coverage(tour(), answers)
    expect(cover[1]).toMatchObject({ date: '2027-05-11', short: false })
    expect(cover[1]!.in).toHaveLength(6)
    expect(cover[2]!.short).toBe(true)
    expect(cover[2]!.out).toEqual(['f'])
    expect(tourState(tour(), answers)).toBe('short')
  })

  it('waits while unanswered singers could still fill a day', () => {
    expect(tourState(tour(), { a: all(1) })).toBe('waiting')
  })

  it('holds once every show day has six, and a sub can fill the gap', () => {
    const answers = { a: all(1), b: all(2), c: all(3), d: all(4), e: all(5), f: some(6, ['2027-05-11']), sam: some(7, ['2027-05-12', '2027-05-13']) }
    expect(tourState(tour(), answers)).toBe('holds')
    const lineup = pickLineup(tour(), answers, (id) => id === 'sam')
    expect(lineup['2027-05-11']).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
    expect(lineup['2027-05-12']).toEqual(['a', 'b', 'c', 'd', 'e', 'sam'])
  })

  it('prefers members over subs when more than six can come', () => {
    const answers = { sam: all(0), a: all(1), b: all(2), c: all(3), d: all(4), e: all(5), f: all(6) }
    expect(pickLineup(tour(), answers, (id) => id === 'sam')['2027-05-11']).toEqual(six)
  })

  it('lists who leaves a show short, on which days', () => {
    const answers = { a: no(1), b: all(2), c: all(3), d: all(4), e: all(5), f: some(6, ['2027-05-11']) }
    expect(gaps(tour(), answers)).toEqual([
      { person: 'a', dates: ['2027-05-11', '2027-05-12', '2027-05-13'] },
      { person: 'f', dates: ['2027-05-12', '2027-05-13'] },
    ])
  })

  it('treats answers to old dates as unanswered', () => {
    const moved = tour({ version: 2 })
    expect(coverage(moved, { a: all(1, 1) })[1]!.unknown).toContain('a')
    expect(answerText(all(1, 1), moved)).toBe('Dates changed')
    expect(answerText(some(1, ['2027-05-11', '2027-05-12']), tour())).toBe('2 days: May 11 – 12')
  })

  it('writes only the fields each answer needs', () => {
    expect(answerWrite('all', 'me', 3, { days: ['x'], until: 'y', note: ' ' })).toEqual({ answer: 'all', by: 'me', version: 3 })
    expect(answerWrite('some', 'me', 1, { days: ['2027-05-12', '2027-05-11', '2027-05-12'] })).toMatchObject({ days: ['2027-05-11', '2027-05-12'] })
    expect(answerWrite('later', 'me', 1, { until: '2027-01-02' })).toMatchObject({ until: '2027-01-02' })
  })
})

describe('tour runs', () => {
  const r1 = { ...blankRun('r1', '2028-01-14', '2028-01-16'), pay: 300 }
  const r2 = { ...blankRun('r2', '2028-02-04', '2028-02-05'), pay: 500 }
  const runTour = (runs = [r1, r2]): Tour => ({ ...tour(), ...planRuns(runs) })
  const said = (runs: Record<string, [boolean, number]>, at = 1): TourAnswer => ({
    answer: 'runs',
    by: 'x',
    at,
    version: 1,
    runs: Object.fromEntries(Object.entries(runs).map(([id, [yes, v]]) => [id, { in: yes, v }])),
  })

  it('plans only the days of each run, travel at the ends of longer runs', () => {
    const t = runTour()
    expect(t.days.map((d) => `${d.date} ${d.kind}`)).toEqual(['2028-01-14 travel', '2028-01-15 show', '2028-01-16 travel', '2028-02-04 show', '2028-02-05 show'])
    expect([t.start, t.end]).toEqual(['2028-01-14', '2028-02-05'])
  })

  it('counts a run answer for every day of that run and no other', () => {
    const t = runTour()
    const answers = Object.fromEntries(six.map((id, i) => [id, said({ r1: [true, 1] }, i)]))
    const cover = coverage(t, answers)
    expect(cover.find((d) => d.date === '2028-01-15')!.in).toHaveLength(6)
    expect(cover.find((d) => d.date === '2028-02-04')!.unknown).toHaveLength(6)
    expect(daysFor(answers.a, t)).toEqual(['2028-01-14', '2028-01-15', '2028-01-16'])
  })

  it('asks again only about a run whose dates moved', () => {
    const moved = runTour([r1, { ...r2, version: 2 }])
    const mine = said({ r1: [true, 1], r2: [false, 1] })
    expect(openRuns(mine, moved).map((r) => r.id)).toEqual(['r2'])
    expect(needsAnswer(mine, moved)).toBe(true)
    expect(needsAnswer(said({ r1: [true, 1], r2: [false, 2] }), moved)).toBe(false)
    expect(answerText(mine, moved)).toBe('In for run 1 · run 2 not answered')
  })

  it('stops asking about a committed run', () => {
    expect(openRuns(said({ r1: [true, 1] }), runTour([r1, { ...r2, committed: true }]))).toEqual([])
  })

  it('adds up pay for the runs you are in and the ones still open', () => {
    expect(myRunPay(said({ r1: [true, 1] }), runTour())).toEqual({ now: 300, open: 500 })
    expect(myRunPay(said({ r1: [false, 1] }), runTour())).toEqual({ now: 0, open: 500 })
  })

  it('refuses runs that overlap or end before they start', () => {
    expect(runsOverlap([r1, r2])).toBe(false)
    expect(runsOverlap([r1, { ...r2, leave: '2028-01-16' }])).toBe(true)
    expect(runsOverlap([{ ...r1, home: '2028-01-13' }])).toBe(true)
  })

  it('writes one run as a merge that clears any older kind of answer', () => {
    const w = runAnswerWrite(r1, 'in', 'me', 1)
    expect(w).toMatchObject({ answer: 'runs', runs: { r1: { in: true, v: 1 } }, by: 'me', version: 1 })
    expect(Object.keys(w).sort()).toEqual(['answer', 'by', 'days', 'runs', 'until', 'version'])
  })

  it('never hands out the id of a run that existed before', () => {
    expect(nextRunId([{ id: 'r1' }, { id: 'r2' }], 100)).toBe('r2s')
    expect(nextRunId([{ id: 'r2s' }], 100)).toBe('r2t')
  })

  it('leaves runs whose lineup is set out of what is still open', () => {
    const t = runTour([r1, { ...r2, committed: true }])
    expect(runPayText(said({}), t)).toBe('Your pay for the tour: $300 if you do run 1.')
    expect(runPayText(said({ r1: [true, 1] }), t)).toBe('Your pay for the tour: $300.')
  })
})
