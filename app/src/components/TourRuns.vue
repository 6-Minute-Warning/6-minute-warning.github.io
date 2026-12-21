<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import DateBlock from '@/components/DateBlock.vue'
import RunAnswer from '@/components/RunAnswer.vue'
import { LINEUP_SIZE } from '@/lib/call'
import { money } from '@/lib/db'
import type { GigRow } from '@/lib/gigs'
import { coverage, dayText, onRunLineup, openRuns, runAnswer, runDays, runList, runNumbers, runPayText, runShows, runTowns, shortDate, sortedRuns, type Tour, type TourAnswer, type TourRun } from '@/lib/tour'

const props = defineProps<{
  tour: Tour
  answers: Record<string, TourAnswer>
  me: string
  canAnswer: boolean
  gigs: Map<string, GigRow>
  busy: boolean
  isManager: boolean
  people: { id: string; name: string; sub: boolean }[]
}>()
const emit = defineEmits<{ answer: [person: string, run: TourRun, value: 'in' | 'no' | null]; commit: [run: TourRun] }>()

const route = useRoute()
const runs = computed(() => sortedRuns(props.tour))
const mine = computed(() => props.answers[props.me])
const open = computed(() => openRuns(mine.value, props.tour))
const answered = computed(() => runs.value.length - open.value.length)
const n = computed(() => {
  const asked = Number(route.query.run)
  if (Number.isInteger(asked) && asked >= 1 && asked <= runs.value.length) return asked
  const first = open.value[0]
  return first ? runs.value.indexOf(first) + 1 : 1
})
const run = computed(() => runs.value[n.value - 1]!)
const shows = computed(() => runShows(props.tour, run.value))
const cover = computed(() => new Map(coverage(props.tour, props.answers).map((d) => [d.date, d])))
const full = computed(() => shows.value.length > 0 && shows.value.every((d) => !cover.value.get(d.date)?.short))

const card = ref<HTMLElement | null>(null)
const toRun = () => nextTick(() => card.value?.scrollIntoView({ block: 'start' }))
onMounted(() => route.query.run && toRun())
watch(() => route.query.run, (v) => v && toRun())

const towns = (r: TourRun) => runTowns(props.tour, r) || 'No towns yet'
const nights = (k: number) => `${k} hotel ${k === 1 ? 'night' : 'nights'}`
const word = (r: TourRun) => {
  const a = runAnswer(mine.value, r)
  return r.committed ? 'lineup set' : a === 'in' ? "you're in" : a === 'no' ? "you can't" : 'not answered'
}

const summary = computed(() => {
  const no = runs.value.filter((r) => runAnswer(mine.value, r) === 'no')
  const yes = runNumbers(mine.value, props.tour, 'in')
  const parts = [
    no.length ? `You can't do ${no.map((r) => `run ${runs.value.indexOf(r) + 1} (${towns(r)})`).join(', ')}.` : '',
    yes.length ? `You're in for ${runList(yes)}.` : '',
  ].filter(Boolean)
  return parts.join(' ') || "You haven't answered any runs yet."
})
const pay = computed(() => runPayText(mine.value, props.tour))

function gigOf(date: string) {
  const id = props.tour.days.find((d) => d.date === date)?.gig
  return id ? props.gigs.get(id) : undefined
}
</script>

<template>
  <section class="runs">
    <p v-if="canAnswer" class="muted small">{{ summary }} <template v-if="pay">{{ pay }}</template></p>

    <div class="picker">
      <label for="run-pick">Run <span v-if="canAnswer" class="muted small">· {{ answered }} of {{ runs.length }} answered</span></label>
      <select id="run-pick" :value="n" @change="$router.replace({ query: { run: ($event.target as HTMLSelectElement).value } })">
        <option v-for="(r, i) in runs" :key="r.id" :value="i + 1">Run {{ i + 1 }} · {{ shortDate(runShows(tour, r)[0]?.date ?? r.leave) }} · {{ towns(r) }}{{ canAnswer || r.committed ? ` · ${word(r)}` : '' }}</option>
      </select>
    </div>

    <article ref="card" class="card run">
      <header class="head">
        <h2>{{ shows.length > 1 ? `${dayText(shows[0]!.date)} – ${dayText(shows[shows.length - 1]!.date)}` : shows.length ? dayText(shows[0]!.date) : `Run ${n}` }}</h2>
        <span class="muted small">
          Away {{ dayText(run.leave) }} – {{ dayText(run.home) }} · {{ runDays(tour, run).length }} days<template v-if="run.hotels"> · {{ nights(run.hotels) }}</template><template v-if="run.pay"> · you earn {{ money(Math.round(run.pay)) }}</template>
        </span>
        <span v-if="run.driveOut" class="muted small">Drive out: {{ run.driveOut }}</span>
      </header>

      <ul class="shows">
        <li v-for="d in shows" :key="d.date" class="show">
          <DateBlock :date="d.date" />
          <span class="what">
            <RouterLink v-if="d.gig" :to="`/gigs/${d.gig}`" class="plain">
              <strong>{{ d.place || 'Show' }}<template v-if="gigOf(d.date)?.time"> · {{ gigOf(d.date)?.time }}</template></strong>
            </RouterLink>
            <strong v-else>{{ d.place || 'Show' }}</strong>
            <span class="muted small">
              <template v-if="gigOf(d.date)?.venue || gigOf(d.date)?.contact?.name">{{ gigOf(d.date)?.venue || gigOf(d.date)?.contact?.name }} · </template>{{ Math.min(cover.get(d.date)?.in.length ?? 0, LINEUP_SIZE) }}/{{ LINEUP_SIZE }} in
            </span>
          </span>
        </li>
        <li v-if="!shows.length" class="muted small">No show days marked on this run yet.</li>
      </ul>

      <RunAnswer v-if="canAnswer" :run="run" :n="n" :shows="shows.length" :mine="mine" :busy="busy" :on-lineup="onRunLineup(tour, run, me)" @answer="(v) => emit('answer', me, run, v)" />

      <p v-if="run.driveHome" class="muted small">Drive home: {{ run.driveHome }}</p>
      <p v-if="run.note" class="note">{{ run.note }}</p>
    </article>

    <nav class="pager" aria-label="Runs">
      <RouterLink v-if="n > 1" class="btn btn--ghost" :to="{ query: { run: n - 1 } }">← Run {{ n - 1 }}</RouterLink>
      <span v-else></span>
      <RouterLink v-if="n < runs.length" class="btn btn--ghost" :to="{ query: { run: n + 1 } }">Run {{ n + 1 }} →</RouterLink>
    </nav>

    <details v-if="isManager && tour.call" class="card everyone">
      <summary>Answers for run {{ n }}</summary>
      <p class="muted small">Record an answer someone gave in WhatsApp or by phone.</p>
      <ul class="answers">
        <li v-for="p in people" :key="p.id">
          <span class="who">{{ p.name }}<span v-if="p.sub" class="muted"> · sub</span></span>
          <span class="chip" :class="runAnswer(answers[p.id], run) === 'in' ? 'chip--ok' : runAnswer(answers[p.id], run) === 'no' ? 'chip--bad' : ''">
            {{ runAnswer(answers[p.id], run) === 'in' ? 'In' : runAnswer(answers[p.id], run) === 'no' ? "Can't" : 'Waiting' }}
          </span>
          <span v-if="!run.committed" class="record">
            <button type="button" class="mini" :aria-label="`${p.name} is in for run ${n}`" :aria-pressed="runAnswer(answers[p.id], run) === 'in'" :disabled="busy" @click="emit('answer', p.id, run, 'in')">In</button>
            <button type="button" class="mini" :aria-label="`${p.name} can't do run ${n}`" :aria-pressed="runAnswer(answers[p.id], run) === 'no'" :disabled="busy" @click="emit('answer', p.id, run, 'no')">Can't</button>
            <button v-if="runAnswer(answers[p.id], run)" type="button" class="link" :disabled="busy" @click="emit('answer', p.id, run, null)">Clear</button>
          </span>
        </li>
      </ul>
      <div v-if="!run.committed" class="commit">
        <button type="button" class="btn" :disabled="busy || !full" @click="emit('commit', run)">Set the lineup for run {{ n }}</button>
        <span v-if="!full" class="muted small">Each show needs {{ LINEUP_SIZE }} singers in before you can set the lineup.</span>
      </div>
    </details>
  </section>
</template>

<style scoped>
.runs {
  display: grid;
  gap: 14px;
  min-width: 0;
}

.small {
  margin: 0;
  font-size: 0.85rem;
}

.picker {
  display: grid;
  gap: 6px;
}

.picker label {
  font-weight: 700;
}

.picker select {
  min-height: 44px;
  width: 100%;
}

.run {
  scroll-margin-top: 12px;
  display: grid;
  gap: 14px;
  min-width: 0;
}

.head {
  display: grid;
  gap: 4px;
}

.head h2 {
  margin: 0;
  font-size: 1.15rem;
}

.shows {
  display: grid;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.show {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.what {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.plain {
  color: inherit;
  text-decoration: none;
}

.note {
  margin: 0;
  font-size: 0.9rem;
}

.pager {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}

.pager .btn {
  text-decoration: none;
}

.everyone summary {
  cursor: pointer;
  font-weight: 700;
  min-height: 32px;
}

.answers {
  list-style: none;
  margin: 0;
  padding: 0;
}

.answers li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 10px 0;
  border-bottom: 1px solid var(--color-border);
}

.who {
  flex: 1 1 140px;
  font-weight: 600;
}

.record {
  display: flex;
  align-items: center;
  gap: 6px;
}

.commit {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
</style>
