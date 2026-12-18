<script setup lang="ts">
import { computed } from 'vue'
import { openRuns, runAnswer, runPayText, runShows, runTowns, shortDate, sortedRuns, type Tour, type TourAnswer, type TourRun } from '@/lib/tour'

const props = defineProps<{ tour: Tour & { id: string }; mine: TourAnswer | undefined; askedBy: string; ago: string }>()

const runs = computed(() => sortedRuns(props.tour))
const open = computed(() => openRuns(props.mine, props.tour))
const answered = computed(() => runs.value.filter((r) => runAnswer(props.mine, r) !== null).length)
const next = computed(() => (open.value[0] ? runs.value.indexOf(open.value[0]) + 1 : 0))
const pay = computed(() => runPayText(props.mine, props.tour))

function when(r: TourRun) {
  const shows = runShows(props.tour, r)
  const first = shows[0]?.date ?? r.leave
  const last = shows[shows.length - 1]?.date ?? r.home
  return first === last ? shortDate(first) : `${shortDate(first)}–${first.slice(0, 7) === last.slice(0, 7) ? Number(last.slice(8)) : shortDate(last)}`
}

function chip(r: TourRun) {
  if (r.committed) return runAnswer(props.mine, r) === 'in' ? { text: "You're on it", cls: 'chip--ok' } : { text: 'Lineup set', cls: '' }
  const a = runAnswer(props.mine, r)
  return a === 'in' ? { text: "You're in", cls: 'chip--ok' } : a === 'no' ? { text: "You can't", cls: 'chip--bad' } : { text: 'To answer', cls: 'chip--warn' }
}
</script>

<template>
  <article class="card runscard">
    <p class="eyebrow">Tour · asked by {{ askedBy }} {{ ago }}</p>
    <h3><RouterLink :to="`/tours/${tour.id}`" class="plain">{{ tour.name }}</RouterLink></h3>
    <p class="small">
      You've answered <strong>{{ answered }} of {{ runs.length }} runs</strong>. <template v-if="pay">{{ pay }}</template>
    </p>
    <RouterLink v-if="next" class="btn" :to="{ path: `/tours/${tour.id}`, query: { run: next } }">Answer run {{ next }}</RouterLink>
    <ul class="rows">
      <li v-for="(r, i) in runs" :key="r.id">
        <RouterLink class="row" :to="{ path: `/tours/${tour.id}`, query: { run: i + 1 } }">
          <span class="when"><strong>Run {{ i + 1 }}</strong> · {{ when(r) }}</span>
          <span class="muted towns">{{ runTowns(tour, r) }}</span>
          <span class="chip" :class="chip(r).cls">{{ chip(r).text }}</span>
        </RouterLink>
      </li>
    </ul>
  </article>
</template>

<style scoped>
.runscard {
  display: grid;
  gap: 12px;
}

.runscard h3 {
  margin: 0;
  font-size: 1.15rem;
}

.plain {
  color: inherit;
  text-decoration: none;
}

.small {
  margin: 0;
  font-size: 0.9rem;
}

.btn {
  justify-self: start;
  text-decoration: none;
}

.rows {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 2px 8px;
  min-height: 44px;
  padding: 8px 0;
  border-top: 1px solid var(--color-border);
  color: inherit;
  text-decoration: none;
}

.when {
  grid-column: 1;
}

.towns {
  grid-column: 1;
  font-size: 0.85rem;
}

.chip {
  grid-column: 2;
  grid-row: 1 / span 2;
}
</style>
