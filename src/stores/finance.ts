import { defineStore } from "pinia";
import { ref, computed, reactive } from "vue";

import type {
  Account,
  Transaction,
  Category,
  Paycheck,
  Budget,
  RecurringExpense,
  PendingTransaction,
  SavingsGoal,
  SpendingEvent,
  Person,
} from "@/interfaces";
import {
  createPersonService,
  deletePersonService,
  getPeopleService,
  renamePersonService,
} from "@/services/person.service";
import {
  createEventService,
  deleteEventService,
  getEventsService,
  setTransactionsEventService,
  updateEventService,
} from "@/services/event.service";
import {
  createBudgetService,
  deleteBudgetService,
  getBudgetsService,
  updateBudgetService,
} from "@/services/budget.service";
import {
  createSavingsGoalService,
  deleteSavingsGoalService,
  getSavingsGoalsService,
  updateSavingsGoalService,
} from "@/services/savings.service";
import {
  advise,
  averageSpending,
  budgetFor,
  emergencyInfo,
  goalMonthlyFor,
  monthPlan,
  spendingFeedback,
} from "@/utils/plan";

import { getCurrentMonth, getMonthRange } from "@/utils/formatters";
import { calculateCreditStatement, cents, creditInterestUntil, creditLimitState, creditTransactions, outsideLimitDebt } from "@/utils/creditStatement";
import { fxFee, trmForCharge, usdToCop } from "@/utils/exchange";
import {
  addDaysISO,
  dateInMonth,
  monthIndexOf,
  parseISODate,
  toISODate,
  todayISO,
} from "@/utils/dates";

import {
  getAccountsService,
  createAccountService,
  updateAccountService,
  deleteAccountService,
} from "@/services/account.service";

import {
  getTransactionsService,
  createTransactionService,
  setTransactionService,
  updateTransactionService,
  deleteTransactionService,
} from "@/services/transaction.service";

import {
  getPaychecksService,
  createPaycheckService,
  updatePaycheckService,
  deletePaycheckService,
} from "@/services/paychecks.service";

import {
  getRecurringExpensesService,
  createRecurringExpenseService,
  updateRecurringExpenseService,
  deleteRecurringExpenseService,
} from "@/services/recurring.service";

import {
  getPendingTransactionsService,
  deletePendingTransactionService,
  savePendingTransactionService,
} from "@/services/pending.service";

import {
  getCategoriesService,
  createCategoryService,
  setCategoryService,
  updateCategoryService,
  deleteCategoryService,
} from "@/services/category.service";

const DEBT_PREFIX = "debt-";

// Categorías que no son gasto ni ingreso: transferencias y préstamos (mueven
// plata entre cuentas o hacia alguien que la devuelve)
export const isInternalCategory = (id: string) => id === "transfer" || id === "loan";

const CATEGORY_COLORS = [
  "#f43f5e",
  "#8b5cf6",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#d946ef",
  "#84cc16",
  "#fb7185",
];

function normalizeName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function debtCategoryId(name: string): string {
  return DEBT_PREFIX + normalizeName(name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function colorFor(key: string): string {
  let hash = 0;
  for (const ch of key) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return CATEGORY_COLORS[hash % CATEGORY_COLORS.length];
}

// Categorías que antes venían fijas en el código. Solo se usan para migrar
// a Firestore las que ya usan tus movimientos; ya no se muestran por defecto.
const LEGACY_CATEGORIES: Category[] = [
  {
    id: "salary",
    name: "Salario",
    color: "#22c55e",
    icon: "💼",
    type: "income",
  },
  {
    id: "freelance",
    name: "Freelance",
    color: "#06b6d4",
    icon: "🧑‍💻",
    type: "income",
  },
  {
    id: "food",
    name: "Comida",
    color: "#f97316",
    icon: "🍔",
    type: "expense",
  },
  {
    id: "transport",
    name: "Transporte",
    color: "#3b82f6",
    icon: "🚗",
    type: "expense",
  },
  {
    id: "shopping",
    name: "Compras",
    color: "#ec4899",
    icon: "🛍️",
    type: "expense",
  },
  {
    id: "services",
    name: "Servicios",
    color: "#a855f7",
    icon: "📄",
    type: "expense",
  },
  {
    id: "entertainment",
    name: "Entretenimiento",
    color: "#eab308",
    icon: "🎮",
    type: "expense",
  },
  {
    id: "health",
    name: "Salud",
    color: "#ef4444",
    icon: "🏥",
    type: "expense",
  },
  {
    id: "education",
    name: "Educación",
    color: "#14b8a6",
    icon: "📚",
    type: "expense",
  },
  {
    id: "other",
    name: "Otros",
    color: "#6b7280",
    icon: "📦",
    type: "both",
  },
];

export const useFinanceStore = defineStore("finance", () => {
  // =========================================
  // STATE
  // =========================================

  const loading = ref(false);
  // Primera carga de cada colección desde Firebase (para los skeleton loaders).
  // Queda en true aunque falle, para no dejar el skeleton para siempre.
  const loaded = reactive({
    accounts: false,
    transactions: false,
    paychecks: false,
    pending: false,
    recurring: false,
    categories: false,
    budgets: false,
    goals: false,
    events: false,
    people: false,
  });

  const accounts = ref<Account[]>([]);
  const transactions = ref<Transaction[]>([]);
  const categories = ref<Category[]>([]);
  const paychecks = ref<Paycheck[]>([]);
  const budgets = ref<Budget[]>([]);
  const recurringExpenses = ref<RecurringExpense[]>([]);
  const savingsGoals = ref<SavingsGoal[]>([]);
  const events = ref<SpendingEvent[]>([]);
  // Movimientos leídos de notificaciones del celular, esperando confirmación
  const pendingTransactions = ref<PendingTransaction[]>([]);
  const selectedMonth = ref<string>(getCurrentMonth());

  // =========================================
  // LOADERS
  // =========================================

  async function loadAccounts() {
    try {
      loading.value = true;

      accounts.value = await getAccountsService();
    } catch (error) {
      console.error("Error loading accounts", error);
    } finally {
      loading.value = false;
      loaded.accounts = true;
    }
  }

  async function loadTransactions() {
    try {
      loading.value = true;

      transactions.value = await getTransactionsService();
    } catch (error) {
      console.error("Error loading transactions", error);
    } finally {
      loading.value = false;
      loaded.transactions = true;
    }
  }

  async function loadPaychecks() {
    try {
      loading.value = true;

      paychecks.value = await getPaychecksService();
    } catch (error) {
      console.error("Error loading paychecks", error);
    } finally {
      loading.value = false;
      loaded.paychecks = true;
    }
  }

  async function loadPendingTransactions() {
    try {
      pendingTransactions.value = (await getPendingTransactionsService()).sort(
        (a, b) => b.receivedAt.localeCompare(a.receivedAt),
      );
    } catch (error) {
      console.error("Error loading pending transactions", error);
    } finally {
      loaded.pending = true;
    }
  }

  // Manda a "Por confirmar" movimientos recuperados (ej: SMS de días pasados)
  async function addPendingTransactions(items: PendingTransaction[]) {
    for (const item of items) await savePendingTransactionService(item);
    await loadPendingTransactions();
  }

  async function dismissPendingTransaction(id: string) {
    try {
      await deletePendingTransactionService(id);
      pendingTransactions.value = pendingTransactions.value.filter(
        (p) => p.id !== id,
      );
    } catch (error) {
      console.error("Error deleting pending transaction", error);
    }
  }

  // Cuenta de una notificación del banco: por los últimos 4 dígitos y, si no
  // vienen o no coinciden, la cuenta o tarjeta con el nombre del banco (Bancolombia / Nu)
  function getAccountForNotification(
    last4: string | null,
    productKind: "credit" | "account" | null,
    bank: "bancolombia" | "nu" = "bancolombia",
  ): Account | undefined {
    const byDigits = last4
      ? accounts.value.find((a) => a.lastDigits === last4)
      : undefined;
    if (byDigits || !productKind) return byDigits;

    const candidates = accounts.value.filter((a) =>
      productKind === "credit" ? a.type === "credit" : a.type === "debit" || a.type === "savings",
    );
    return (
      candidates.find((a) =>
        bank === "nu" ? /\bnu\b/i.test(a.name) : /bancolombia/i.test(a.name),
      ) ||
      (candidates.length === 1 ? candidates[0] : undefined)
    );
  }

  async function loadRecurringExpenses() {
    try {
      recurringExpenses.value = await getRecurringExpensesService();
    } catch (error) {
      console.error("Error loading recurring expenses", error);
    } finally {
      loaded.recurring = true;
    }
  }

  /* =========================================
COMPUTED
========================================= */

  const currentPaycheck = computed(() => {
    return paychecks.value[0];
  });

  // Deducciones por quincena, tal como salen en el desprendible de nómina
  const totalSalaryDeductions = computed(() => {
    return (
      currentPaycheck.value?.deductions?.reduce(
        (sum, item) => sum + item.amount,
        0,
      ) || 0
    );
  });

  // Neto a pagar por quincena: medio salario menos las deducciones
  const quincenaValue = computed(() => {
    return (
      (currentPaycheck.value?.monthlySalary || 0) / 2 -
      totalSalaryDeductions.value
    );
  });

  const netSalary = computed(() => {
    return quincenaValue.value * 2;
  });

  const quincena15Debts = computed(() => {
    return (
      currentPaycheck.value?.debts?.filter((item) => item.quincena === "15") ||
      []
    );
  });

  const quincena30Debts = computed(() => {
    return (
      currentPaycheck.value?.debts?.filter((item) => item.quincena === "30") ||
      []
    );
  });

  const quincena15Total = computed(() => {
    return quincena15Debts.value.reduce((sum, item) => sum + item.amount, 0);
  });

  const quincena30Total = computed(() => {
    return quincena30Debts.value.reduce((sum, item) => sum + item.amount, 0);
  });

  /* =========================================
PAYCHECKS
========================================= */

  async function loadFinanceData() {
    await Promise.all([loadAccounts(), loadTransactions(), loadPaychecks()]);
  }

  async function addPaycheck(pay: Omit<Paycheck, "id">) {
    try {
      await createPaycheckService(pay);

      await loadPaychecks();
    } catch (error) {
      console.error("Error creating paycheck", error);
    }
  }

  async function updatePaycheck(id: string, updates: Partial<Paycheck>) {
    try {
      await updatePaycheckService(id, updates);

      await loadPaychecks();
    } catch (error) {
      console.error("Error updating paycheck", error);
    }
  }

  async function deletePaycheck(id: string) {
    try {
      await deletePaycheckService(id);

      paychecks.value = paychecks.value.filter((p) => p.id !== id);
    } catch (error) {
      console.error("Error deleting paycheck", error);
    }
  }

  // =========================================
  // COMPUTED
  // =========================================

  const monthTransactions = computed(() => {
    const { start, end } = getMonthRange(selectedMonth.value);

    return transactions.value.filter((t) => t.date >= start && t.date <= end);
  });

  const monthIncome = computed(() =>
    monthTransactions.value
      .filter((t) => t.type === "income" && !isInternalCategory(t.category))
      .reduce((sum, t) => sum + t.amount, 0),
  );

  const monthExpenses = computed(() =>
    monthTransactions.value
      .filter((t) => t.type === "expense" && !isInternalCategory(t.category))
      .reduce((sum, t) => sum + t.amount, 0),
  );

const totalBalance = computed(() =>
  accounts.value
    .filter((a) => a.type !== "credit")
    .reduce((sum, a) => {
      return (
        sum +
        calculateAccountBalance(a.id).balance
      );
    }, 0)
);

const totalDebt = computed(() =>
  accounts.value
    .filter((a) => a.type === "credit")
    .reduce((sum, a) => {
      return (
        sum +
        calculateAccountBalance(a.id).usedCredit
      );
    }, 0)
);

const availableCredit = computed(() =>
  accounts.value
    .filter((a) => a.type === "credit")
    .reduce((sum, a) => {
      return (
        sum +
        calculateAccountBalance(a.id).availableCredit
      );
    }, 0)
);

  const savings = computed(() => totalBalance.value - monthExpenses.value);

const remaining = computed(() =>
  accounts.value
    .filter(
      (a) =>
        a.type === "debit" ||
        a.type === "cash"
    )
    .reduce((sum, a) => {
      return (
        sum +
        calculateAccountBalance(a.id).balance
      );
    }, 0)
);

  const savingsRate = computed(() =>
    monthIncome.value > 0 ? (remaining.value / monthIncome.value) * 100 : 0,
  );

  // =========================================
  // EXPENSES BY CATEGORY
  // =========================================

  const expensesByCategory = computed(() => {
    const map: Record<string, number> = {};

    monthTransactions.value
      .filter((t) => t.type === "expense")
      .forEach((t) => {
        map[t.category] = (map[t.category] || 0) + t.amount;
      });

    return map;
  });

  // =========================================
  // BUDGET PROGRESS
  // =========================================

  // Presupuestos del mes: el propio del mes o, si no hay, el de todos los meses
  const monthBudgets = computed(() => {
    const ids = [...new Set(budgets.value.map((b) => b.categoryId))];
    return ids
      .map((id) => budgetFor(budgets.value, id, selectedMonth.value))
      .filter((b): b is Budget => !!b);
  });

  const budgetProgress = computed(() => {
    return monthBudgets.value
      .map((b) => {
        const category = categories.value.find((c) => c.id === b.categoryId);

        const spent = expensesByCategory.value[b.categoryId] || 0;

        return {
          ...b,
          category,
          spent,
          percentage: Math.min((spent / b.amount) * 100, 100),
          exceeded: spent > b.amount,
        };
      });
  });

  // =========================================
  // FINANCIAL HEALTH
  // =========================================

  const financialHealth = computed(() => {
    let score = 100;

    if (savingsRate.value < 10) score -= 30;
    else if (savingsRate.value < 20) score -= 15;

    const debtRatio =
      monthIncome.value > 0 ? totalDebt.value / monthIncome.value : 0;

    if (debtRatio > 0.5) score -= 25;
    else if (debtRatio > 0.3) score -= 10;

    const exceededBudgets = budgetProgress.value.filter(
      (b) => b.exceeded,
    ).length;

    score -= exceededBudgets * 5;

    return Math.max(0, Math.min(100, score));
  });

  // =========================================
  // MONTHLY TREND
  // =========================================

  const monthlyTrend = computed(() => {
    const months: {
      month: string;
      income: number;
      expenses: number;
    }[] = [];

    for (let i = 5; i >= 0; i--) {
      const d = new Date();

      d.setMonth(d.getMonth() - i);

      const month = d.toISOString().slice(0, 7);

      const { start, end } = getMonthRange(month);

      const txs = transactions.value.filter(
        (t) => t.date >= start && t.date <= end,
      );

      months.push({
        month,

        income: txs
          .filter((t) => t.type === "income")
          .reduce((s, t) => s + t.amount, 0),

        expenses: txs
          .filter((t) => t.type === "expense")
          .reduce((s, t) => s + t.amount, 0),
      });
    }

    return months;
  });

  // =========================================
  // TRANSACTIONS
  // =========================================

  async function addTransaction(tx: Omit<Transaction, "id">) {
    try {
      await createTransactionService(tx);

      await loadTransactions();
    } catch (error) {
      console.error("Error creating transaction", error);
    }
  }

  async function updateTransaction(id: string, updates: Partial<Transaction>) {
    try {
      await updateTransactionService(id, updates);

      await loadTransactions();
    } catch (error) {
      console.error("Error updating transaction", error);
    }
  }

  async function deleteTransaction(id: string) {
    try {
      await deleteTransactionService(id);

      transactions.value = transactions.value.filter((t) => t.id !== id);
    } catch (error) {
      console.error("Error deleting transaction", error);
    }
  }

  // =========================================
  // ACCOUNTS
  // =========================================

  async function addAccount(acc: Omit<Account, "id">) {
    try {
      await createAccountService(acc);

      await loadAccounts();
    } catch (error) {
      console.error("Error creating account", error);
    }
  }

  async function updateAccount(id: string, updates: Partial<Account>) {
    try {
      await updateAccountService(id, updates);

      await loadAccounts();
    } catch (error) {
      console.error("Error updating account", error);
    }
  }

  async function deleteAccount(id: string) {
    try {
      await deleteAccountService(id);

      accounts.value = accounts.value.filter((a) => a.id !== id);
    } catch (error) {
      console.error("Error deleting account", error);
    }
  }

  // =========================================
  // RECURRING EXPENSES
  // =========================================

  // Fechas de cobro entre `from` y `to` (inclusive)
  function recurringOccurrences(
    rec: RecurringExpense,
    from: string,
    to: string,
  ): string[] {
    const start = parseISODate(from);
    const end = parseISODate(to);
    const dates: string[] = [];

    for (let idx = monthIndexOf(start); idx <= monthIndexOf(end); idx++) {
      const occ = dateInMonth(Math.floor(idx / 12), idx % 12, rec.dayOfMonth);
      if (occ >= start && occ <= end) dates.push(toISODate(occ));
    }

    return dates;
  }

  function nextRecurringDate(rec: RecurringExpense): string {
    const candidates = [todayISO(), rec.startDate];
    if (rec.lastRunDate) candidates.push(addDaysISO(rec.lastRunDate, 1));
    const from = candidates.sort().at(-1)!;
    const [y, m] = from.split("-").map(Number);
    const limit = toISODate(new Date(y, m + 1, 28));

    return recurringOccurrences(rec, from, limit)[0];
  }

  const recurringMonthlyTotal = computed(() =>
    recurringExpenses.value
      .filter((r) => r.active)
      .reduce((sum, r) => sum + r.amount, 0),
  );

  let processingRecurring: Promise<void> | null = null;

  // Genera los movimientos pendientes de cada gasto automático hasta hoy.
  // El id del movimiento es fijo (rec_<id>_<fecha>), así nunca se duplica.
  function processRecurringExpenses() {
    if (processingRecurring) return processingRecurring;

    processingRecurring = (async () => {
      try {
        const today = todayISO();
        let created = 0;

        for (const rec of recurringExpenses.value) {
          if (!rec.active) continue;

          const from = rec.lastRunDate
            ? addDaysISO(rec.lastRunDate, 1)
            : rec.startDate;

          if (from > today) continue;

          const account = getAccountById(rec.accountId);
          const isCredit = account?.type === "credit";

          for (const date of recurringOccurrences(rec, from, today)) {
            const txId = `rec_${rec.id}_${date}`;
            if (transactions.value.some((t) => t.id === txId)) continue;

            // En dólares: TRM del día anterior al cobro (como lo hace NU)
            const isUsd = rec.currency === "USD" && !!rec.amountUsd;
            const trm = isUsd ? await trmForCharge(date) : null;
            const amount = isUsd && trm ? usdToCop(rec.amountUsd!, trm) : rec.amount;

            const tx: Omit<Transaction, "id"> = {
              type: "expense",
              amount,
              date,
              category: rec.category,
              accountId: rec.accountId,
              description: isUsd
                ? `${rec.name} (${rec.amountUsd} USD${trm ? ` × ${trm}` : ""}, valor estimado)`
                : rec.name,
              paymentMethod: isCredit ? "Crédito" : "Débito automático",
              tags: isUsd ? ["automático", "moneda extranjera"] : ["automático"],
              recurringId: rec.id,
            };

            if (isCredit) {
              tx.installments = 1;
              tx.interestRate = 0;
              tx.installmentAmount = amount;
            }

            await setTransactionService(txId, tx);
            created++;

            // Comisión por cambio de moneda de la tarjeta, aparte como en el banco
            const feeRate = account?.fxFeeRate || 0;
            if (isUsd && feeRate > 0) {
              const fee = fxFee(amount, feeRate);
              const feeTx: Omit<Transaction, "id"> = {
                type: "expense",
                amount: fee,
                date,
                category: await getFeesCategoryId(),
                accountId: rec.accountId,
                description: `Comisión cambio de moneda · ${rec.name}`,
                paymentMethod: tx.paymentMethod,
                tags: ["automático", "comisión"],
                recurringId: rec.id,
              };
              if (isCredit) {
                feeTx.installments = 1;
                feeTx.interestRate = 0;
                feeTx.installmentAmount = fee;
              }
              await setTransactionService(`${txId}_fee`, feeTx);
              created++;
            }
          }

          await updateRecurringExpenseService(rec.id, { lastRunDate: today });
          rec.lastRunDate = today;
        }

        if (created > 0) await loadTransactions();
      } catch (error) {
        console.error("Error processing recurring expenses", error);
      } finally {
        processingRecurring = null;
      }
    })();

    return processingRecurring;
  }

  // Carga inicial de la app: datos, migración de categorías y gastos automáticos
  async function initApp() {
    await Promise.all([
      loadAccounts(),
      loadTransactions(),
      loadRecurringExpenses(),
      loadPaychecks(),
      loadCategories(),
      loadPendingTransactions(),
      loadBudgets(),
      loadSavingsGoals(),
      loadEvents(),
      loadPeople(),
    ]);
    await migrateCategories(categories.value.length === 0);
    await processRecurringExpenses();
  }

  async function addRecurringExpense(rec: Omit<RecurringExpense, "id">) {
    try {
      await createRecurringExpenseService(rec);
      await loadRecurringExpenses();
      await processRecurringExpenses();
    } catch (error) {
      console.error("Error creating recurring expense", error);
    }
  }

  async function updateRecurringExpense(
    id: string,
    updates: Partial<RecurringExpense>,
  ) {
    try {
      await updateRecurringExpenseService(id, updates);
      await loadRecurringExpenses();
      await processRecurringExpenses();
    } catch (error) {
      console.error("Error updating recurring expense", error);
    }
  }

  async function deleteRecurringExpense(id: string) {
    try {
      await deleteRecurringExpenseService(id);
      recurringExpenses.value = recurringExpenses.value.filter(
        (r) => r.id !== id,
      );
    } catch (error) {
      console.error("Error deleting recurring expense", error);
    }
  }

  // =========================================
  // CATEGORIES
  // =========================================

  async function loadCategories() {
    try {
      categories.value = await getCategoriesService();
    } catch (error) {
      console.error("Error loading categories", error);
    } finally {
      loaded.categories = true;
    }
  }

  function findCategoryByName(name: string): Category | undefined {
    const key = normalizeName(name);
    return categories.value.find((c) => normalizeName(c.name) === key);
  }

  async function addCategory(cat: Omit<Category, "id">): Promise<string | null> {
    const existing = findCategoryByName(cat.name);
    if (existing) return existing.id;

    try {
      const id = await createCategoryService(cat);
      categories.value.push({ ...cat, id });
      return id;
    } catch (error) {
      console.error("Error creating category", error);
      return null;
    }
  }

  async function updateCategory(id: string, updates: Partial<Category>) {
    try {
      await updateCategoryService(id, updates);
      await loadCategories();
    } catch (error) {
      console.error("Error updating category", error);
    }
  }

  // Cuántos movimientos y gastos automáticos usan la categoría
  function categoryUsage(id: string) {
    return (
      transactions.value.filter((t) => t.category === id).length +
      recurringExpenses.value.filter((r) => r.category === id).length
    );
  }

  async function deleteCategory(id: string) {
    if (categoryUsage(id) > 0) return false;

    try {
      await deleteCategoryService(id);
      categories.value = categories.value.filter((c) => c.id !== id);
      return true;
    } catch (error) {
      console.error("Error deleting category", error);
      return false;
    }
  }

  // Categoría para intereses y comisiones del banco (la crea si no existe)
  async function getFeesCategoryId(): Promise<string> {
    const id = await addCategory({
      name: "Intereses y comisiones",
      icon: "🏦",
      color: "#f59e0b",
      type: "expense",
    });
    return id || "other";
  }

  // Obligación de quincena → categoría con el mismo nombre (la crea si no existe)
  async function ensureDebtCategory(name: string, icon?: string) {
    const clean = name.trim();
    if (!clean || findCategoryByName(clean)) return;

    const cat: Omit<Category, "id"> = {
      name: clean,
      icon: icon || "💳",
      color: colorFor(normalizeName(clean)),
      type: "expense",
    };
    const id = debtCategoryId(clean);

    try {
      await setCategoryService(id, cat);
      categories.value.push({ ...cat, id });
    } catch (error) {
      console.error("Error creating debt category", error);
    }
  }

  // Pasa a Firestore las categorías que los movimientos ya usan pero que no
  // existen en la colección (antes estaban fijas en el código). La primera
  // vez también crea las de las obligaciones de las quincenas.
  async function migrateCategories(isFirstRun: boolean) {
    const missing = new Set<string>();

    [...transactions.value, ...recurringExpenses.value].forEach((item) => {
      const id = item.category;
      if (id && !isInternalCategory(id) && !categories.value.some((c) => c.id === id)) {
        missing.add(id);
      }
    });

    for (const id of missing) {
      const debtName = (currentPaycheck.value?.debts || [])
        .map((d) => (d.category || d.name || "").trim())
        .find((n) => n && debtCategoryId(n) === id);

      const source = debtName
        ? { name: debtName, icon: "💳", color: colorFor(normalizeName(debtName)), type: "expense" as const }
        : getCategoryById(id);

      if (!source) continue;

      const data: Omit<Category, "id"> = {
        name: source.name,
        icon: source.icon,
        color: source.color,
        type: source.type,
      };

      try {
        await setCategoryService(id, data);
        categories.value.push({ ...data, id });
      } catch (error) {
        console.error("Error migrating category", id, error);
      }
    }

    if (isFirstRun) {
      for (const debt of currentPaycheck.value?.debts || []) {
        await ensureDebtCategory(debt.category || debt.name, debt.icon);
      }
    }
  }

  // =========================================
  // BUDGETS
  // =========================================

  async function loadBudgets() {
    try {
      budgets.value = await getBudgetsService();
    } catch (error) {
      console.error("Error loading budgets", error);
    } finally {
      loaded.budgets = true;
    }
  }

  // Guarda el presupuesto de la categoría (de todos los meses o de uno)
  async function saveBudget(bud: Omit<Budget, "id">) {
    const data: Omit<Budget, "id"> = { categoryId: bud.categoryId, amount: bud.amount };
    if (bud.month) data.month = bud.month;
    const existing = budgets.value.find(
      (b) => b.categoryId === bud.categoryId && (b.month || "") === (bud.month || ""),
    );
    if (existing) await updateBudgetService(existing.id, data);
    else await createBudgetService(data);
    await loadBudgets();
  }

  async function deleteBudget(id: string) {
    await deleteBudgetService(id);
    await loadBudgets();
  }

  // =========================================
  // METAS DE AHORRO
  // =========================================

  async function loadSavingsGoals() {
    try {
      savingsGoals.value = (await getSavingsGoalsService())
        .map((g) => ({ ...g, items: g.items || [], contributions: g.contributions || [] }))
        .sort((a, b) => a.targetDate.localeCompare(b.targetDate));
    } catch (error) {
      console.error("Error loading savings goals", error);
    } finally {
      loaded.goals = true;
    }
  }

  async function addSavingsGoal(goal: Omit<SavingsGoal, "id">) {
    await createSavingsGoalService(goal);
    await loadSavingsGoals();
  }

  async function updateSavingsGoal(id: string, updates: Partial<SavingsGoal>) {
    await updateSavingsGoalService(id, updates);
    await loadSavingsGoals();
  }

  async function deleteSavingsGoal(id: string) {
    await deleteSavingsGoalService(id);
    await loadSavingsGoals();
  }

  // =========================================
  // VIAJES Y EVENTOS
  // =========================================

  async function loadEvents() {
    try {
      events.value = (await getEventsService()).sort((a, b) => b.startDate.localeCompare(a.startDate));
    } catch (error) {
      console.error("Error loading events", error);
    } finally {
      loaded.events = true;
    }
  }

  // Crea el evento. Con `includePast`, también le asigna los gastos que ya
  // estaban registrados en sus fechas y no tenían evento.
  async function addEvent(event: Omit<SpendingEvent, "id">, includePast = false) {
    const id = await createEventService(event);
    if (includePast) {
      const ids = transactions.value
        .filter((t) => !t.eventId && isEventExpense(t) && inEventRange(event, t.date))
        .map((t) => t.id);
      if (ids.length) {
        await setTransactionsEventService(ids, id);
        await loadTransactions();
      }
    }
    await loadEvents();
    return id;
  }

  async function updateEvent(id: string, updates: Partial<SpendingEvent>) {
    await updateEventService(id, updates);
    await loadEvents();
  }

  // Borra el evento; los gastos se quedan, solo dejan de estar en él
  async function deleteEvent(id: string) {
    const ids = transactions.value.filter((t) => t.eventId === id).map((t) => t.id);
    if (ids.length) {
      await setTransactionsEventService(ids, "");
      await loadTransactions();
    }
    await deleteEventService(id);
    events.value = events.value.filter((e) => e.id !== id);
  }

  // Solo los gastos cuentan en un evento (no ingresos ni transferencias)
  function isEventExpense(t: Pick<Transaction, "type" | "category">) {
    return t.type === "expense" && !isInternalCategory(t.category);
  }

  function inEventRange(e: Pick<SpendingEvent, "startDate" | "endDate">, date: string) {
    return date >= e.startDate && (!e.endDate || date <= e.endDate);
  }

  const isEventOngoing = (e: SpendingEvent) => !e.closed && (!e.endDate || e.endDate >= todayISO());

  // Evento que se propone para un gasto nuevo de esa fecha: el más reciente
  // de los que cubren la fecha y siguen en curso
  function eventForDate(date: string): SpendingEvent | undefined {
    return events.value.find((e) => isEventOngoing(e) && inEventRange(e, date));
  }

  // Cuánto se gastó en el evento y en qué
  function eventSummary(id: string) {
    const list = transactions.value
      .filter((t) => t.eventId === id && isEventExpense(t))
      .sort((a, b) => b.date.localeCompare(a.date));
    const total = list.reduce((sum, t) => sum + t.amount, 0);
    const byCategory = new Map<string, number>();
    list.forEach((t) => byCategory.set(t.category, (byCategory.get(t.category) || 0) + t.amount));
    return {
      transactions: list,
      total,
      count: list.length,
      byCategory: [...byCategory.entries()]
        .map(([categoryId, amount]) => ({ categoryId, amount }))
        .sort((a, b) => b.amount - a.amount),
    };
  }

  // =========================================
  // PRÉSTAMOS Y GASTOS COMPARTIDOS ("Me deben")
  // =========================================

  // Cuánto le debe cada persona al usuario. Sale de los movimientos:
  // + préstamos (gasto 'loan'), + su parte de gastos compartidos (splits),
  // − lo que ha devuelto (ingreso 'loan')
  const personKey = (name: string) => normalizeName(name).replace(/\s+/g, " ");

  // Personas creadas a mano (aparecen aunque aún no tengan movimientos)
  const savedPeople = ref<Person[]>([]);

  async function loadPeople() {
    try {
      savedPeople.value = await getPeopleService();
    } catch (error) {
      console.error("Error loading people", error);
    } finally {
      loaded.people = true;
    }
  }

  // Crea la persona (si ya existe con ese nombre, devuelve la que hay)
  async function addPerson(name: string) {
    const clean = name.trim();
    const existing = savedPeople.value.find((p) => personKey(p.name) === personKey(clean));
    if (existing) return existing.id;
    const id = await createPersonService({ name: clean, createdAt: todayISO() });
    savedPeople.value.push({ id, name: clean, createdAt: todayISO() });
    return id;
  }

  // Cambia el nombre en la persona y en todos sus movimientos
  async function renamePerson(key: string, name: string) {
    const clean = name.trim();
    const saved = savedPeople.value.find((p) => personKey(p.name) === key);
    const loans = transactions.value.filter((t) => t.category === "loan" && t.loanPerson && personKey(t.loanPerson) === key).map((t) => t.id);
    const splits = transactions.value
      .filter((t) => t.splits?.some((s) => personKey(s.person) === key))
      .map((t) => ({ id: t.id, splits: t.splits!.map((s) => (personKey(s.person) === key ? { ...s, person: clean } : s)) }));
    const id = saved?.id || (await createPersonService({ name: clean, createdAt: todayISO() }));
    await renamePersonService(id, clean, loans, splits);
    await Promise.all([loadPeople(), loadTransactions()]);
  }

  // Solo se borra la persona; sus movimientos se quedan
  async function deletePerson(key: string) {
    const saved = savedPeople.value.find((p) => personKey(p.name) === key);
    if (!saved) return;
    await deletePersonService(saved.id);
    savedPeople.value = savedPeople.value.filter((p) => p.id !== saved.id);
  }

  const people = computed(() => {
    const map = new Map<
      string,
      { key: string; name: string; saved: boolean; owed: number; lent: number; shared: number; paid: number; entries: { tx: Transaction; kind: "lent" | "split" | "paid"; amount: number }[] }
    >();
    const entry = (name: string) => {
      const key = personKey(name);
      if (!map.has(key)) map.set(key, { key, name: name.trim(), saved: false, owed: 0, lent: 0, shared: 0, paid: 0, entries: [] });
      return map.get(key)!;
    };

    for (const p of savedPeople.value) {
      const e = entry(p.name);
      e.name = p.name;
      e.saved = true;
    }

    for (const t of transactions.value) {
      if (t.category === "loan" && t.loanPerson?.trim()) {
        const p = entry(t.loanPerson);
        if (t.type === "expense") {
          p.lent += t.amount;
          p.entries.push({ tx: t, kind: "lent", amount: t.amount });
        } else if (t.type === "income") {
          p.paid += t.amount;
          p.entries.push({ tx: t, kind: "paid", amount: t.amount });
        }
      }
      for (const s of t.splits || []) {
        if (!s.person?.trim() || !(s.amount > 0)) continue;
        const p = entry(s.person);
        p.shared += s.amount;
        p.entries.push({ tx: t, kind: "split", amount: s.amount });
      }
    }

    return [...map.values()]
      .map((p) => ({
        ...p,
        owed: cents(p.lent + p.shared - p.paid),
        entries: p.entries.sort((a, b) => b.tx.date.localeCompare(a.tx.date)),
      }))
      .sort((a, b) => b.owed - a.owed || a.name.localeCompare(b.name, "es"));
  });

  const totalOwedToMe = computed(() => people.value.reduce((sum, p) => sum + Math.max(0, p.owed), 0));

  // Ahorro que piden las metas en el mes (para el plan y las quincenas)
  function goalsSavingsFor(monthKey: string): number {
    return savingsGoals.value.reduce(
      (sum, g) => sum + goalMonthlyFor(g, monthKey, todayISO(), emergencyFund.value),
      0,
    );
  }

  // =========================================
  // PLAN DEL MES Y ASESOR
  // =========================================

  const monthObligations = computed(() => quincena15Total.value + quincena30Total.value);

  // Fondo de emergencia: bloqueado mientras haya deudas grandes o déficit
  const emergencyFund = computed(() =>
    emergencyInfo({
      netIncome: netSalary.value,
      obligations: monthObligations.value,
      creditDebt: totalDebt.value,
      months: savingsGoals.value.find((g) => g.kind === "emergency")?.months,
    }),
  );

  function planFor(monthKey: string) {
    return monthPlan({
      monthKey,
      netIncome: netSalary.value,
      obligations: monthObligations.value,
      goals: savingsGoals.value,
      accounts: accounts.value,
      transactions: transactions.value,
      todayISO: todayISO(),
      emergency: emergencyFund.value,
    });
  }

  const currentPlan = computed(() => planFor(selectedMonth.value));

  // Fracción del mes que ya pasó (0..1)
  function monthProgressOf(monthKey: string): number {
    const current = getCurrentMonth();
    if (monthKey < current) return 1;
    if (monthKey > current) return 0;
    const now = new Date();
    return now.getDate() / new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  }

  const advisorTips = computed(() =>
    advise({
      plan: currentPlan.value,
      goals: savingsGoals.value,
      accounts: accounts.value,
      creditDebt: accounts.value
        .filter((a) => a.type === "credit")
        .map((a) => ({
          account: a,
          debt: calculateAccountBalance(a.id).usedCredit,
          minimum: calculateCreditStatement(a, transactions.value).minimumPayment,
        })),
      budgets: budgetProgress.value,
      average: averageSpending(transactions.value, selectedMonth.value),
      spentByCategory: expensesByCategory.value,
      categories: categories.value,
      todayISO: todayISO(),
      monthProgress: monthProgressOf(selectedMonth.value),
      emergency: emergencyFund.value,
    }),
  );

  // Alertas del asesor para un gasto recién registrado
  function feedbackFor(tx: Pick<Transaction, "type" | "amount" | "category" | "accountId" | "date">) {
    const monthKey = tx.date.slice(0, 7);
    const categorySpent = transactions.value
      .filter((t) => t.type === "expense" && t.category === tx.category && t.date.startsWith(monthKey))
      .reduce((sum, t) => sum + t.amount, 0);

    return spendingFeedback({
      tx,
      plan: planFor(monthKey),
      budget: budgetFor(budgets.value, tx.category, monthKey),
      categorySpent,
      categoryAverage: averageSpending(transactions.value, monthKey)[tx.category] || 0,
      category: getCategoryById(tx.category),
      isCredit: accounts.value.find((a) => a.id === tx.accountId)?.type === "credit",
      monthProgress: monthProgressOf(monthKey),
    });
  }

  // =========================================
  // HELPERS
  // =========================================

  function getCategoryById(id: string): Category | undefined {
    const found = categories.value.find((c) => c.id === id);
    if (found) return found;
    if (id === "loan") return { id, name: "Préstamo", icon: "🤝", color: "#7ee6e6", type: "both" };

    const legacy = LEGACY_CATEGORIES.find((c) => c.id === id);
    if (legacy) return legacy;
    if (!id.startsWith(DEBT_PREFIX)) return undefined;

    // La obligación ya no existe: se conserva el nombre para los movimientos viejos
    const name = id.slice(DEBT_PREFIX.length).replace(/-/g, " ");
    return {
      id,
      name: name.charAt(0).toUpperCase() + name.slice(1),
      icon: "💳",
      color: colorFor(name),
      type: "expense",
    };
  }

  function getAccountById(id: string): Account | undefined {
    return accounts.value.find((a) => a.id === id);
  }

  function getCreditStatement(accountId: string) {
    const account = getAccountById(accountId);
    if (!account) return null;

    return calculateCreditStatement(account, transactions.value);
  }

  function calculateAccountBalance(accountId: string) {
    const account = accounts.value.find((a) => a.id === accountId);

    if (!account) {
      return {
        balance: 0,
        usedCredit: 0,
        separateDebt: 0,
        limitUsed: 0,
        availableCredit: 0,
      };
    }

    const accountTransactions = transactions.value.filter(
      (t) => t.accountId === accountId,
    );

    // TARJETAS DE CRÉDITO (incluye la deuda diferida y los intereses de las
    // cuotas ya facturadas; los extractos no cambian la deuda, solo el mínimo)
    if (account.type === "credit") {
      let usedCredit = creditInterestUntil(account, transactions.value);

      creditTransactions(account, transactions.value).forEach((tx) => {
        if (tx.type === "expense") {
          usedCredit += tx.amount;
        }

        if (tx.type === "income") {
          usedCredit -= tx.amount;
        }
      });

      if (usedCredit < 0) {
        usedCredit = 0;
      }

      usedCredit = cents(usedCredit);

      // Si se cuadró con el banco, cupo y Crédito Grande salen de esos valores
      // más las compras y pagos posteriores (solo capital)
      const limitState = creditLimitState(account, transactions.value);

      // Créditos aparte del cupo (Crédito Grande de ADDI): son deuda pero no
      // gastan cupo
      const separateDebt = Math.min(
        usedCredit,
        limitState ? limitState.separatePending : cents(outsideLimitDebt(account)),
      );

      // Cupo gastado: el que reportó el banco si lo hay; si no, la deuda sin
      // los créditos aparte
      const limitUsed = limitState ? limitState.limitUsed : usedCredit - separateDebt;

      return {
        usedCredit,
        separateDebt,
        limitUsed,
        availableCredit: (account.creditLimit || 0) - limitUsed,
        balance: 0,
      };
    }

    // CUENTAS NORMALES
    let balance = account.balance || 0;

    accountTransactions.forEach((tx) => {
      if (tx.type === "income") {
        balance += tx.amount;
      }

      if (tx.type === "expense") {
        balance -= tx.amount;
      }
    });

    return {
      balance,
      usedCredit: 0,
      separateDebt: 0,
      limitUsed: 0,
      availableCredit: 0,
    };
  }

  // =========================================
  // RETURN
  // =========================================

  return {
    // STATE
    loading,
    loaded,

    accounts,
    transactions,
    categories,
    paychecks,
    budgets,
    recurringExpenses,
    pendingTransactions,
    selectedMonth,

    // LOADERS
    loadAccounts,
    loadTransactions,
    loadPaychecks, 
    loadPendingTransactions,
    dismissPendingTransaction,
    addPendingTransactions,
    getAccountForNotification,
    loadFinanceData,

    // COMPUTED
    monthTransactions,
    monthIncome,
    monthExpenses,
    totalBalance,
    totalDebt,
    availableCredit,
    savings,
    remaining,
    savingsRate,
    expensesByCategory,
    budgetProgress,
    financialHealth,
    monthlyTrend,

    // TRANSACTIONS
    addTransaction,
    updateTransaction,
    deleteTransaction,

    // ACCOUNTS
    addAccount,
    updateAccount,
    deleteAccount,

    // CATEGORIES
    loadCategories,
    addCategory,
    updateCategory,
    deleteCategory,
    categoryUsage,
    ensureDebtCategory,
    getFeesCategoryId,

    // PAYCHECKS
    addPaycheck,
    updatePaycheck,
    deletePaycheck,

    // BUDGETS
    saveBudget,
    deleteBudget,
    loadBudgets,
    monthBudgets,
    // METAS DE AHORRO
    savingsGoals,
    loadSavingsGoals,
    addSavingsGoal,
    updateSavingsGoal,
    deleteSavingsGoal,
    goalsSavingsFor,
    // VIAJES Y EVENTOS
    events,
    loadEvents,
    addEvent,
    updateEvent,
    deleteEvent,
    eventForDate,
    eventSummary,
    isEventOngoing,
    // PRÉSTAMOS
    people,
    loadPeople,
    addPerson,
    renamePerson,
    deletePerson,
    personKey,
    totalOwedToMe,
    // PLAN Y ASESOR
    emergencyFund,
    currentPlan,
    planFor,
    advisorTips,
    feedbackFor,

    // RECURRING EXPENSES
    loadRecurringExpenses,
    initApp,
    processRecurringExpenses,
    addRecurringExpense,
    updateRecurringExpense,
    deleteRecurringExpense,
    nextRecurringDate,
    recurringMonthlyTotal,

    calculateAccountBalance,
    getCreditStatement,
    // HELPERS
    getCategoryById,
    getAccountById,

    currentPaycheck, 
    totalSalaryDeductions, 
    netSalary, 
    quincenaValue, 
    quincena15Debts, 
    quincena30Debts, 
    quincena15Total, 
    quincena30Total
  };
});
