import { fetchFormerPeople } from '@/hooks/queries/useFormerPeople'
import { formatLocalDateKey } from '@/lib/calendar/utils'
import { shownNames } from '@/lib/names'
import { isSharedCosts, sharedCostCurrency } from '@/lib/sharedCosts'
import { supabase } from '@/lib/supabase'
import { fetchFamilyIds } from '@/hooks/queries/useFriendships'
import type { Expense, ExpenseInsert, UserProfile } from '@/lib/types'
import type { Database, Tables } from '@/database.types'
import { track } from '@/lib/analytics'
import { newId } from '@/lib/outbox'
import { saveOrQueue } from '@/lib/outboxStore'
import { notRemoved } from '@/lib/removals'
import type { ChildPart } from '@/lib/settleUp'
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

/** The rows go by the same id as what they were asked for by. */
const under = <T extends { child_id: string | null }>(id: string, rows: readonly T[] | null) =>
  (rows ?? []).map((row) => ({ ...row, child_id: id }))

/** For one child, or without any in one currency. Nothing before shared_costs.sql has been run. */
async function loadCosts<T extends { child_id: string | null }>(
  id: string,
  ofChild: () => PromiseLike<{ data: T[] | null; error: unknown }>,
  shared: (currency: string) => PromiseLike<{ data: T[] | null; error: unknown }>,
) {
  const currency = sharedCostCurrency(id)
  const { data, error } = await (currency ? shared(currency) : ofChild())
  if (currency && isNotInstalled(error)) return []
  if (error) throw error
  return under(id, data)
}

export const expensesQuery = (childId: string | undefined) =>
  queryOptions({
    queryKey: ['expenses', childId],
    queryFn: async () => {
      const load = () => supabase.from('expenses').select('*')
      return notRemoved<Expense>(
        await loadCosts(
          childId!,
          () => load().eq('child_id', childId!).order('date', { ascending: false }),
          (currency) =>
            load()
              .is('child_id', null)
              .eq('currency', currency)
              .order('date', { ascending: false }),
        ),
      )
    },
    enabled: !!childId,
    staleTime: 2 * 60 * 1000,
  })

export function useExpenses(childId: string | undefined) {
  return useQuery(expensesQuery(childId))
}

type CostPerson = Pick<
  UserProfile,
  'user_id' | 'email' | 'display_name' | 'first_name' | 'last_name' | 'phone_number' | 'birth_date'
> & {
  isKid?: boolean
  shownName?: string
  /** Shares a child with you. Only said about costs without a child. */
  isFamily?: boolean
  /** In an earlier cost, but nobody to share a new one with. */
  isFormer?: boolean
}

/** Who a cost without a child can be shared with: me first, then family and friends. */
async function fetchCostPeople(): Promise<CostPerson[]> {
  const me = (await supabase.auth.getSession()).data.session?.user.id
  if (!me) return []
  const [familyIds, friends, involved] = await Promise.all([
    fetchFamilyIds(me),
    supabase
      .from('friendships')
      .select('user_id, friend_id')
      .eq('status', 'accepted')
      .or(`user_id.eq.${me},friend_id.eq.${me}`),
    supabase.rpc('shared_cost_people'),
  ])
  if (friends.error) throw friends.error
  if (involved.error && !isNotInstalled(involved.error)) throw involved.error
  const friendIds = friends.data.map((row) => (row.user_id === me ? row.friend_id : row.user_id))
  const known = [...new Set([me, ...familyIds, ...friendIds])]
  const before = (involved.data ?? []).filter(({ user_id }) => !known.includes(user_id))

  const [profiles, links] = await Promise.all([
    supabase
      .from('user_profiles')
      .select('user_id, email, display_name, first_name, last_name, phone_number, birth_date')
      .in('user_id', known),
    // Every column, as `role` is not there until child_accounts.sql has been run.
    supabase.from('user_children').select('*').in('user_id', known),
  ])
  if (profiles.error) throw profiles.error
  if (links.error) throw links.error
  const kids = new Set(
    links.data.filter(({ role }) => role === 'child').map(({ user_id }) => user_id),
  )
  const people: CostPerson[] = [
    ...known.flatMap((id) => {
      const profile = profiles.data.find(({ user_id }) => user_id === id)
      return profile
        ? [{ ...profile, isKid: kids.has(id), isFamily: familyIds.includes(id) }]
        : []
    }),
    ...before.map(({ user_id, name }) => ({
      user_id,
      email: '',
      display_name: name ?? '',
      first_name: name ?? '',
      last_name: '',
      phone_number: null,
      birth_date: '',
      isFormer: true,
    })),
  ]
  const names = shownNames(people)
  return people.map((person) => ({ ...person, shownName: names.get(person.user_id) }))
}

export const childParentsQuery = (childId: string | undefined) =>
  queryOptions({
    queryKey: ['childParents', childId],
    queryFn: async (): Promise<CostPerson[]> => {
      if (isSharedCosts(childId)) return fetchCostPeople()
      const { data: userChildrenData, error: userChildrenError } = await supabase
        .from('user_children')
        .select('*')
        .eq('child_id', childId!)

      if (userChildrenError) throw userChildrenError
      if (!userChildrenData?.length) return []

      const userIds = userChildrenData.map((uc) => uc.user_id)

      const { data, error } = await supabase
        .from('user_profiles')
        .select('user_id, email, display_name, first_name, last_name, phone_number, birth_date')
        .in('user_id', userIds)

      if (error) throw error
      const kids = new Set(
        userChildrenData.filter(({ role }) => role === 'child').map(({ user_id }) => user_id),
      )
      const names = shownNames(data ?? [])
      return (data ?? []).map((profile) => ({
        ...profile,
        shownName: names.get(profile.user_id),
        isKid: kids.has(profile.user_id),
      }))
    },
    enabled: !!childId,
    staleTime: 5 * 60 * 1000,
  })

export function useChildParents(childId: string | undefined) {
  return useQuery(childParentsQuery(childId))
}

type NewExpense = Omit<ExpenseInsert, 'user_id' | 'id' | 'created_at' | 'updated_at'>

/** Adds one for each child it is about, all or none, or changes one that is there. */
export function useSaveExpense() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      expenses,
      label,
      userId,
      editingId,
    }: {
      expenses: NewExpense[]
      /** What it is called while it waits for internet. */
      label: string
      userId: string
      editingId?: string
    }) => {
      if (editingId) {
        const { child_id: _, ...changes } = expenses[0]
        const { error } = await supabase.from('expenses').update(changes).eq('id', editingId)

        if (error) throw error
        return []
      }
      const rows = expenses.map((expense) => ({ ...expense, id: newId(), user_id: userId }))
      await saveOrQueue(userId, 'expenses', rows, label)
      track('expense_created')
      return rows.map(({ id }) => id)
    },
    onSuccess: (_, { expenses }) => {
      for (const { child_id } of expenses) {
        queryClient.invalidateQueries({ queryKey: ['expenses', child_id] })
      }
    },
  })
}

export function useToggleExpensePaid(childId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      expenseId,
      paid,
      userId,
    }: {
      expenseId: string
      paid: boolean
      userId: string
    }) => {
      const update = (values: { paid: boolean; paid_confirmed_by?: string | null }) =>
        supabase.from('expenses').update(values).eq('id', expenseId)
      let { error } = await update({ paid, paid_confirmed_by: paid ? userId : null })
      // expense_payments.sql has not been run yet.
      if (error?.code === 'PGRST204') ({ error } = await update({ paid }))
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenses', childId] })
    },
  })
}

export function useUpdateCurrency() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ childIds, currency }: { childIds: string[]; currency: string }) => {
      const { error } = await supabase
        .from('children')
        .update({ currency })
        .in('id', childIds)

      if (error) throw error
    },
    // Done when the new currency is on screen.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['child'] }),
        queryClient.invalidateQueries({ queryKey: ['children'] }),
      ]),
  })
}

export type RecurringExpense = Omit<Tables<'recurring_expenses'>, 'child_id'> & {
  child_id: string
}
export type ExpenseSettlement = Tables<'expense_settlements'>

export const recurringExpensesQuery = (childId: string | undefined) =>
  queryOptions({
    queryKey: ['recurringExpenses', childId],
    queryFn: async () => {
      const load = () => supabase.from('recurring_expenses').select('*').eq('is_active', true)
      return notRemoved<RecurringExpense>(
        await loadCosts(
          childId!,
          () => load().eq('child_id', childId!).order('day_of_month'),
          (currency) =>
            load().is('child_id', null).eq('currency', currency).order('day_of_month'),
        ),
      )
    },
    enabled: !!childId,
    staleTime: 2 * 60 * 1000,
  })

export function useRecurringExpenses(childId: string | undefined) {
  return useQuery(recurringExpensesQuery(childId))
}

/** Adds one for each child it is about, or changes one that is there. */
export function useSaveRecurringExpense() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      templates,
      userId,
      editingId,
    }: {
      templates: (Omit<
        RecurringExpense,
        | 'id'
        | 'created_at'
        | 'user_id'
        | 'is_active'
        | 'category'
        | 'added_until'
        | 'shared_with'
        | 'share_weights'
        | 'currency'
        | 'own_user_id'
      > &
        Partial<Pick<RecurringExpense, 'shared_with' | 'share_weights'>>)[]
      userId: string
      editingId?: string
    }) => {
      type Insert = Database['public']['Tables']['recurring_expenses']['Insert']
      const save = (values: Insert[]) =>
        editingId
          ? supabase.from('recurring_expenses').update(values[0]).eq('id', editingId)
          : supabase.from('recurring_expenses').insert(values)
      const rows = templates.map((template) => ({ ...template, user_id: userId, is_active: true }))
      let { error } = await save(rows)
      // Once a month also works before recurring_expense_intervals.sql has been run.
      if (
        isNotInstalled(error) &&
        rows.every(
          (row) => row.interval_unit === 'month' && row.interval_count === 1 && !row.shared_with,
        )
      ) {
        ;({ error } = await save(
          rows.map(({ interval_unit: _unit, interval_count: _count, ...row }) => row),
        ))
      }
      if (error) throw error
    },
    // The first time may already be here.
    onSuccess: async (_, { templates }) => {
      const now = formatLocalDateKey(new Date())
      const due = templates
        .filter((template) => template.start_date <= now)
        .map((template) => template.child_id)
      await Promise.all(
        [...new Set(due)].map((id) => addDue(id, now)),
      )
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['recurringExpenses'] }),
        queryClient.invalidateQueries({ queryKey: ['expenses'] }),
      ])
    },
  })
}

/** The recurring costs of a child, or all of mine without one, that are due. */
const addDue = (id: string, today: string) =>
  isSharedCosts(id)
    ? supabase.rpc('add_due_shared_costs', { p_today: today })
    : supabase.rpc('add_due_recurring_expenses', { p_child: id, p_today: today })

/**
 * Adds what has become due since last time. Before recurring_expense_intervals.sql
 * has been run: this month's expense row for every active template that is due.
 * Safe to call on every load: the unique index on
 * (recurring_expense_id, recurring_period) makes a repeat a no-op.
 */
async function addDueExpenses(childId: string, templates: RecurringExpense[]) {
  const now = new Date()
  const { error: dueError } = await addDue(childId, formatLocalDateKey(now))
  if (!dueError || isSharedCosts(childId)) {
    if (dueError) throw dueError
    return
  }
  if (!isNotInstalled(dueError)) throw dueError

  const period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`

  for (const template of templates) {
    if (new Date(`${template.start_date}T00:00:00`) > now) continue
    if (template.day_of_month > now.getDate()) continue

    const { error } = await supabase.from('expenses').insert({
      child_id: childId,
      user_id: template.user_id,
      description: template.description,
      amount: template.amount,
      category: template.category,
      date: `${period.slice(0, 8)}${String(template.day_of_month).padStart(2, '0')}`,
      payer: template.payer,
      payer_user_id: template.payer_user_id,
      recurring_expense_id: template.id,
      recurring_period: period,
      paid: false,
    })

    // 23505 = duplicate (already created this period).
    if (error && error.code !== '23505') throw error
  }
}

/** Adds the recurring costs that are due, for the children they belong to. */
export function useMaterialiseRecurringExpenses() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (templates: RecurringExpense[]) => {
      const childIds = [...new Set(templates.map((template) => template.child_id))]
      await Promise.all(
        childIds.map((id) =>
          addDueExpenses(id, templates.filter((template) => template.child_id === id)),
        ),
      )
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenses'] })
    },
  })
}

export const expenseSettlementsQuery = (childId: string | undefined) =>
  queryOptions({
    queryKey: ['expenseSettlements', childId],
    queryFn: async () => {
      const load = () => supabase.from('expense_settlements').select('*')
      // All of them: they count towards who owes whom.
      let { data, error } = await load()
        .or(`child_id.eq.${childId},child_ids.cs.{${childId}}`)
        .order('date', { ascending: false })
      if (isNotInstalled(error)) {
        ;({ data, error } = await load()
          .eq('child_id', childId!)
          .order('date', { ascending: false }))
      }

      if (error) throw error
      return (data ?? []) as ExpenseSettlement[]
    },
    enabled: !!childId,
    staleTime: 2 * 60 * 1000,
  })

export function useExpenseSettlements(childId: string | undefined) {
  return useQuery(expenseSettlementsQuery(childId))
}

/**
 * Whether one payment can cover several children. Asked before the money is
 * sent, so nobody pays something that cannot be saved.
 */
export function useCanPayForSeveral(enabled: boolean) {
  return useQuery({
    queryKey: ['canPayForSeveral'],
    queryFn: async () => {
      const { error } = await supabase.from('expense_settlements').select('child_parts').limit(1)
      if (error && !isNotInstalled(error)) throw error
      return !error
    },
    enabled,
    staleTime: 60 * 1000,
  })
}

/** Whether a cost can be added to a child that not everyone who is asked shares. */
export function useCanAskOutside(enabled: boolean) {
  return useQuery({
    queryKey: ['canAskOutside'],
    queryFn: async () => {
      const { error } = await supabase.from('expenses').select('outside_amount').limit(1)
      if (error && !isNotInstalled(error)) throw error
      return !error
    },
    enabled,
    staleTime: 60 * 1000,
  })
}

export function useRecordSettlement() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (settlement: {
      fromUserId: string
      toUserId: string
      amount: number
      currency: string
      /** The children it is for, and how much for each. */
      parts: ChildPart[]
      /** What it is for. */
      note?: string
      userId: string
    }) => {
      const { parts } = settlement
      const { error } = await supabase.from('expense_settlements').insert({
        ...(parts.length === 1
          ? { child_id: parts[0].childId }
          : {
              child_ids: parts.map((part) => part.childId),
              child_parts: toPartsColumn(parts),
              currency: settlement.currency,
            }),
        created_by: settlement.userId,
        from_user_id: settlement.fromUserId,
        to_user_id: settlement.toUserId,
        amount: settlement.amount,
        note: settlement.note,
        date: formatLocalDateKey(new Date()),
      })

      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenseSettlements'] })
    },
  })
}

/** Whether the same payment has been recorded since then, by either of the two. */
export async function isAlreadyRecorded(
  payment: { fromUserId: string; toUserId: string; amount: number },
  since: number,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('expense_settlements')
    .select('id')
    .eq('from_user_id', payment.fromUserId)
    .eq('to_user_id', payment.toUserId)
    .eq('amount', payment.amount)
    .gte('created_at', new Date(since).toISOString())
    .limit(1)
  if (error) throw error
  return data.length > 0
}

export const toPartsColumn = (parts: readonly ChildPart[]) =>
  Object.fromEntries(parts.map(({ childId, amount }) => [childId, amount]))

/** Payments to and from this user, for all children. */
export function useMyPayments(userId: string | undefined) {
  return useQuery({
    queryKey: ['expenseSettlements', 'mine', userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('expense_settlements')
        .select('*')
        .or(`from_user_id.eq.${userId},to_user_id.eq.${userId}`)
        .order('created_at', { ascending: false })

      if (error) throw error
      return (data ?? []) as ExpenseSettlement[]
    },
    enabled: !!userId,
    staleTime: 30 * 1000,
  })
}

/** What everyone in these payments is called, also those who share no child. */
export function usePaymentNames(payments: readonly ExpenseSettlement[]) {
  const ids = [...new Set(payments.flatMap((row) => [row.from_user_id, row.to_user_id]))].sort()

  return useQuery({
    queryKey: ['paymentNames', ids],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('user_id, first_name, display_name')
        .in('user_id', ids)
      if (error) throw error
      const names = shownNames(data ?? [])
      const gone = (data ?? []).length < ids.length ? (await fetchFormerPeople()).names : {}
      return {
        ...gone,
        ...Object.fromEntries(
          (data ?? []).map((row) => [row.user_id, names.get(row.user_id) || row.display_name]),
        ),
      }
    },
    enabled: ids.length > 0,
    staleTime: 5 * 60 * 1000,
  })
}

export type PaymentAnswer = 'paid' | 'refused' | 'received' | 'not_received' | 'cancelled'

/** What the payer or the receiver says about a payment. */
export function useAnswerPayment() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, answer }: { id: string; answer: PaymentAnswer }) => {
      const { error } = await supabase.rpc('answer_payment', { p_id: id, p_answer: answer })
      if (error) throw error
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['expenses'] })
      return queryClient.invalidateQueries({ queryKey: ['expenseSettlements'] })
    },
  })
}

/** The database lacks a table, column or function that this needs. */
export const isNotInstalled = (error: unknown) =>
  ['42703', '42883', 'PGRST202', 'PGRST204'].includes((error as { code?: string } | null)?.code ?? '')

/** Asks someone for money, in the chat the two have. */
export function useRequestPayment() {
  const queryClient = useQueryClient()

  return useMutation({
    /** Resolves to whether the receipts were saved too. The request is sent either way. */
    mutationFn: async ({
      args,
      receipts = [],
    }: {
      args: Database['public']['Functions']['request_payment']['Args']
      /** Where the receipt is for each of `p_children`, when it is a new expense. */
      receipts?: string[]
    }) => {
      const { data: id, error } = await supabase.rpc('request_payment', args)
      if (error) throw error
      if (receipts.length === 0) return true

      // One expense for each child, in the same order.
      const { data: payment } = await supabase
        .from('expense_settlements')
        .select('expense_ids')
        .eq('id', id)
        .maybeSingle()
      const expenseIds = payment?.expense_ids ?? []
      const saved = await Promise.all(
        expenseIds.map((expenseId, index) =>
          supabase
            .from('expenses')
            .update({ receipt_url: receipts[index] })
            .eq('id', expenseId),
        ),
      )
      return saved.length === receipts.length && saved.every((result) => !result.error)
    },
    onSuccess: () => {
      for (const key of ['expenses', 'expenseSettlements', 'messages', 'conversations']) {
        void queryClient.invalidateQueries({ queryKey: [key] })
      }
    },
  })
}

/** The receipt of what a payment is for. */
export function usePaymentReceipt(payment: ExpenseSettlement) {
  const ids = payment.expense_ids ?? []

  return useQuery({
    queryKey: ['expenses', 'receipt', ids],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('expenses')
        .select('receipt_url')
        .in('id', ids)
        .not('receipt_url', 'is', null)
        .limit(1)
      if (error) throw error
      return data[0]?.receipt_url ?? null
    },
    enabled: ids.length > 0,
    staleTime: 2 * 60 * 1000,
    // It is saved a moment after the request, which may already be on the screen.
    refetchInterval: ({ state }) =>
      state.data === null && Date.now() - new Date(payment.created_at).getTime() < 30 * 1000
        ? 4000
        : false,
  })
}

/** Takes back a payment: who recorded it can, and once it is confirmed only who paid. */
export function useDeleteSettlement() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (settlementId: string) => {
      const { error } = await supabase.from('expense_settlements').delete().eq('id', settlementId)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenseSettlements'] })
    },
  })
}
