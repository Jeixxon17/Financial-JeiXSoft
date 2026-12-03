import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight } from 'lucide-vue-next'
import type { Transaction } from '@/interfaces'

// Formatos de la v2: pesos con punto de miles ($ 1.578.005). Los centavos solo
// se muestran si el monto los tiene ($ 51.833,05)
const pesos = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })
const pesosCents = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const plain = (n: number) => {
  const cents = Math.round(Math.abs(n) * 100)
  return cents % 100 ? pesosCents.format(cents / 100) : pesos.format(cents / 100)
}

// ---------- Monto escrito a mano (con decimales opcionales) ----------
// "1.578.005,5" → 1578005.5. La coma es el decimal (máx. 2); los puntos se ignoran
export function parseAmount(text: string): number {
  const [int, dec = ''] = text.replace(/[^\d,]/g, '').split(',')
  const value = Number(`${int || '0'}.${dec.slice(0, 2) || '0'}`)
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0
}

// Lo que se ve mientras se escribe: puntos de miles y la coma como se escribió
export function amountInputText(text: string): string {
  const clean = text.replace(/[^\d,]/g, '')
  const comma = clean.indexOf(',')
  const int = (comma >= 0 ? clean.slice(0, comma) : clean).replace(/^0+(?=\d)/, '').slice(0, 12)
  const grouped = int ? pesos.format(Number(int)) : comma >= 0 ? '0' : ''
  return comma >= 0 ? `${grouped},${clean.slice(comma + 1).replace(/,/g, '').slice(0, 2)}` : grouped
}

// Algunos teclados del celular solo tienen punto: al escribirlo se vuelve coma
// decimal (los puntos de miles los pone la app). Uso: @beforeinput="decimalDot"
export function decimalDot(e: Event) {
  const ev = e as InputEvent
  const el = ev.target as HTMLInputElement
  if (ev.data !== '.' || el.value.includes(',')) return
  ev.preventDefault()
  el.value += ','
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

// Texto inicial de un monto guardado ("51.833,05" o "200.000")
export const amountToInput = (n: number) => (n ? plain(n) : '')
// Espacio que no se parte: el "$" nunca queda solo en una línea
export const money = (n: number) => `${Math.round(n * 100) < 0 ?'−' : ''}$\u00a0${plain(n)}`

export const parseISO = (iso: string) => new Date(iso + 'T00:00:00')

// "3 nov" (es-CO da "3 de nov.")
export const shortDate = (d: Date) =>
  d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }).replace('.', '').replace(' de ', ' ')

// "3 nov 2026"
export const mediumDate = (d: Date) => `${shortDate(d)} ${d.getFullYear()}`

// "Lunes, 3 de noviembre" (título de cada día en Movimientos)
export function dayTitle(iso: string): string {
  const s = parseISO(iso).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

// Título de un movimiento: lo que escribió el usuario, si no el texto del banco
export const txTitle = (tx: Pick<Transaction, 'description' | 'bankText'>, fallback: string) =>
  tx.description || tx.bankText || fallback

// Las transferencias se guardan como un gasto y un ingreso con categoría "transfer"
export const isTransfer = (tx: Pick<Transaction, 'category'>) => tx.category === 'transfer'

// Monto con signo: gastos con −, ingresos con +, transferencias sin signo
export function signedAmount(tx: Pick<Transaction, 'type' | 'amount' | 'category'>): string {
  if (isTransfer(tx) || tx.type === 'transfer') return plain(tx.amount)
  return `${tx.type === 'income' ? '+' : '−'}${plain(tx.amount)}`
}

export function txIcon(tx: Pick<Transaction, 'type' | 'category'>) {
  if (isTransfer(tx) || tx.type === 'transfer') return ArrowLeftRight
  return tx.type === 'income' ? ArrowDownLeft : ArrowUpRight
}

export const txTypeLabel = (tx: Pick<Transaction, 'type' | 'category'>) =>
  isTransfer(tx) || tx.type === 'transfer' ? 'Transferencia' : tx.category === 'loan' ? (tx.type === 'income' ? 'Pago de préstamo' : 'Préstamo') : tx.type === 'income' ? 'Ingreso' : 'Gasto'

// Clases de formulario que se repiten
export const fieldLabel = 'text-[13px]/[18px] font-medium text-ink-muted'
export const fieldInput =
  'min-h-12 w-full rounded-tile border border-line bg-surface-200 px-4 font-sans text-base text-ink [color-scheme:dark] ' +
  'placeholder:text-ink-faint focus:border-primary focus:shadow-[0_0_0_3px_var(--color-primary-soft)] focus:outline-none ' +
  'disabled:opacity-50 [&>option]:bg-surface-200'
