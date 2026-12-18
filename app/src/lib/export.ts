import type { Gig } from './gigs'
import { stageLabels } from './gigs'
import { runOf, runNumber, type Tour } from './tour'

export type Cell = string | number

const inert = (c: Cell) => (typeof c === 'string' && /^[=+\-@\t\r]/.test(c) ? `'${c}` : c)

const quote = (c: Cell) => {
  const s = String(inert(c))
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(rows: Cell[][]) {
  return '\uFEFF' + rows.map((r) => r.map(quote).join(',')).join('\r\n')
}

export function toTsv(rows: Cell[][]) {
  return rows.map((r) => r.map((c) => String(inert(c)).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n')
}

export function grantRows(tour: Pick<Tour, 'days' | 'runs'>, gigs: Map<string, Pick<Gig, 'time' | 'venue' | 'contact' | 'money' | 'stage'>>): Cell[][] {
  const head: Cell[] = ['Date', 'Day', 'Community', 'Presenter', 'Venue', 'Show time', ...(tour.runs?.length ? ['Run'] : []), 'Fee', 'Status']
  const rows = tour.days
    .filter((d) => d.kind === 'show')
    .map((d) => {
      const g = d.gig ? gigs.get(d.gig) : undefined
      const run = runOf(tour, d.date)
      const weekday = new Date(`${d.date}T12:00:00Z`).toLocaleDateString('en-CA', { weekday: 'long', timeZone: 'UTC' })
      return [d.date, weekday, d.place, g?.contact.name ?? '', g?.venue ?? '', g?.time ?? '', ...(tour.runs?.length ? [run ? runNumber(tour, run) : ''] : []), g?.money.fee || '', g ? stageLabels[g.stage] : 'No gig yet']
    })
  return [head, ...rows]
}
