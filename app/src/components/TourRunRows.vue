<script setup lang="ts">
import { onRunLineup, runAnswer, runShows, runTowns, shortDate, sortedRuns, type Tour, type TourAnswer, type TourRun } from '@/lib/tour'

const props = defineProps<{ tour: Tour & { id: string }; mine?: TourAnswer | null; asked: boolean; me: string }>()

function when(r: TourRun) {
  const shows = runShows(props.tour, r)
  const first = shows[0]?.date ?? r.leave
  const last = shows[shows.length - 1]?.date ?? r.home
  return first === last ? shortDate(first) : `${shortDate(first)}–${first.slice(0, 7) === last.slice(0, 7) ? Number(last.slice(8)) : shortDate(last)}`
}

function chip(r: TourRun) {
  const a = runAnswer(props.mine ?? undefined, r)
  if (r.committed) return onRunLineup(props.tour, r, props.me) ? { text: "You're on it", cls: 'chip--ok' } : { text: "You're not on it", cls: '' }
  if (!props.asked) return null
  return a === 'in' ? { text: "You're in", cls: 'chip--ok' } : a === 'no' ? { text: "You can't", cls: 'chip--bad' } : { text: 'Not answered', cls: 'chip--warn' }
}
</script>

<template>
  <ul class="rows">
    <li v-for="(r, i) in sortedRuns(tour)" :key="r.id">
      <RouterLink class="row" :to="{ path: `/tours/${tour.id}`, query: { run: i + 1 } }">
        <span class="when"><strong>Run {{ i + 1 }}</strong> · {{ when(r) }}</span>
        <span class="muted towns">{{ runTowns(tour, r) }}</span>
        <span v-if="chip(r)" class="chip" :class="chip(r)!.cls">{{ chip(r)!.text }}</span>
      </RouterLink>
    </li>
  </ul>
</template>

<style scoped>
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

.when,
.towns {
  grid-column: 1;
}

.towns {
  font-size: 0.85rem;
}

.chip {
  grid-column: 2;
  grid-row: 1 / span 2;
}
</style>
