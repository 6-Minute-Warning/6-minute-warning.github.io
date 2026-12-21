<script setup lang="ts">
import { computed, ref } from 'vue'
import { doc, runTransaction, updateDoc } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { logTourEvent } from '@/lib/tourPoll'
import { useAuth } from '@/stores/auth'
import { useToast } from '@/stores/toast'
import { blankRun, datesText, hasRuns, MAX_TOUR_DAYS, nextRunId, planRuns, runDays, runShows, shortDate, sortedRuns, runsOverlap, type Tour, type TourRun } from '@/lib/tour'

const props = defineProps<{ tourId: string; tour: Tour; busy: boolean }>()
const emit = defineEmits<{ act: [done: string, work: () => Promise<unknown>] }>()

const auth = useAuth()
const toast = useToast()
const runs = computed(() => sortedRuns(props.tour))
const editing = ref('')
const draft = ref<TourRun>(blankRun('', '', ''))
const adding = ref({ leave: '', home: '' })
const picker = (e: Event) => (e.target as HTMLInputElement).showPicker?.()
const towns = (r: TourRun) => runShows(props.tour, r).map((d) => d.place).filter(Boolean).join(', ')
const tourRef = () => doc(db, 'tours', props.tourId)

function problem(next: TourRun[]) {
  if (runsOverlap(next)) return "Runs can't overlap. Each run must end on or after its start date."
  const plan = planRuns(next, props.tour.days)
  if (plan.days.length > MAX_TOUR_DAYS) return `A tour can have at most ${MAX_TOUR_DAYS} days away.`
  const kept = new Set(plan.days.map((d) => d.date))
  const stranded = props.tour.days.filter((d) => d.gig && !kept.has(d.date))
  if (stranded.length) return `Gigs on ${datesText(stranded.map((d) => d.date))}. Move or delete them first.`
  return ''
}

function save(next: TourRun[], done: string, what: string) {
  const bad = problem(next)
  if (bad) {
    toast.show(bad, 'error')
    return false
  }
  emit('act', done, async () => {
    await updateDoc(tourRef(), { ...planRuns(next, props.tour.days) })
    await logTourEvent(props.tourId, 'edit', what, auth.email)
    editing.value = ''
  })
  return true
}

function edit(r: TourRun) {
  draft.value = { ...r }
  editing.value = r.id
}

function saveRun() {
  const d = draft.value
  const was = runs.value.find((r) => r.id === d.id)
  if (!was) return
  const moved = was.leave !== d.leave || was.home !== d.home
  if (moved && was.committed) {
    toast.show('Reopen the lineup for this run before moving its dates.', 'error')
    return
  }
  const clean: TourRun = {
    ...was,
    leave: d.leave,
    home: d.home,
    version: moved ? was.version + 1 : was.version,
    driveOut: d.driveOut.trim().slice(0, 120),
    driveHome: d.driveHome.trim().slice(0, 120),
    hotels: Math.max(0, Math.round(Number(d.hotels) || 0)),
    pay: Math.max(0, Math.round((Number(d.pay) || 0) * 100) / 100),
    note: d.note.trim().slice(0, 300),
  }
  save(
    runs.value.map((r) => (r.id === d.id ? clean : r)),
    moved ? 'Saved. Everyone is asked about this run again.' : 'Saved.',
    moved ? `moved run ${shortDate(was.leave)}–${shortDate(was.home)} to ${shortDate(d.leave)}–${shortDate(d.home)}` : 'edited a run',
  )
}

function addRun() {
  const { leave, home } = adding.value
  const base = hasRuns(props.tour) ? runs.value : [{ ...blankRun('r1', props.tour.start, props.tour.end), pay: props.tour.perSinger }]
  if (save([...base, blankRun(nextRunId(base), leave, home || leave)], 'Run added.', `added a run on ${shortDate(leave)}`)) adding.value = { leave: '', home: '' }
}

function removeRun(r: TourRun) {
  if (runShows(props.tour, r).some((d) => d.gig)) {
    toast.show('This run has gigs. Move or delete them first.', 'error')
    return
  }
  if (!window.confirm(`Remove the run on ${shortDate(r.leave)}? Its days leave the tour and nobody's answer for it counts any more.`)) return
  save(
    runs.value.filter((x) => x.id !== r.id),
    'Run removed.',
    `removed the run on ${shortDate(r.leave)}`,
  )
}

function reopen(r: TourRun) {
  const dates = new Set(runDays(props.tour, r).map((d) => d.date))
  const linked = props.tour.days.filter((d) => d.gig && dates.has(d.date))
  emit('act', 'The lineup is open again.', async () => {
    await runTransaction(db, async (tx) => {
      const found = await Promise.all(linked.map((d) => tx.get(doc(db, 'gigs', d.gig!))))
      const lineup = Object.fromEntries(Object.entries(props.tour.lineup ?? {}).filter(([d]) => !dates.has(d)))
      tx.update(tourRef(), { runs: runs.value.map((x) => (x.id === r.id ? { ...x, committed: false } : x)), lineup })
      linked.forEach((d, i) => {
        if (found[i]?.exists()) tx.update(doc(db, 'gigs', d.gig!), { performers: [] })
      })
    })
    await logTourEvent(props.tourId, 'call', `reopened the run on ${shortDate(r.leave)}`, auth.email)
  })
}
</script>

<template>
  <div class="card editor">
    <h3>Runs</h3>
    <p class="muted small">
      {{ hasRuns(tour) ? 'Each run is one trip. Singers answer for a whole run. Moving a run asks everyone about that run again.' : tour.stage === 'planning' ? 'Going out more than once? Add a run, and singers answer again run by run.' : 'Reopen the tour before splitting it into runs.' }}
    </p>

    <ul v-if="hasRuns(tour)" class="runs">
      <li v-for="(r, i) in runs" :key="r.id">
        <div v-if="editing !== r.id" class="row">
          <span class="what">
            <strong>Run {{ i + 1 }} · {{ shortDate(r.leave) }} – {{ shortDate(r.home) }}</strong>
            <span class="muted small">{{ towns(r) || 'No towns yet' }}{{ r.committed ? ' · lineup set' : '' }}</span>
          </span>
          <button type="button" class="link" :disabled="busy" @click="edit(r)">Edit</button>
          <button v-if="r.committed" type="button" class="link" :disabled="busy" @click="reopen(r)">Reopen lineup</button>
        </div>
        <form v-else class="form" @submit.prevent="saveRun">
          <div class="pair">
            <label>Leave<input v-model="draft.leave" type="date" required @click="picker" /></label>
            <label>Back home<input v-model="draft.home" type="date" required :min="draft.leave || undefined" @click="picker" /></label>
          </div>
          <label>Drive out<input v-model="draft.driveOut" maxlength="120" placeholder="Edmonton → Biggar · 458 km · 6 h" /></label>
          <label>Drive home<input v-model="draft.driveHome" maxlength="120" placeholder="Wynyard → Edmonton · 711 km · 9 h" /></label>
          <div class="pair">
            <label>Hotel nights<input v-model="draft.hotels" type="number" min="0" step="1" inputmode="numeric" /></label>
            <label>Pay per singer<input v-model="draft.pay" type="number" min="0" step="any" inputmode="decimal" /></label>
          </div>
          <label>Note for singers<input v-model="draft.note" maxlength="300" placeholder="Leave Friday morning" /></label>
          <div class="row">
            <button type="submit" class="btn" :disabled="busy">Save</button>
            <button type="button" class="btn btn--ghost" @click="editing = ''">Cancel</button>
            <button v-if="runs.length > 1" type="button" class="link danger" :disabled="busy" @click="removeRun(r)">Remove run</button>
          </div>
        </form>
      </li>
    </ul>

    <form v-if="hasRuns(tour) || tour.stage === 'planning'" class="add" @submit.prevent="addRun">
      <div class="pair">
        <label>{{ hasRuns(tour) ? 'New run leaves' : 'Second run leaves' }}<input v-model="adding.leave" type="date" required @click="picker" /></label>
        <label>Back home<input v-model="adding.home" type="date" :min="adding.leave || undefined" @click="picker" /></label>
      </div>
      <button type="submit" class="btn btn--ghost" :disabled="busy || !adding.leave">Add a run</button>
    </form>
  </div>
</template>

<style scoped>
.editor {
  display: grid;
  gap: 12px;
}

.editor h3 {
  margin: 0;
  font-size: 1.05rem;
}

.small {
  margin: 0;
  font-size: 0.85rem;
}

.runs {
  display: grid;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.runs li {
  padding-bottom: 10px;
  border-bottom: 1px solid var(--color-border);
}

.row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.what {
  display: grid;
  gap: 2px;
  flex: 1 1 200px;
  min-width: 0;
}

.form,
.add {
  display: grid;
  gap: 10px;
}

.pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.pair input {
  min-width: 0;
  width: 100%;
}

.danger {
  color: var(--color-danger);
}
</style>
