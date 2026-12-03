<template>
  <TpLayout>
    <!-- ===== Encabezado ===== -->
    <div class="flex flex-wrap items-center gap-3">
      <div class="min-w-0 flex-[1_1_220px]">
        <h1 :class="pageTitle">Viajes y eventos</h1>
        <p class="mt-0.5 text-[13px]/[18px] text-ink-muted lg:text-sm">
          {{ tab === 'events' ? 'Cuánto gastaste en cada lugar o plan, sin importar la categoría.' : 'Lo que te deben por préstamos y gastos compartidos.' }}
        </p>
      </div>
      <button type="button" :class="[iconBtn, 'border-primary bg-primary text-white lg:hidden']" :aria-label="primaryLabel" @click="primaryAction">
        <Plus :stroke-width="1.75" aria-hidden="true" />
      </button>
      <div class="hidden lg:block">
        <TpButton @click="primaryAction">
          <Plus :stroke-width="1.75" aria-hidden="true" />
          {{ primaryLabel }}
        </TpButton>
      </div>
    </div>

    <div class="grid auto-cols-fr grid-flow-col gap-1 rounded-full bg-surface-200 p-1 sm:max-w-md" role="tablist" aria-label="Sección">
      <button
        v-for="t in tabs"
        :key="t.value"
        type="button"
        role="tab"
        :aria-selected="tab === t.value"
        class="min-h-10 cursor-pointer rounded-full text-sm font-medium transition-colors"
        :class="tab === t.value ? 'bg-ink text-on-inverse' : 'text-ink-muted hover:text-ink'"
        @click="tab = t.value"
      >
        {{ t.label }}
      </button>
    </div>

    <!-- ===================== Me deben ===================== -->
    <template v-if="tab === 'people'">
      <div v-if="!store.loaded.transactions || !store.loaded.people" class="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-[repeat(auto-fill,minmax(280px,1fr))]" aria-busy="true" aria-label="Cargando">
        <TpSkeleton v-for="n in 3" :key="n" class="block h-[132px] rounded-card" />
      </div>

      <div v-else-if="!store.people.length" class="flex flex-col items-center gap-3 rounded-card border border-line bg-surface-100 px-6 py-10 text-center">
        <span class="grid size-14 place-items-center rounded-full bg-primary-soft text-accent-light [&_svg]:size-6">
          <HandCoins :stroke-width="1.75" aria-hidden="true" />
        </span>
        <strong class="text-base font-semibold">¿Le prestaste plata a alguien?</strong>
        <p class="m-0 max-w-sm text-[13px]/[19px] text-ink-muted">
          Agrega a la persona (ej: "Alex") y regístrale lo que le prestas. Ves cuánto le has prestado, cuánto te debe y, cuando te pague todo, queda como pagado.
        </p>
        <TpButton @click="primaryAction">
          <Plus :stroke-width="1.75" aria-hidden="true" />
          Agregar persona
        </TpButton>
      </div>

      <template v-else>
        <div class="flex items-baseline justify-between gap-3 rounded-card border border-line bg-surface-100 px-4 py-3.5">
          <span class="text-sm text-ink-muted">En total te deben</span>
          <strong class="text-[22px]/7 font-semibold tabular-nums">{{ money(store.totalOwedToMe) }}</strong>
        </div>
        <section v-for="group in peopleGroups" :key="group.title" class="flex flex-col gap-3" :aria-label="group.title">
          <h2 class="m-0 text-sm font-semibold text-ink-muted">{{ group.title }}</h2>
          <div class="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-[repeat(auto-fill,minmax(300px,1fr))]">
            <button
              v-for="p in group.items"
              :key="p.key"
              type="button"
              class="flex cursor-pointer flex-col gap-3 rounded-card border border-line bg-surface-100 p-4 text-left transition-colors hover:border-primary"
              @click="personKey = p.key"
            >
              <span class="flex items-center gap-3">
                <span class="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-semibold text-accent-light">{{ initials(p.name) }}</span>
                <span class="flex min-w-0 flex-1 flex-col">
                  <strong class="truncate text-[15px]/5 font-semibold">{{ p.name }}</strong>
                  <small class="truncate text-xs text-ink-faint">{{ personMeta(p) }}</small>
                </span>
                <span class="rounded-chip px-2.5 py-1 text-[11px] font-semibold" :class="statusOf(p).class">{{ statusOf(p).label }}</span>
              </span>
              <span v-if="totalOf(p)" class="flex items-end justify-between gap-3">
                <span class="flex flex-col">
                  <span class="text-xs text-ink-faint">{{ p.owed > 0 ? 'Te debe' : 'Te debía' }}</span>
                  <strong class="text-[22px]/7 font-semibold tabular-nums">{{ money(p.owed > 0 ? p.owed : totalOf(p)) }}</strong>
                </span>
                <span class="text-right text-xs text-ink-faint">Le prestaste {{ money(totalOf(p)) }}<br />Te pagó {{ money(p.paid) }}</span>
              </span>
              <span v-if="totalOf(p)" class="h-1.5 overflow-hidden rounded-full bg-surface-300">
                <span class="block h-full rounded-full" :class="p.owed > 0 ? 'bg-primary' : 'bg-success'" :style="{ width: `${paidPct(p)}%` }" />
              </span>
            </button>
          </div>
        </section>
      </template>
    </template>

    <!-- ===================== Viajes y eventos ===================== -->
    <!-- Cargando -->
    <div v-else-if="!ready" class="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-[repeat(auto-fill,minmax(300px,1fr))]" aria-busy="true" aria-label="Cargando">
      <TpSkeleton v-for="n in 3" :key="n" class="block h-[132px] rounded-card" />
    </div>

    <!-- Sin eventos -->
    <div v-else-if="!store.events.length" class="flex flex-col items-center gap-3 rounded-card border border-line bg-surface-100 px-6 py-10 text-center">
      <span class="grid size-14 place-items-center rounded-full bg-primary-soft text-accent-light [&_svg]:size-6">
        <MapPin :stroke-width="1.75" aria-hidden="true" />
      </span>
      <strong class="text-base font-semibold">¿Vas de viaje o tienes un plan?</strong>
      <p class="m-0 max-w-sm text-[13px]/[19px] text-ink-muted">
        Crea uno (ej: "Bogotá") y los gastos que registres esos días quedan ahí. Así sabes cuánto te costó, aparte de tus categorías.
      </p>
      <TpButton @click="form = { event: undefined }">
        <Plus :stroke-width="1.75" aria-hidden="true" />
        Crear el primero
      </TpButton>
    </div>

    <template v-else>
      <section v-for="group in groups" :key="group.title" class="flex flex-col gap-3" :aria-label="group.title">
        <h2 class="m-0 text-sm font-semibold text-ink-muted">{{ group.title }}</h2>
        <div class="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-[repeat(auto-fill,minmax(300px,1fr))]">
          <button
            v-for="card in group.items"
            :key="card.event.id"
            type="button"
            class="flex cursor-pointer flex-col gap-3 rounded-card border border-line bg-surface-100 p-4 text-left transition-colors hover:border-primary"
            @click="detailId = card.event.id"
          >
            <span class="flex items-center gap-3">
              <span class="grid size-10 shrink-0 place-items-center rounded-tile [&_svg]:size-5" :style="{ background: `${card.event.color}26`, color: card.event.color }">
                <component :is="eventIcon(card.event.icon)" :stroke-width="1.75" aria-hidden="true" />
              </span>
              <span class="flex min-w-0 flex-1 flex-col">
                <strong class="truncate text-[15px]/5 font-semibold">{{ card.event.name }}</strong>
                <small class="truncate text-xs text-ink-faint">{{ card.range }}</small>
              </span>
              <span v-if="card.ongoing" class="rounded-chip bg-primary-soft px-2.5 py-1 text-[11px] font-semibold text-accent-light">En curso</span>
            </span>
            <span class="flex items-end justify-between gap-3">
              <span class="flex flex-col">
                <span class="text-xs text-ink-faint">Gastaste</span>
                <strong class="text-[22px]/7 font-semibold tabular-nums">{{ money(card.total) }}</strong>
              </span>
              <span class="text-right text-xs text-ink-faint">
                {{ card.count }} {{ card.count === 1 ? 'gasto' : 'gastos' }}<template v-if="card.perDay"><br />{{ money(card.perDay) }} por día</template>
              </span>
            </span>
            <span v-if="card.event.budget" class="h-1.5 overflow-hidden rounded-full bg-surface-300">
              <span class="block h-full rounded-full" :class="card.over ? 'bg-warning' : 'bg-primary'" :style="{ width: `${card.pct}%` }" />
            </span>
          </button>
        </div>
      </section>
    </template>
  </TpLayout>

  <EventDetail
    v-if="detailEvent"
    :key="detailEvent.id"
    :event="detailEvent"
    @close="detailId = null"
    @edit="ev => { detailId = null; form = { event: ev } }"
    @open-tx="tx => (txDetail = tx)"
  />
  <EventForm v-if="form" :event="form.event" @close="form = null" @saved="id => { if (!form?.event) detailId = id }" />
  <TxDetail
    v-if="txDetail"
    :tx="txDetail"
    @close="txDetail = null"
    @edit="tx => { txDetail = null; txForm = { transaction: tx } }"
    @duplicate="prefill => { txDetail = null; txForm = { prefill } }"
  />
  <TxForm v-if="txForm" :transaction="txForm.transaction" :prefill="txForm.prefill" :title="txForm.title" @close="txForm = null" />

  <!-- Detalle de una persona: cuánto debe y su historial -->
  <TpSheet v-if="person && !personForm" :title="person.name" @close="personKey = null">
    <div class="flex flex-col items-center gap-2 pt-1 text-center">
      <span class="grid size-14 place-items-center rounded-full bg-primary-soft text-lg font-semibold text-accent-light">{{ initials(person.name) }}</span>
      <span class="text-sm text-ink-muted">{{ person.owed > 0 ? 'Te debe' : person.owed < 0 ? 'Le debes' : totalOf(person) ? 'Deuda pagada' : 'Aún no le has prestado' }}</span>
      <span class="text-[40px]/[46px] font-semibold tracking-[-1px] tabular-nums" :class="{ 'text-success': person.owed <= 0 && totalOf(person) }">
        {{ money(person.owed > 0 || person.owed < 0 ? Math.abs(person.owed) : totalOf(person)) }}
      </span>
      <span class="rounded-chip px-3 py-[5px] text-xs font-semibold" :class="statusOf(person).class">{{ statusOf(person).label }}</span>
    </div>
    <div v-if="totalOf(person)" class="flex flex-col gap-1.5">
      <span class="h-2 overflow-hidden rounded-full bg-surface-300">
        <span class="block h-full rounded-full" :class="person.owed > 0 ? 'bg-primary' : 'bg-success'" :style="{ width: `${paidPct(person)}%` }" />
      </span>
      <span class="text-center text-xs text-ink-faint">Te ha pagado el {{ paidPct(person) }} %</span>
    </div>
    <div class="grid grid-cols-3 gap-2">
      <div v-for="stat in personStats" :key="stat.label" class="flex flex-col gap-0.5 rounded-tile bg-surface-200 px-3 py-2.5">
        <span class="text-[11px]/[14px] text-ink-faint">{{ stat.label }}</span>
        <strong class="text-sm font-semibold tabular-nums">{{ stat.value }}</strong>
      </div>
    </div>
    <div class="flex flex-col gap-2">
      <span class="text-sm font-semibold">Historial</span>
      <p v-if="!person.entries.length" class="m-0 rounded-tile bg-surface-200 p-4 text-center text-[13px]/[19px] text-ink-faint">
        Aún no hay préstamos. Toca "Prestarle" para registrar el primero.
      </p>
      <button
        v-for="(e, i) in person.entries"
        :key="e.tx.id + i"
        type="button"
        class="flex w-full cursor-pointer items-center gap-3 rounded-tile bg-surface-200 px-4 py-2.5 text-left transition-colors hover:bg-surface-300"
        @click="txDetail = e.tx"
      >
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="truncate text-sm font-semibold">{{ entryTitle(e) }}</span>
          <span class="text-xs text-ink-faint">{{ shortDate(parseISO(e.tx.date)) }} · {{ entryKind[e.kind] }}</span>
        </span>
        <span class="text-sm font-semibold whitespace-nowrap tabular-nums" :class="{ 'text-success': e.kind === 'paid' }">
          {{ e.kind === 'paid' ? '−' : '+' }}{{ money(e.amount) }}
        </span>
      </button>
    </div>
    <div class="flex flex-wrap justify-center gap-4 text-[13px] font-medium">
      <button type="button" class="cursor-pointer text-accent-light hover:underline" @click="openPersonForm(person)">Cambiar nombre</button>
      <button v-if="!person.entries.length" type="button" class="cursor-pointer text-danger hover:underline" @click="removePerson(person.key)">Eliminar</button>
    </div>
    <template #footer>
      <TpButton :variant="person.owed > 0 ? 'secondary' : 'primary'" class="flex-1 lg:flex-none" @click="lendTo(person.name)">
        {{ totalOf(person) ? 'Prestarle más' : 'Prestarle' }}
      </TpButton>
      <TpButton v-if="person.owed > 0" class="flex-1 lg:flex-none" @click="paidBy(person.name, person.owed)">Registrar pago</TpButton>
    </template>
  </TpSheet>

  <!-- Nueva persona / cambiar nombre -->
  <TpSheet v-if="personForm" :title="personForm.key ? 'Cambiar nombre' : 'Nueva persona'" @close="personForm = null">
    <label class="flex flex-col gap-1.5">
      <span :class="fieldLabel">Nombre</span>
      <input v-model="personForm.name" :class="fieldInput" placeholder="Ej: Alex" maxlength="40" @keydown.enter="savePerson" />
      <small v-if="personTaken" class="text-xs text-warning">Ya tienes a alguien con ese nombre.</small>
    </label>
    <template #footer>
      <div class="hidden lg:block"><TpButton variant="ghost" @click="personForm = null">Cancelar</TpButton></div>
      <TpButton block class="lg:w-auto lg:min-w-40" :disabled="!personForm.name.trim() || personTaken || savingPerson" @click="savePerson">
        {{ savingPerson ? 'Guardando…' : personForm.key ? 'Guardar' : 'Agregar' }}
      </TpButton>
    </template>
  </TpSheet>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { HandCoins, MapPin, Plus } from 'lucide-vue-next'
import TpSheet from '@/components/tp/TpSheet.vue'
import TpLayout from '@/layouts/TpLayout.vue'
import TpButton from '@/components/tp/TpButton.vue'
import TpSkeleton from '@/components/tp/TpSkeleton.vue'
import EventDetail from '@/components/tp/EventDetail.vue'
import EventForm from '@/components/tp/EventForm.vue'
import TxDetail from '@/components/tp/TxDetail.vue'
import TxForm from '@/components/tp/TxForm.vue'
import { eventIcon } from '@/components/tp/eventIcons'
import { eventDays, eventRange } from '@/components/tp/eventFormat'
import { fieldInput, fieldLabel, money, parseISO, shortDate, txTitle } from '@/components/tp/format'
import { useFinanceStore } from '@/stores/finance'
import type { SpendingEvent, Transaction } from '@/interfaces'

const store = useFinanceStore()
const route = useRoute()
const ready = computed(() => store.loaded.events && store.loaded.transactions)

const pageTitle = 'm-0 font-sans text-xl/[26px] font-semibold lg:text-[26px]/8 lg:tracking-[-0.3px]'
const iconBtn =
  'relative grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border border-line-strong text-ink transition-colors hover:bg-surface-200 [&_svg]:size-[18px]'

onMounted(() => {
  store.loadEvents()
  store.loadTransactions()
  store.loadCategories()
  store.loadPeople()
})

const cards = computed(() =>
  store.events.map(event => {
    const { total, count } = store.eventSummary(event.id)
    const days = eventDays(event)
    const pct = event.budget ? Math.min(100, Math.round((total / event.budget) * 100)) : 0
    return {
      event,
      total,
      count,
      ongoing: store.isEventOngoing(event),
      range: eventRange(event),
      perDay: days && total ? Math.round(total / days) : 0,
      pct,
      over: !!event.budget && total > event.budget
    }
  })
)

const groups = computed(() =>
  [
    { title: 'En curso', items: cards.value.filter(c => c.ongoing) },
    { title: 'Anteriores', items: cards.value.filter(c => !c.ongoing) }
  ].filter(g => g.items.length)
)

const detailId = ref<string | null>(null)
const detailEvent = computed(() => store.events.find(e => e.id === detailId.value) || null)
const form = ref<{ event: SpendingEvent | undefined } | null>(null)
const txDetail = ref<Transaction | null>(null)
const txForm = ref<{ transaction?: Transaction; prefill?: Partial<Transaction>; title?: string } | null>(null)

// ---------- Pestañas ----------
const tabs = [
  { value: 'events', label: 'Viajes y eventos' },
  { value: 'people', label: 'Me deben' }
] as const
const tab = ref<'events' | 'people'>(route.query.tab === 'people' ? 'people' : 'events')
const primaryLabel = computed(() => (tab.value === 'events' ? 'Nuevo viaje o evento' : 'Agregar persona'))
function primaryAction() {
  if (tab.value === 'events') form.value = { event: undefined }
  else openPersonForm(null)
}

// ---------- Nueva persona / cambiar nombre ----------
const personForm = ref<{ key: string; name: string } | null>(null)
const savingPerson = ref(false)
const personTaken = computed(() => {
  const f = personForm.value
  if (!f?.name.trim()) return false
  const key = store.personKey(f.name)
  return key !== f.key && store.people.some(p => p.key === key)
})

function openPersonForm(p: { key: string; name: string } | null) {
  personForm.value = p ? { key: p.key, name: p.name } : { key: '', name: '' }
}

async function savePerson() {
  const f = personForm.value
  if (!f || !f.name.trim() || personTaken.value || savingPerson.value) return
  savingPerson.value = true
  try {
    if (f.key) await store.renamePerson(f.key, f.name)
    else await store.addPerson(f.name)
    personKey.value = store.personKey(f.name)
    personForm.value = null
  } finally {
    savingPerson.value = false
  }
}

async function removePerson(key: string) {
  await store.deletePerson(key)
  personKey.value = null
}

// ---------- Me deben ----------
type Person = (typeof store.people)[number]
const personKey = ref<string | null>(null)
const person = computed(() => store.people.find(p => p.key === personKey.value) || null)

const totalOf = (p: Person) => p.lent + p.shared
const paidPct = (p: Person) => (totalOf(p) ? Math.min(100, Math.round((p.paid / totalOf(p)) * 100)) : 0)

// Estado de cada persona: debe, pagó todo o aún sin préstamos
function statusOf(p: Person) {
  if (p.owed > 0) return { label: 'Debe', class: 'bg-primary-soft text-accent-light' }
  if (p.owed < 0) return { label: 'Le debes', class: 'bg-surface-300 text-warning' }
  if (totalOf(p)) return { label: 'Pagado', class: 'bg-surface-300 text-success' }
  return { label: 'Sin préstamos', class: 'bg-surface-300 text-ink-faint' }
}

const peopleGroups = computed(() =>
  [
    { title: 'Te deben', items: store.people.filter(p => p.owed > 0) },
    { title: 'Sin préstamos', items: store.people.filter(p => !totalOf(p)) },
    { title: 'Pagados', items: store.people.filter(p => p.owed <= 0 && totalOf(p)) }
  ].filter(g => g.items.length)
)

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map(w => w.charAt(0).toUpperCase())
    .join('')

function personMeta(p: Person) {
  const parts: string[] = []
  if (p.lent) parts.push(`prestado ${money(p.lent)}`)
  if (p.shared) parts.push(`gastos ${money(p.shared)}`)
  if (p.paid) parts.push(`pagó ${money(p.paid)}`)
  return parts.join(' · ')
}

const personStats = computed(() => {
  const p = person.value
  if (!p) return []
  return [
    { label: 'Prestado', value: money(p.lent) },
    { label: 'Gastos compartidos', value: money(p.shared) },
    { label: 'Te ha pagado', value: money(p.paid) }
  ]
})

const entryKind = { lent: 'Préstamo', split: 'Su parte de un gasto', paid: 'Te pagó' } as const
const entryTitle = (e: Person['entries'][number]) =>
  txTitle(e.tx, e.kind === 'split' ? store.getCategoryById(e.tx.category)?.name || 'Gasto compartido' : entryKind[e.kind])

function lendTo(name: string) {
  txForm.value = { prefill: { type: 'expense', category: 'loan', loanPerson: name }, title: 'Registrar préstamo' }
}

function paidBy(name: string, owed: number) {
  txForm.value = {
    prefill: { type: 'income', category: 'loan', loanPerson: name, amount: owed > 0 ? owed : 0 },
    title: `Pago de ${name}`
  }
}
</script>
