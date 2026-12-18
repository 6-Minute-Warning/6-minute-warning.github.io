import { describe, expect, it } from 'vitest'
import { grantRows, toCsv, toTsv } from '@/lib/export'
import { blankRun, planRuns, type TourDay } from '@/lib/tour'

describe('grant export', () => {
  const plan = planRuns([blankRun('r1', '2028-01-14', '2028-01-16'), blankRun('r2', '2028-02-04', '2028-02-05')])
  const days: TourDay[] = plan.days.map((d) => (d.date === '2028-01-15' ? { ...d, place: 'Wynyard', gig: 'g1' } : d))
  const gig = { time: '7:30pm', venue: 'Town Hall', contact: { name: 'Quill Plains Regional Arts Council', email: '', phone: '' }, money: { fee: 3250, deposit: 0, paid: 0, merch: 0 }, stage: 'tentative' as const }

  it('lists every show with its presenter, run and fee', () => {
    const rows = grantRows({ ...plan, days }, new Map([['g1', gig]]))
    expect(rows[0]).toEqual(['Date', 'Day', 'Community', 'Presenter', 'Venue', 'Show time', 'Run', 'Fee', 'Status'])
    expect(rows[1]).toEqual(['2028-01-15', 'Saturday', 'Wynyard', 'Quill Plains Regional Arts Council', 'Town Hall', '7:30pm', 1, 3250, 'Tentative'])
    expect(rows.slice(2).map((r) => [r[0], r[6], r[8]])).toEqual([
      ['2028-02-04', 2, 'No gig yet'],
      ['2028-02-05', 2, 'No gig yet'],
    ])
  })

  it('quotes commas and quotes for spreadsheets', () => {
    expect(toCsv([['a,b', 'say "hi"', 3]])).toBe('﻿"a,b","say ""hi""",3')
    expect(toCsv([['=HYPERLINK(1)', -5]])).toBe("﻿'=HYPERLINK(1),-5")
    expect(toTsv([['a\tb', 'c\nd']])).toBe('a b\tc d')
  })
})
