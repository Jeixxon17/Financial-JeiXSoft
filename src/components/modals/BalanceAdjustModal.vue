<template>
  <!-- Ajustar el saldo de una cuenta a lo que muestra el banco -->
  <TpSheet :title="`Ajustar saldo de ${account.name}`" @close="!busy && $emit('close')">
    <p class="m-0 text-sm text-ink-muted">
      Escribe el saldo que muestra hoy la app del banco. La diferencia se ajusta en el saldo inicial de la cuenta: no se crea ningún gasto ni ingreso.
    </p>

    <label class="flex flex-col gap-1.5">
      <span :class="fieldLabel">Saldo real</span>
      <input ref="input" :value="text" inputmode="decimal" @beforeinput="decimalDot" :class="fieldInput" :placeholder="money(balance)" @input="text = amountInputText(($event.target as HTMLInputElement).value)" />
      <small class="text-xs text-ink-faint">En la app: {{ money(balance) }}</small>
    </label>

    <p v-if="text" class="m-0 rounded-tile border border-line bg-surface-200 px-4 py-3 text-[13px]/[19px] text-ink-muted">
      {{ diff === 0 ? 'Ya está igual.' : `Se ${diff > 0 ? 'suman' : 'restan'} ${money(Math.abs(diff))} al saldo.` }}
    </p>

    <p v-if="error" class="m-0 text-sm text-danger">{{ error }}</p>

    <template #footer>
      <div class="hidden lg:block"><TpButton variant="ghost" :disabled="busy" @click="$emit('close')">Cancelar</TpButton></div>
      <TpButton block class="lg:w-auto lg:min-w-40" :disabled="busy || !text || diff === 0" @click="apply">
        {{ busy ? 'Guardando…' : 'Ajustar saldo' }}
      </TpButton>
    </template>
  </TpSheet>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import TpSheet from '@/components/tp/TpSheet.vue'
import TpButton from '@/components/tp/TpButton.vue'
import { amountInputText, fieldInput, decimalDot, fieldLabel, money, parseAmount } from '@/components/tp/format'
import { cents } from '@/utils/creditStatement'
import { useFinanceStore } from '@/stores/finance'
import type { Account } from '@/interfaces'

const props = defineProps<{ account: Account }>()
const emit = defineEmits(['close'])
const store = useFinanceStore()

const text = ref('')
const input = ref<HTMLInputElement | null>(null)
const busy = ref(false)
const error = ref('')

const balance = computed(() => store.calculateAccountBalance(props.account.id).balance)
const diff = computed(() => cents(parseAmount(text.value) - balance.value))

onMounted(() => input.value?.focus())

async function apply() {
  if (busy.value || !text.value || diff.value === 0) return
  busy.value = true
  error.value = ''
  try {
    await store.updateAccount(props.account.id, { balance: cents((props.account.balance || 0) + diff.value) })
    emit('close')
  } catch (e) {
    error.value = (e as Error).message || 'No se pudo ajustar.'
  } finally {
    busy.value = false
  }
}
</script>
