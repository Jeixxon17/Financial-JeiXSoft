<template>
  <!-- Cuadrar la tarjeta con lo que muestra hoy la app del banco -->
  <TpSheet :title="`Cuadrar ${account.name} con el banco`" @close="!busy && $emit('close')">
    <p class="m-0 text-sm text-ink-muted">
      Escribe lo que muestra hoy la app del banco y la tarjeta queda igual. Lo que dejes vacío no se cambia.
    </p>

    <label class="flex flex-col gap-1.5">
      <span :class="fieldLabel">Cupo total</span>
      <input :value="fields.limit" inputmode="decimal" @beforeinput="decimalDot" :class="fieldInput" :placeholder="money(account.creditLimit || 0)" @input="set('limit', $event)" />
      <small class="text-xs text-ink-faint">En la app: {{ money(account.creditLimit || 0) }}</small>
    </label>

    <label class="flex flex-col gap-1.5">
      <span :class="fieldLabel">Deuda total en pesos</span>
      <input :value="fields.debt" inputmode="decimal" @beforeinput="decimalDot" :class="fieldInput" :placeholder="money(current.usedCredit)" @input="set('debt', $event)" />
      <small class="text-xs text-ink-faint">En la app: {{ money(current.usedCredit) }}. Sin lo de dólares, si el banco lo muestra aparte.</small>
    </label>

    <div class="grid grid-cols-2 gap-3">
      <label class="flex flex-col gap-1.5">
        <span :class="fieldLabel">Deuda en dólares (USD)</span>
        <input :value="fields.usd" inputmode="decimal" @beforeinput="decimalDot" :class="fieldInput" placeholder="0" @input="set('usd', $event)" />
      </label>
      <label class="flex flex-col gap-1.5">
        <span :class="fieldLabel">TRM</span>
        <input :value="fields.trm" inputmode="decimal" @beforeinput="decimalDot" :class="fieldInput" :placeholder="trmLoading ? 'Buscando…' : 'Ej: 4.000'" @input="set('trm', $event)" />
      </label>
    </div>
    <small v-if="usd > 0" class="-mt-2 text-xs text-ink-faint">
      {{ usd }} USD × {{ money(trm) }} = {{ money(usdCop) }} (se suman a la deuda)
    </small>

    <label class="flex flex-col gap-1.5">
      <span :class="fieldLabel">Cupo disponible</span>
      <input :value="fields.available" inputmode="decimal" @beforeinput="decimalDot" :class="fieldInput" :placeholder="money(current.availableCredit)" @input="set('available', $event)" />
      <small class="text-xs text-ink-faint">En la app: {{ money(current.availableCredit) }}</small>
    </label>

    <label class="flex flex-col gap-1.5">
      <span :class="fieldLabel">Pago mínimo que falta pagar</span>
      <input :value="fields.minimum" inputmode="decimal" @beforeinput="decimalDot" :class="fieldInput" :placeholder="money(statement?.minimumPayment || 0)" @input="set('minimum', $event)" />
      <small class="text-xs text-ink-faint">En la app: {{ statement?.isMinimumCovered ? 'al día' : money(statement?.minimumPayment || 0) }}. Si ya lo pagaste, escribe 0.</small>
    </label>

    <label v-if="separate" class="flex flex-col gap-1.5">
      <span :class="fieldLabel">{{ separate.description }} pendiente</span>
      <input :value="fields.separate" inputmode="decimal" @beforeinput="decimalDot" :class="fieldInput" :placeholder="money(current.separateDebt)" @input="set('separate', $event)" />
      <small class="text-xs text-ink-faint">En la app: {{ money(current.separateDebt) }} (aparte del cupo)</small>
    </label>

    <div v-if="preview" class="grid grid-cols-2 gap-2">
      <div v-for="item in preview" :key="item.label" class="flex flex-col gap-0.5 rounded-tile bg-surface-200 px-3 py-2.5">
        <span class="text-[11px]/[14px] text-ink-faint">{{ item.label }}</span>
        <strong class="font-semibold tabular-nums" :class="item.class">{{ item.value }}</strong>
      </div>
    </div>

    <p v-if="error" class="m-0 text-sm text-danger">{{ error }}</p>

    <template #footer>
      <div class="hidden lg:block"><TpButton variant="ghost" :disabled="busy" @click="$emit('close')">Cancelar</TpButton></div>
      <TpButton block class="lg:w-auto lg:min-w-40" :disabled="busy || !hasChanges" @click="apply">
        {{ busy ? 'Guardando…' : 'Cuadrar' }}
      </TpButton>
    </template>
  </TpSheet>
</template>
<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useFinanceStore } from '@/stores/finance'
import TpSheet from '@/components/tp/TpSheet.vue'
import TpButton from '@/components/tp/TpButton.vue'
import { amountInputText, amountToInput, fieldInput, decimalDot, fieldLabel, money, parseAmount } from '@/components/tp/format'
import { calculateCreditStatement, cents } from '@/utils/creditStatement'
import { trmForCharge, usdToCop } from '@/utils/exchange'
import { toISODate, todayISO } from '@/utils/dates'
import type { Account, DeferredDebt } from '@/interfaces'

const props = defineProps<{ account: Account }>()
const emit = defineEmits(['close'])
const store = useFinanceStore()

const current = computed(() => store.calculateAccountBalance(props.account.id))
const statement = computed(() => store.getCreditStatement(props.account.id))
const separate = computed(() => props.account.deferredDebts?.find(d => d.outsideLimit))

type Field = 'limit' | 'debt' | 'usd' | 'trm' | 'available' | 'minimum' | 'separate'
const fields = reactive<Record<Field, string>>({ limit: '', debt: '', usd: '', trm: '', available: '', minimum: '', separate: '' })
const set = (key: Field, e: Event) => (fields[key] = amountInputText((e.target as HTMLInputElement).value))
const value = (key: Field) => (fields[key].trim() ? parseAmount(fields[key]) : null)

const busy = ref(false)
const error = ref('')
const PLACEHOLDER = 'Ajuste deuda total'

// TRM de hoy (la del día anterior, como cobran las tarjetas)
const trmLoading = ref(false)
onMounted(async () => {
  trmLoading.value = true
  const trm = await trmForCharge(todayISO()).catch(() => null)
  if (trm && !fields.trm) fields.trm = amountToInput(trm)
  trmLoading.value = false
})

const usd = computed(() => value('usd') || 0)
const trm = computed(() => value('trm') || 0)
const usdCop = computed(() => usdToCop(usd.value, trm.value))

// Deuda total que dice el banco (pesos + dólares convertidos); null si no se escribió
const bankDebt = computed(() => {
  const cop = value('debt')
  if (cop === null && !usd.value) return null
  return cents((cop ?? current.value.usedCredit) + usdCop.value)
})
const creditLimit = computed(() => value('limit') ?? props.account.creditLimit ?? 0)
const limitUsed = computed(() => {
  const available = value('available')
  return available === null ? null : cents(creditLimit.value - available)
})

const hasChanges = computed(() => Object.values(fields).some((v, i) => i !== 3 && v.trim()))

// Deuda diferida nueva: el crédito aparte y el saldo sin detalle quedan desde
// hoy (la cuota de este corte ya se pagó o ya está en el mínimo)
function nextDeferred(): { deferred: DeferredDebt[]; placeholder: number } {
  const today = todayISO()
  const deferred = (props.account.deferredDebts || []).map(d => ({ ...d }))
  let debt = current.value.usedCredit

  const sep = deferred.find(d => d.outsideLimit)
  const sepPending = value('separate')
  if (sep && sepPending !== null) {
    const perCuota = sep.amount / Math.max(1, sep.installments)
    // La deuda de la app cuenta el valor guardado del crédito aparte
    debt += sepPending - sep.amount
    sep.installments = Math.max(1, Math.round(sepPending / perCuota))
    sep.amount = sepPending
    sep.date = today
  }

  let placeholder = deferred.find(d => d.description.startsWith(PLACEHOLDER))
  if (bankDebt.value !== null) {
    // Lo que falte para la deuda total va al saldo sin detalle, con la misma cuota
    const delta = cents(bankDebt.value - debt)
    if (Math.abs(delta) >= 0.01) {
      if (placeholder) {
        const perCuota = Math.abs(placeholder.amount) / Math.max(1, placeholder.installments) || 1
        placeholder.amount = cents(placeholder.amount + delta)
        placeholder.installments = Math.max(1, Math.round(Math.abs(placeholder.amount) / perCuota))
        placeholder.date = today
      } else {
        placeholder = { id: `def_${Date.now()}`, description: `${PLACEHOLDER} (según el banco)`, amount: delta, installments: 1, date: today }
        deferred.push(placeholder)
      }
    }
  }
  return { deferred, placeholder: placeholder?.amount || 0 }
}

// Pago mínimo: se fija el del último corte para que, con los pagos hechos
// después, la app muestre exactamente lo que falta según el banco
function minimumsFor(account: Account): Record<string, number> | null {
  const target = value('minimum')
  const st = calculateCreditStatement(account, store.transactions)
  if (target === null || !st.lastCutoff) return null

  const key = toISODate(st.lastCutoff)
  const minimums = { ...(account.statementMinimums || {}) }
  let guess = cents(target + st.totalPaid - st.totalBilled + (minimums[key] ?? st.totalBilled))
  // Se ajusta hasta que el cálculo de la app dé el mismo mínimo (máx. 4 vueltas)
  for (let i = 0; i < 4; i++) {
    minimums[key] = guess
    const got = calculateCreditStatement({ ...account, statementMinimums: minimums }, store.transactions).minimumPayment
    if (Math.abs(got - target) < 0.01) break
    guess = cents(guess + target - got)
  }
  return minimums
}

function nextAccount(): Account {
  const acc: Account = { ...props.account, deferredDebts: nextDeferred().deferred, creditLimit: creditLimit.value }
  if (limitUsed.value !== null) {
    acc.limitUsedAnchor = {
      amount: limitUsed.value,
      date: todayISO(),
      minimumCovered: (value('minimum') ?? statement.value?.minimumPayment ?? 0) === 0
    }
  }
  const minimums = minimumsFor(acc)
  if (minimums) acc.statementMinimums = minimums
  return acc
}

const preview = computed(() => {
  if (!hasChanges.value) return null
  const acc = nextAccount()
  const placeholder = acc.deferredDebts?.find(d => d.description.startsWith(PLACEHOLDER))?.amount || 0
  const debt = bankDebt.value ?? current.value.usedCredit
  const used = limitUsed.value ?? cents(debt - (value('separate') ?? current.value.separateDebt))
  const available = cents(creditLimit.value - used)
  return [
    { label: 'Cupo disponible', value: money(available), class: available < 0 ? 'text-warning' : 'text-success' },
    { label: 'Deuda total', value: money(debt), class: '' },
    { label: 'Pago mínimo', value: money(calculateCreditStatement(acc, store.transactions).minimumPayment), class: '' },
    { label: 'Saldo sin detalle', value: money(placeholder), class: '' }
  ]
})

async function apply() {
  if (!hasChanges.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const acc = nextAccount()
    const updates: Partial<Account> = { deferredDebts: acc.deferredDebts, creditLimit: acc.creditLimit }
    if (acc.limitUsedAnchor) updates.limitUsedAnchor = acc.limitUsedAnchor
    if (acc.statementMinimums) updates.statementMinimums = acc.statementMinimums
    await store.updateAccount(props.account.id, updates)
    emit('close')
  } catch (e) {
    error.value = (e as Error).message || 'No se pudo cuadrar.'
  } finally {
    busy.value = false
  }
}
</script>
