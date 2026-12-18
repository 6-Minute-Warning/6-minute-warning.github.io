<script setup lang="ts">
import { computed } from 'vue'
import { runAnswer, type TourAnswer, type TourRun } from '@/lib/tour'

const props = defineProps<{ run: TourRun; n: number; shows: number; mine: TourAnswer | undefined; busy: boolean }>()
defineEmits<{ answer: [value: 'in' | 'no'] }>()

const said = computed(() => runAnswer(props.mine, props.run))
const plural = (n: number) => `${n} ${n === 1 ? 'show' : 'shows'}`
</script>

<template>
  <div class="runanswer" role="group" :aria-label="`Your answer for run ${n}`">
    <p v-if="run.committed" class="small">
      The lineup for run {{ n }} is set.
      <span class="chip" :class="said === 'in' ? 'chip--ok' : 'chip--bad'">{{ said === 'in' ? "You're in" : "You're not on it" }}</span>
    </p>
    <template v-else>
      <p class="small">
        Your answer for run {{ n }}, all {{ plural(shows) }}:
        <span class="chip" :class="said === 'in' ? 'chip--ok' : said === 'no' ? 'chip--bad' : 'chip--warn'">{{ said === 'in' ? "You're in" : said === 'no' ? "You can't" : 'Not answered yet' }}</span>
      </p>
      <div class="two">
        <button type="button" class="btn" :class="{ 'btn--ghost': said === 'no' }" :aria-pressed="said === 'in'" :disabled="busy" @click="$emit('answer', 'in')">In for run {{ n }}</button>
        <button type="button" class="btn" :class="said === 'no' ? 'btn--danger' : 'btn--ghost'" :aria-pressed="said === 'no'" :disabled="busy" @click="$emit('answer', 'no')">Can't do run {{ n }}</button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.runanswer {
  display: grid;
  gap: 10px;
  padding: 14px;
  border-radius: var(--radius);
  border: 1px solid var(--color-border);
}

.small {
  margin: 0;
  font-size: 0.9rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.two {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
</style>
