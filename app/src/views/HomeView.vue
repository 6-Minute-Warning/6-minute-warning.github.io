<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { orderBy, where } from 'firebase/firestore'
import AppHeader from '@/components/AppHeader.vue'
import DateBlock from '@/components/DateBlock.vue'
import FollowUps from '@/components/FollowUps.vue'
import GigFacts from '@/components/GigFacts.vue'
import InquiryCard from '@/components/InquiryCard.vue'
import PollCard from '@/components/PollCard.vue'
import InstallCard from '@/components/InstallCard.vue'
import PushPrompt from '@/components/PushPrompt.vue'
import RehearsalAsk from '@/components/RehearsalAsk.vue'
import RehearsalCard from '@/components/RehearsalCard.vue'
import RehearsalTodoRow from '@/components/RehearsalTodoRow.vue'
import RequestCard from '@/components/RequestCard.vue'
import TaskRow from '@/components/TaskRow.vue'
import TourPollCard from '@/components/TourPollCard.vue'
import TourRunsCard from '@/components/TourRunsCard.vue'
import type { Task } from '@/lib/directory'
import { day, today, useCollection, usePeople } from '@/lib/db'
import { outfitLabel, type Gig, type GigRow } from '@/lib/gigs'
import { byNewest, type Inquiry } from '@/lib/inquiries'
import { needsAnswer } from '@/lib/options'
import { myPersonId, useMyAnswers } from '@/lib/poll'
import { needsRehearsalAnswer } from '@/lib/rehearsals'
import { expectedAt, schedulerTodos, upcomingRehearsals, type Rehearsal } from '@/lib/schedule'
import { hasRuns, needsAnswer as tourNeedsAnswer, type Tour } from '@/lib/tour'
import { useMyTourAnswers } from '@/lib/tourPoll'
import { useAuth } from '@/stores/auth'

const auth = useAuth()
const now = today()
const { rows: gigs, error } = useCollection<Gig>('gigs', where('date', '>=', now), orderBy('date'))
const { people, seat, ready: peopleReady } = usePeople()
const me = computed(() => myPersonId(auth.access?.person, auth.email, people.value))
const nameOf = (id: string) => people.value.find((p) => p.id === id)?.name ?? id
const live = computed(() => gigs.value.filter((g) => g.stage !== 'cancelled'))
const polls = computed(() => live.value.filter((g) => g.call && !g.call.abandoned && g.call.asked.includes(me.value)))
const mine = useMyAnswers(() => polls.value.map((g) => g.id), () => me.value)
const { rows: tours } = useCollection<Tour>('tours', where('end', '>=', now))
const tourPolls = computed(() => tours.value.filter((t) => t.stage === 'planning' && t.call?.asked.includes(me.value)))
const myTours = useMyTourAnswers(() => tourPolls.value.map((t) => t.id), () => me.value)
const tourNeedsMe = computed(() => tourPolls.value.filter((t) => tourNeedsAnswer(myTours.value[t.id] ?? undefined, t)))
const loading = computed(() => !peopleReady.value || polls.value.some((g) => !(g.id in mine.value)) || tourPolls.value.some((t) => !(t.id in myTours.value)))
const needsMe = computed(() => polls.value.filter((g) => needsAnswer(g, mine.value[g.id])))
const booked = computed(() => live.value.filter((g) => g.performers?.includes(me.value) || (!!me.value && g.soundTech === me.value)))
const next = computed(() => booked.value[0] as GigRow | undefined)
const openTasks = auth.isManager ? useCollection<Task>('tasks', where('open', '==', true)).rows : computed(() => [] as (Task & { id: string })[])
const tasks = computed(() => openTasks.value.filter((t) => t.kind !== 'followup'))
const rehearsalAsks = computed(() => (auth.isDirector ? live.value.filter((g) => needsRehearsalAnswer(g, now)) : []))
const { rows: rehearsals, ready: rehearsalsReady } = useCollection<Rehearsal>('rehearsals', orderBy('date'))
const expected = (r: Rehearsal) => expectedAt(r, gigs.value, people.value)
const myRehearsals = computed(() => upcomingRehearsals(rehearsals.value, now).filter((r) => expected(r).includes(me.value)))
const nextRehearsal = computed(() => myRehearsals.value[0])
const rehearsalFirst = computed(() => !!nextRehearsal.value && (!next.value || nextRehearsal.value.date < next.value.date))
const shortDay = (date: string) => day(date, { weekday: 'short', month: 'short', day: 'numeric' })
const rehearsalTodos = computed(() => (auth.isScheduler && rehearsalsReady.value ? schedulerTodos(rehearsals.value, live.value, now, shortDay) : []))
const later = computed(() =>
  [
    ...booked.value.slice(1).map((g) => ({ key: g.id, date: g.date, to: `/gigs/${g.id}`, name: g.name, facts: [g.time, g.venue] })),
    ...myRehearsals.value.slice(1).map((r) => ({
      key: r.id,
      date: r.date,
      to: `/rehearsals#rehearsal-${r.id}`,
      name: r.gigs.length ? `Rehearsal: ${r.gigs.map((id) => gigs.value.find((g) => g.id === id)?.name).filter(Boolean).join(', ')}` : 'Rehearsal',
      facts: [[r.start, r.end].filter(Boolean).join(' – '), r.place],
    })),
  ]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 6),
)
const inquiries = auth.isManager ? useCollection<Inquiry>('inquiries', where('status', 'in', ['new', 'replied'])).rows : computed(() => [] as (Inquiry & { id: string })[])
const owedReplies = computed(() => byNewest(inquiries.value.filter((i) => i.status === 'new')))
const leads = computed(() => byNewest(inquiries.value.filter((i) => i.status === 'replied')))
const count = computed(() => needsMe.value.length + tourNeedsMe.value.length + tasks.value.length + rehearsalAsks.value.length + owedReplies.value.length + rehearsalTodos.value.length)
const requests = computed(() => tasks.value.filter((t) => t.kind === 'request'))
const chores = computed(() => tasks.value.filter((t) => t.kind !== 'request'))

function askedBy(g: { call?: { openedBy: string } }) {
  const email = g.call?.openedBy?.toLowerCase() ?? ''
  return people.value.find((p) => p.emails.some((e) => e.toLowerCase() === email))?.name.split(' ')[0] ?? 'the manager'
}

function ago(g: { call?: { openedAt: number } }) {
  const at = g.call?.openedAt ?? 0
  const days = Math.floor((Date.now() - at) / 86400000)
  return !at ? '' : days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
}
</script>

<template>
  <AppHeader />
  <main class="page home">
    <h1>Hi {{ auth.access?.name?.split(' ')[0] }}</h1>
    <p v-if="error" class="error" role="alert">✕ {{ error }}</p>
    <InstallCard />
    <PushPrompt :topics="auth.isManager ? ['inquiries', 'broadcast'] : ['broadcast']" :what="auth.isManager ? 'new booking inquiries and band announcements' : 'band announcements'" />

    <section class="block">
      <h2 class="eyebrow" :class="{ hot: count }">Needs you{{ count ? ` · ${count}` : '' }}</h2>
      <p v-if="loading" class="muted">Loading…</p>
      <template v-else>
        <InquiryCard v-for="i in owedReplies" :id="i.id" :key="i.id" :inquiry="i" />
        <template v-for="t in tourNeedsMe" :key="t.id">
          <TourRunsCard v-if="hasRuns(t)" :tour="t" :mine="myTours[t.id] ?? undefined" :me="me" :asked-by="askedBy(t)" :ago="ago(t)" />
          <TourPollCard v-else :tour="t" :me="me" :name-of="nameOf" :asked-by="askedBy(t)" :ago="ago(t)" />
        </template>
        <PollCard v-for="g in needsMe" :key="g.id" :gig="g" :all-gigs="gigs" :me="me" :name-of="nameOf" :seat="seat" :asked-by="askedBy(g)" :ago="ago(g)" />
        <RehearsalAsk v-for="g in rehearsalAsks" :key="`rehearsals-${g.id}`" :gig="g" :people="people" :today="now" />
        <RequestCard v-for="t in requests" :id="t.id" :key="t.id" :task="t" :all-gigs="gigs" />
        <ul v-if="chores.length || rehearsalTodos.length" class="tasks card">
          <RehearsalTodoRow v-for="t in rehearsalTodos" :key="t.key" :todo="t" :rehearsals="rehearsals" :gigs="gigs" :people="people" />
          <TaskRow v-for="t in chores" :id="t.id" :key="t.id" :task="t" />
        </ul>
        <p v-if="!count" class="clear">You're all caught up.</p>
      </template>
    </section>

    <FollowUps v-if="auth.isManager" />

    <section v-if="leads.length" class="block">
      <h2 class="eyebrow">Leads · waiting on them</h2>
      <InquiryCard v-for="i in leads" :id="i.id" :key="i.id" :inquiry="i" />
    </section>

    <section v-if="nextRehearsal && rehearsalFirst" class="block">
      <h2 class="eyebrow">Next rehearsal</h2>
      <RehearsalCard :key="nextRehearsal.id" :rehearsal="nextRehearsal" :gigs="gigs" :expected="expected(nextRehearsal)" :me="me" :name-of="nameOf" />
    </section>

    <section v-if="next" class="block">
      <h2 class="eyebrow">Next gig</h2>
      <RouterLink :to="`/gigs/${next.id}`" class="next">
        <div class="head">
          <DateBlock :date="next.date" />
          <h3>{{ next.name }}</h3>
        </div>
        <div class="body">
          <GigFacts :gig="next" />
          <p class="outfit"><span class="label">Outfit</span> {{ outfitLabel(next.outfit) }}</p>
          <p class="lineup muted">With {{ next.performers.filter((p) => p !== me).map((p) => nameOf(p).split(' ')[0]).join(', ') || 'nobody yet' }}</p>
          <p class="lineup" :class="next.soundTech ? 'muted' : 'gap'">{{ next.soundTech === me ? "You're on sound" : next.soundTech ? `Sound: ${nameOf(next.soundTech).split(' ')[0]}` : 'Sound: nobody yet' }}</p>
        </div>
      </RouterLink>
    </section>

    <section v-if="nextRehearsal && !rehearsalFirst" class="block">
      <h2 class="eyebrow">Next rehearsal</h2>
      <RehearsalCard :key="nextRehearsal.id" :rehearsal="nextRehearsal" :gigs="gigs" :expected="expected(nextRehearsal)" :me="me" :name-of="nameOf" />
    </section>

    <section v-if="later.length" class="block">
      <h2 class="eyebrow">Coming up</h2>
      <ul class="list">
        <li v-for="g in later" :key="g.key">
          <RouterLink :to="g.to" class="row">
            <DateBlock :date="g.date" />
            <span class="what">
              <strong>{{ g.name }}</strong>
              <span class="muted">{{ g.facts.filter(Boolean).join(' · ') }}</span>
            </span>
          </RouterLink>
        </li>
      </ul>
    </section>

    <p v-if="!loading && !next && !needsMe.length && !tourNeedsMe.length" class="muted">
      No gigs on your calendar yet. See every booking under <RouterLink to="/gigs">Gigs</RouterLink>.
    </p>
  </main>
</template>

<style scoped>
.home {
  max-width: 760px;
  display: grid;
  gap: 28px;
}

.home h1 {
  margin: 0;
}

.block {
  display: grid;
  gap: 12px;
}

.eyebrow.hot {
  color: var(--color-warning);
}

.clear {
  margin: 0;
  padding: 18px;
  border: 1px dashed var(--color-border);
  border-radius: var(--radius);
  color: var(--color-text-muted);
}

.tasks {
  list-style: none;
  margin: 0;
  padding: 4px 18px;
}

.next {
  display: grid;
  gap: 16px;
  padding: 18px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  color: var(--color-text);
  text-decoration: none;
  transition: border-color 0.15s;
}

.next:hover {
  border-color: var(--color-accent);
  color: var(--color-text);
}

.head {
  display: flex;
  align-items: center;
  gap: 14px;
}

.head h3 {
  margin: 0;
  font-size: 1.25rem;
}

.body {
  display: grid;
  gap: 10px;
  min-width: 0;
  flex: 1;
}


.outfit,
.lineup {
  margin: 0;
}

.gap {
  color: var(--color-warning);
}

.label {
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--color-text-muted);
  margin-right: 8px;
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
  gap: 2px;
  min-width: 0;
}
</style>
