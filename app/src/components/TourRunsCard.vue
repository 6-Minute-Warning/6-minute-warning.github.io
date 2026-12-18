<script setup lang="ts">
import { computed } from 'vue'
import TourRunRows from '@/components/TourRunRows.vue'
import { openRuns, runAnswer, runPayText, sortedRuns, type Tour, type TourAnswer } from '@/lib/tour'

const props = defineProps<{ tour: Tour & { id: string }; mine: TourAnswer | undefined; askedBy: string; ago: string }>()

const runs = computed(() => sortedRuns(props.tour))
const open = computed(() => openRuns(props.mine, props.tour))
const answered = computed(() => runs.value.filter((r) => runAnswer(props.mine, r) !== null).length)
const next = computed(() => (open.value[0] ? runs.value.indexOf(open.value[0]) + 1 : 0))
const pay = computed(() => runPayText(props.mine, props.tour))
</script>

<template>
  <article class="card runscard">
    <p class="eyebrow">Tour · asked by {{ askedBy }} {{ ago }}</p>
    <h3><RouterLink :to="`/tours/${tour.id}`" class="plain">{{ tour.name }}</RouterLink></h3>
    <p class="small">
      You've answered <strong>{{ answered }} of {{ runs.length }} runs</strong>. <template v-if="pay">{{ pay }}</template>
    </p>
    <RouterLink v-if="next" class="btn" :to="{ path: `/tours/${tour.id}`, query: { run: next } }">Answer run {{ next }}</RouterLink>
    <TourRunRows :tour="tour" :mine="mine" asked />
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
</style>
