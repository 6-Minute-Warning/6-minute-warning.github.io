<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { doc, onSnapshot } from 'firebase/firestore'
import RunAnswer from '@/components/RunAnswer.vue'
import { db } from '@/lib/firebase'
import { dayText, hasRuns, runNumber, runOf, runShows, runTowns, type Tour, type TourRun } from '@/lib/tour'
import { useTourAnswers } from '@/lib/tourPoll'
import { useAuth } from '@/stores/auth'
import { useToast } from '@/stores/toast'

const props = defineProps<{ tourId: string; date: string; me: string; nameOf: (id: string) => string }>()

const auth = useAuth()
const toast = useToast()
const tour = ref<Tour | null>(null)
const busy = ref(false)
const stop = onSnapshot(
  doc(db, 'tours', props.tourId),
  (snap) => (tour.value = snap.exists() ? (snap.data() as Tour) : null),
  () => (tour.value = null),
)
onUnmounted(stop)

const { answers, answerRun } = useTourAnswers(props.tourId, tour, () => auth.email, props.nameOf)
const run = computed(() => (tour.value && hasRuns(tour.value) ? runOf(tour.value, props.date) : undefined))
const n = computed(() => (tour.value && run.value ? runNumber(tour.value, run.value) : 0))
const shows = computed(() => (tour.value && run.value ? runShows(tour.value, run.value) : []))
const asked = computed(() => !!tour.value?.call?.asked.includes(props.me) && tour.value.stage === 'planning')


async function answer(r: TourRun, value: 'in' | 'no') {
  busy.value = true
  await toast.run(value === 'in' ? `You're in for run ${n.value}.` : 'Got it. The band will look for a sub.', () => answerRun(props.me, r, value))
  busy.value = false
}
</script>

<template>
  <template v-if="tour && run">
    <RouterLink :to="{ path: `/tours/${tourId}`, query: { run: n } }" class="back">Part of {{ tour.name }}, run {{ n }} →</RouterLink>
    <p class="muted small travel">
      Run {{ n }}: away {{ dayText(run.leave) }} – {{ dayText(run.home) }}<template v-if="run.driveOut"><br />↗ {{ run.driveOut }}</template><template v-if="run.driveHome"><br />↘ {{ run.driveHome }}</template>
    </p>
    <section v-if="asked" class="card whole">
      <h2>You answer for the whole run</h2>
      <p class="muted small">Run {{ n }} is {{ runTowns(tour, run) }}. The band books it as one trip, so you're in for all {{ shows.length }} shows or none.</p>
      <RunAnswer :run="run" :n="n" :shows="shows.length" :mine="answers[me]" :busy="busy" @answer="(v) => answer(run!, v)" />
    </section>
  </template>
  <RouterLink v-else :to="`/tours/${tourId}`" class="back">Part of a tour. The lineup is set there →</RouterLink>
</template>

<style scoped>
.whole {
  display: grid;
  gap: 12px;
}

.whole h2 {
  margin: 0;
  font-size: 1.05rem;
}

.small {
  margin: 0;
  font-size: 0.9rem;
}

.back {
  justify-self: start;
  font-weight: 600;
  text-decoration: none;
}
</style>
