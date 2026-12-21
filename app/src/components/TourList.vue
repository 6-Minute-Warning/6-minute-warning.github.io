<script setup lang="ts">
import { computed } from 'vue'
import { orderBy, where } from 'firebase/firestore'
import DateBlock from '@/components/DateBlock.vue'
import TourRunRows from '@/components/TourRunRows.vue'
import { today, useCollection, usePeople } from '@/lib/db'
import { myPersonId } from '@/lib/poll'
import { useMyTourAnswers } from '@/lib/tourPoll'
import { useAuth } from '@/stores/auth'
import { hasRuns, sortedRuns, spanText, type Tour } from '@/lib/tour'

const { rows, error } = useCollection<Tour>('tours', where('end', '>=', today()), orderBy('end'))
const tours = computed(() => [...rows.value].sort((a, b) => a.start.localeCompare(b.start)))
const auth = useAuth()
const { people } = usePeople()
const me = computed(() => myPersonId(auth.access?.person, auth.email, people.value))
const mine = useMyTourAnswers(() => tours.value.filter(hasRuns).map((t) => t.id), () => me.value)
const stageText = { planning: 'Planning', committed: 'Committed', cancelled: 'Called off' } as const
const stageOf = (t: Tour) => (t.stage === 'planning' && hasRuns(t) && sortedRuns(t).every((r) => r.committed) ? 'committed' : t.stage)
</script>

<template>
  <section v-if="tours.length || error" class="tours">
    <h2 class="eyebrow">Tours</h2>
    <p v-if="error" class="error" role="alert">✕ {{ error }}</p>
    <ul class="list">
      <li v-for="t in tours" :key="t.id">
        <RouterLink :to="`/tours/${t.id}`" class="row">
          <DateBlock :date="t.start" />
          <span class="what">
            <strong>{{ t.name }}</strong>
            <span class="muted">{{ [spanText(t.start, t.end) + (t.rough ? ' (rough dates)' : ''), t.places].filter(Boolean).join(' · ') }}</span>
          </span>
          <span class="chip" :class="stageOf(t) === 'committed' ? 'chip--ok' : stageOf(t) === 'cancelled' ? 'chip--bad' : 'chip--warn'">{{ stageText[stageOf(t)] }}</span>
        </RouterLink>
        <TourRunRows v-if="hasRuns(t)" class="runrows" :tour="t" :mine="mine[t.id]" :me="me" :asked="!!t.call?.asked.includes(me) && t.stage === 'planning'" />
      </li>
    </ul>
  </section>
</template>

<style scoped>
.tours {
  display: grid;
  gap: 8px;
  margin: 16px 0 8px;
}

.list {
  list-style: none;
  margin: 0;
  padding: 0;
  border-top: 1px solid var(--color-border);
}

.row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 0;
  border-bottom: 1px solid var(--color-border);
  color: var(--color-text);
  text-decoration: none;
}

.row:hover strong {
  color: var(--color-accent-strong);
}

.what {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
}

.runrows {
  margin-left: 62px;
  padding-bottom: 8px;
}
</style>
