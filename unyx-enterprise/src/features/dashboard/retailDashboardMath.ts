// Contas do Painel da loja (Atacado/Varejo). Sem React: recebe as listas já carregadas e devolve
// os números do período escolhido, a comparação com o período anterior e o que pede atenção.

import type { ReportSale } from "@/services/reportsApi"
import type { Payable, PurchaseOrder, Quote, Receivable, SaleReturn, SellerGoal } from "@/services/erpApi"
import type { Product, ProductVariant } from "@/types/domain"

export type PeriodKey = "today" | "7d" | "30d" | "month"

export interface DashboardRange {
  key: PeriodKey
  from: string
  to: string
  prevFrom: string
  prevTo: string
  /** Primeiro dia que precisa vir do banco (período anterior, mês corrente e os 30 dias do giro). */
  loadFrom: string
  monthStart: string
  label: string
  prevLabel: string
}

export const PERIOD_TABS: Array<{ key: PeriodKey; label: string }> = [
  { key: "today", label: "Hoje" },
  { key: "7d", label: "7 dias" },
  { key: "30d", label: "30 dias" },
  { key: "month", label: "Este mês" },
]

export function addDays(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T12:00:00`)
  date.setDate(date.getDate() + days)
  return keyOf(date)
}

function keyOf(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}

export function dayKey(iso: string) {
  return keyOf(new Date(iso))
}

function minKey(...keys: string[]) {
  return keys.reduce((a, b) => (a < b ? a : b))
}

export function dashboardRange(key: PeriodKey, today: string): DashboardRange {
  const monthStart = `${today.slice(0, 7)}-01`
  let from = today
  let prevFrom = addDays(today, -1)
  let prevTo = addDays(today, -1)
  let label = "hoje"
  let prevLabel = "ontem"
  if (key === "7d" || key === "30d") {
    const days = key === "7d" ? 7 : 30
    from = addDays(today, -(days - 1))
    prevTo = addDays(from, -1)
    prevFrom = addDays(prevTo, -(days - 1))
    label = `últimos ${days} dias`
    prevLabel = `${days} dias anteriores`
  } else if (key === "month") {
    from = monthStart
    const prevMonth = new Date(`${monthStart}T12:00:00`)
    prevMonth.setMonth(prevMonth.getMonth() - 1)
    prevFrom = keyOf(prevMonth)
    // Mesmo pedaço do mês anterior (até o mesmo dia), para comparar o que é comparável.
    const lastOfPrev = addDays(monthStart, -1)
    const sameDay = `${prevFrom.slice(0, 8)}${today.slice(8, 10)}`
    prevTo = sameDay > lastOfPrev ? lastOfPrev : sameDay
    label = "este mês"
    prevLabel = "mesmo período do mês passado"
  }
  return {
    key,
    from,
    to: today,
    prevFrom,
    prevTo,
    loadFrom: minKey(prevFrom, monthStart, addDays(today, -29)),
    monthStart,
    label,
    prevLabel,
  }
}

const inRange = (day: string, from: string, to: string) => day >= from && day <= to

/** Variação em % (null quando não há base para comparar). */
export function delta(current: number, previous: number) {
  if (!previous) return null
  return ((current - previous) / previous) * 100
}

type SaleItemWithCost = NonNullable<ReportSale["sale_items"]>[number] & { unit_cost?: number | null }

export const PAYMENT_LABEL: Record<string, string> = {
  cash: "Dinheiro",
  pix: "Pix",
  debit_card: "Cartão de débito",
  credit_card: "Cartão de crédito",
  voucher: "Vale",
  other: "Outro",
  credit: "A prazo (crediário)",
}

export const ORDER_STAGES: Array<{ status: "awaiting_credit" | "approved" | "picking" | "checked"; label: string }> = [
  { status: "awaiting_credit", label: "Aguardando crédito" },
  { status: "approved", label: "Aprovado" },
  { status: "picking", label: "Em separação" },
  { status: "checked", label: "Conferido (faturar)" },
]

export interface Attention {
  key: string
  tone: "danger" | "warning"
  text: string
  to: string
}

export interface StockRow {
  id: string
  name: string
  stock: number
  minStock: number
  perDay: number
  coverDays: number | null
}

export interface DashboardInput {
  range: DashboardRange
  today: string
  sales: ReportSale[]
  products: Product[]
  variants: ProductVariant[]
  openReceivables: Receivable[]
  payables: Payable[]
  quotes: Quote[]
  purchaseOrders: PurchaseOrder[]
  returns: SaleReturn[]
  goals: SellerGoal[]
  branchId: string | null
}

interface Totals {
  revenue: number
  count: number
  ticket: number
  discounts: number
  units: number
  cost: number
  costedRevenue: number
  wholesale: number
}

function emptyTotals(): Totals {
  return { revenue: 0, count: 0, ticket: 0, discounts: 0, units: 0, cost: 0, costedRevenue: 0, wholesale: 0 }
}

export function buildRetailDashboard(input: DashboardInput) {
  const { range, today } = input
  const productById = new Map(input.products.map((p) => [p.id, p]))
  const variantById = new Map(input.variants.map((v) => [v.id, v]))
  const done = input.sales.filter((sale) => sale.status === "completed")

  const itemCost = (item: SaleItemWithCost) => {
    const variant = item.variant_id ? variantById.get(item.variant_id) : undefined
    const product = item.product_id ? productById.get(item.product_id) : undefined
    const unit = item.unit_cost ?? variant?.cost_price ?? product?.cost_price ?? null
    return unit == null ? null : Number(unit) * Number(item.quantity)
  }

  const current = done.filter((sale) => inRange(dayKey(sale.sold_at), range.from, range.to))
  const previous = done.filter((sale) => inRange(dayKey(sale.sold_at), range.prevFrom, range.prevTo))

  const totalsOf = (list: ReportSale[]) => {
    const t = emptyTotals()
    for (const sale of list) {
      const total = Number(sale.total_amount)
      t.revenue += total
      t.count += 1
      t.discounts += Number(sale.discount_amount)
      if (sale.sale_channel === "wholesale") t.wholesale += total
      const items = (sale.sale_items ?? []) as SaleItemWithCost[]
      const gross = items.reduce((sum, item) => sum + Number(item.total_amount), 0)
      let cost = 0
      let complete = items.length > 0
      for (const item of items) {
        t.units += Number(item.quantity)
        const c = itemCost(item)
        if (c == null) complete = false
        else cost += c
      }
      // Margem só das vendas com custo de todos os itens; o desconto da venda entra proporcional.
      if (complete && gross > 0) {
        t.cost += cost
        t.costedRevenue += total
      }
    }
    t.ticket = t.count ? t.revenue / t.count : 0
    return t
  }

  const now = totalsOf(current)
  const before = totalsOf(previous)
  const profit = now.costedRevenue - now.cost
  const margin = now.costedRevenue ? (profit / now.costedRevenue) * 100 : null
  const marginCoverage = now.revenue ? now.costedRevenue / now.revenue : 0

  // ------------------------------------------------ série: por dia (ou por hora, no dia de hoje)
  const series: Array<{ label: string; retail: number; wholesale: number }> = []
  if (range.key === "today") {
    const hours = Array.from({ length: 24 }, (_, h) => ({ label: `${String(h).padStart(2, "0")}h`, retail: 0, wholesale: 0 }))
    for (const sale of current) {
      const row = hours[new Date(sale.sold_at).getHours()]
      if (sale.sale_channel === "wholesale") row.wholesale += Number(sale.total_amount)
      else row.retail += Number(sale.total_amount)
    }
    const used = hours.map((h, i) => (h.retail || h.wholesale ? i : -1)).filter((i) => i >= 0)
    const first = Math.min(used[0] ?? 9, 9)
    const last = Math.max(used[used.length - 1] ?? 18, Math.min(new Date().getHours(), 23), 18)
    series.push(...hours.slice(first, last + 1))
  } else {
    const byDay = new Map<string, { retail: number; wholesale: number }>()
    for (let d = range.from; d <= range.to; d = addDays(d, 1)) byDay.set(d, { retail: 0, wholesale: 0 })
    for (const sale of current) {
      const row = byDay.get(dayKey(sale.sold_at))
      if (!row) continue
      if (sale.sale_channel === "wholesale") row.wholesale += Number(sale.total_amount)
      else row.retail += Number(sale.total_amount)
    }
    for (const [day, row] of byDay) series.push({ label: day, ...row })
  }

  // ------------------------------------------------ atacado x varejo
  const channels = (["retail", "wholesale"] as const).map((channel) => {
    const t = totalsOf(current.filter((sale) => (sale.sale_channel === "wholesale" ? "wholesale" : "retail") === channel))
    return {
      channel,
      label: channel === "wholesale" ? "Atacado" : "Varejo",
      revenue: t.revenue,
      count: t.count,
      ticket: t.ticket,
      units: t.units,
      margin: t.costedRevenue ? ((t.costedRevenue - t.cost) / t.costedRevenue) * 100 : null,
    }
  })

  // ------------------------------------------------ formas de pagamento (o que ficou sem pagamento é crediário)
  const payMap = new Map<string, number>()
  for (const sale of current) {
    let paid = 0
    for (const payment of sale.sale_payments ?? []) {
      if (payment.status === "cancelled") continue
      const value = Number(payment.amount) - Number(payment.change_amount ?? 0)
      paid += value
      payMap.set(payment.method, (payMap.get(payment.method) ?? 0) + value)
    }
    const open = Number(sale.total_amount) - paid
    if (open > 0.009) payMap.set("credit", (payMap.get("credit") ?? 0) + open)
  }
  const payments = Array.from(payMap, ([method, amount]) => ({ method, label: PAYMENT_LABEL[method] ?? method, amount }))
    .filter((row) => row.amount > 0.009)
    .sort((a, b) => b.amount - a.amount)

  // ------------------------------------------------ produtos e categorias do período
  const productRows = new Map<string, { key: string; name: string; units: number; revenue: number; cost: number; costed: number }>()
  const categoryRows = new Map<string, number>()
  for (const sale of current) {
    for (const item of (sale.sale_items ?? []) as SaleItemWithCost[]) {
      const key = item.product_id ?? item.product_name
      const product = item.product_id ? productById.get(item.product_id) : undefined
      const row = productRows.get(key) ?? { key, name: product?.name ?? item.product_name, units: 0, revenue: 0, cost: 0, costed: 0 }
      row.units += Number(item.quantity)
      row.revenue += Number(item.total_amount)
      const c = itemCost(item)
      if (c != null) {
        row.cost += c
        row.costed += Number(item.total_amount)
      }
      productRows.set(key, row)
      const category = product?.product_categories?.name ?? product?.category ?? "Sem categoria"
      categoryRows.set(category, (categoryRows.get(category) ?? 0) + Number(item.total_amount))
    }
  }
  const topProducts = Array.from(productRows.values())
    .map((row) => ({ ...row, margin: row.costed ? ((row.costed - row.cost) / row.costed) * 100 : null }))
    .sort((a, b) => b.revenue - a.revenue)
  const categories = Array.from(categoryRows, ([name, revenue]) => ({ name, revenue })).sort((a, b) => b.revenue - a.revenue)

  // ------------------------------------------------ clientes
  const customerRows = new Map<string, { id: string; name: string; revenue: number; count: number; wholesale: boolean; last: string }>()
  for (const sale of current) {
    if (!sale.customer_id) continue
    const row = customerRows.get(sale.customer_id) ?? {
      id: sale.customer_id,
      name: sale.customers?.name ?? sale.customer_name ?? "Cliente",
      revenue: 0,
      count: 0,
      wholesale: false,
      last: sale.sold_at,
    }
    row.revenue += Number(sale.total_amount)
    row.count += 1
    row.wholesale ||= sale.sale_channel === "wholesale"
    if (sale.sold_at > row.last) row.last = sale.sold_at
    customerRows.set(sale.customer_id, row)
  }
  const topCustomers = Array.from(customerRows.values()).sort((a, b) => b.revenue - a.revenue)
  const identified = current.filter((sale) => sale.customer_id).reduce((sum, sale) => sum + Number(sale.total_amount), 0)

  // ------------------------------------------------ vendedores (período) e meta do mês
  const monthSales = done.filter((sale) => inRange(dayKey(sale.sold_at), range.monthStart, today))
  const sellerRows = new Map<string, { id: string; name: string; revenue: number; count: number; month: number; goal: number | null }>()
  const sellerOf = (sale: ReportSale) => {
    const id = sale.user_profile_id ?? "none"
    let row = sellerRows.get(id)
    if (!row) {
      const goal = input.goals.find((g) => g.profile_id === id && g.month.slice(0, 7) === range.monthStart.slice(0, 7))
      row = { id, name: sale.user_profiles?.name ?? "Sem vendedor", revenue: 0, count: 0, month: 0, goal: goal ? Number(goal.target_amount) : null }
      sellerRows.set(id, row)
    }
    return row
  }
  for (const sale of current) {
    const row = sellerOf(sale)
    row.revenue += Number(sale.total_amount)
    row.count += 1
  }
  for (const sale of monthSales) sellerOf(sale).month += Number(sale.total_amount)
  const sellers = Array.from(sellerRows.values())
    .filter((row) => row.revenue > 0 || row.goal)
    .sort((a, b) => b.revenue - a.revenue || b.month - a.month)
  const monthGoal = input.goals
    .filter((g) => g.month.slice(0, 7) === range.monthStart.slice(0, 7))
    .reduce((sum, g) => sum + Number(g.target_amount), 0)
  const monthRevenue = monthSales.reduce((sum, sale) => sum + Number(sale.total_amount), 0)

  // ------------------------------------------------ estoque agora e giro dos últimos 30 dias
  const giroFrom = addDays(today, -29)
  const soldByProduct = new Map<string, number>()
  const soldByVariant = new Map<string, number>()
  for (const sale of done) {
    if (!inRange(dayKey(sale.sold_at), giroFrom, today)) continue
    for (const item of sale.sale_items ?? []) {
      if (item.product_id) soldByProduct.set(item.product_id, (soldByProduct.get(item.product_id) ?? 0) + Number(item.quantity))
      if (item.variant_id) soldByVariant.set(item.variant_id, (soldByVariant.get(item.variant_id) ?? 0) + Number(item.quantity))
    }
  }
  const variantsByProduct = new Map<string, ProductVariant[]>()
  for (const variant of input.variants) {
    if (!variant.active) continue
    const list = variantsByProduct.get(variant.product_id) ?? []
    list.push(variant)
    variantsByProduct.set(variant.product_id, list)
  }
  const tracked = input.products.filter(
    (p) => p.active && p.track_inventory !== false && (!input.branchId || !p.branch_id || p.branch_id === input.branchId)
  )
  let stockCost = 0
  let stockRetail = 0
  let stockUnits = 0
  const stockRows: StockRow[] = []
  for (const product of tracked) {
    const stock = Number(product.stock_quantity)
    const gridVariants = (variantsByProduct.get(product.id) ?? []).filter((v) => v.size || v.color)
    if (gridVariants.length) {
      for (const v of gridVariants) {
        const qty = Math.max(Number(v.stock_quantity), 0)
        stockCost += qty * Number(v.cost_price ?? product.cost_price ?? 0)
        stockRetail += qty * Number(v.price || product.price)
      }
    } else {
      stockCost += Math.max(stock, 0) * Number(product.cost_price ?? 0)
      stockRetail += Math.max(stock, 0) * Number(product.price)
    }
    stockUnits += Math.max(stock, 0)
    const perDay = (soldByProduct.get(product.id) ?? 0) / 30
    stockRows.push({
      id: product.id,
      name: product.name,
      stock,
      minStock: Number(product.min_stock_quantity ?? 0),
      perDay,
      coverDays: perDay > 0 ? Math.max(stock, 0) / perDay : null,
    })
  }
  const zeroed = stockRows.filter((r) => r.stock <= 0).sort((a, b) => b.perDay - a.perDay)
  const ending = stockRows
    .filter((r) => r.stock > 0 && ((r.coverDays != null && r.coverDays <= 10) || (r.minStock > 0 && r.stock <= r.minStock)))
    .sort((a, b) => (a.coverDays ?? 999) - (b.coverDays ?? 999))
  const stuck = stockRows.filter((r) => r.stock > 0 && r.perDay === 0).sort((a, b) => b.stock - a.stock)
  const gridOut = input.variants
    .filter((v) => v.active && (v.size || v.color) && Number(v.stock_quantity) <= 0 && (soldByVariant.get(v.id) ?? 0) > 0)
    .map((v) => ({
      id: v.id,
      name: productById.get(v.product_id)?.name ?? v.products?.name ?? "Produto",
      cell: [v.size, v.color].filter(Boolean).join(" / "),
      sold: soldByVariant.get(v.id) ?? 0,
    }))
    .sort((a, b) => b.sold - a.sold)

  // ------------------------------------------------ financeiro
  const openValue = (r: Receivable) => Number(r.amount) - Number(r.paid_amount ?? 0)
  const in7 = addDays(today, 7)
  const receivables = input.openReceivables.filter((r) => r.status === "open")
  const recOverdue = receivables.filter((r) => r.due_date < today)
  const recSoon = receivables.filter((r) => r.due_date >= today && r.due_date <= in7)
  const debtorMap = new Map<string, { name: string; amount: number; oldest: string }>()
  for (const r of recOverdue) {
    const row = debtorMap.get(r.customer_id) ?? { name: r.customers?.name ?? "Cliente", amount: 0, oldest: r.due_date }
    row.amount += openValue(r)
    if (r.due_date < row.oldest) row.oldest = r.due_date
    debtorMap.set(r.customer_id, row)
  }
  const payOpen = input.payables.filter((p) => p.status === "open")
  const payOverdue = payOpen.filter((p) => p.due_date < today)
  const paySoon = payOpen.filter((p) => p.due_date >= today && p.due_date <= in7)
  const sum = <T>(list: T[], value: (row: T) => number) => list.reduce((acc, row) => acc + value(row), 0)
  const finance = {
    receivableOpen: sum(receivables, openValue),
    receivableOverdue: sum(recOverdue, openValue),
    receivableOverdueCount: recOverdue.length,
    receivableSoon: sum(recSoon, openValue),
    debtors: Array.from(debtorMap.values()).sort((a, b) => b.amount - a.amount),
    payableOpen: sum(payOpen, (p) => Number(p.amount)),
    payableOverdue: sum(payOverdue, (p) => Number(p.amount)),
    payableOverdueCount: payOverdue.length,
    payableSoon: sum(paySoon, (p) => Number(p.amount)),
    payableSoonList: [...payOverdue, ...paySoon].sort((a, b) => a.due_date.localeCompare(b.due_date)),
  }

  // ------------------------------------------------ pedidos de venda e orçamentos (da filial escolhida)
  const quotes = input.quotes.filter((q) => !input.branchId || !q.branch_id || q.branch_id === input.branchId)
  const stages = ORDER_STAGES.map((stage) => {
    const list = quotes.filter((q) => q.order_status === stage.status)
    return { ...stage, count: list.length, value: sum(list, (q) => Number(q.total_amount)) }
  })
  const openQuotes = quotes.filter(
    (q) => !q.order_status && (q.status === "draft" || q.status === "sent") && (!q.valid_until || q.valid_until >= today)
  )
  const periodQuotes = quotes.filter((q) => inRange(dayKey(q.created_at), range.from, range.to))
  const converted = periodQuotes.filter((q) => q.order_status && q.order_status !== "cancelled")
  const orders = {
    stages,
    openCount: sum(stages, (s) => s.count),
    openValue: sum(stages, (s) => s.value),
    quotesOpen: openQuotes.length,
    quotesOpenValue: sum(openQuotes, (q) => Number(q.total_amount)),
    periodQuotes: periodQuotes.length,
    converted: converted.length,
    delivered: quotes.filter((q) => (q.order_status === "invoiced" || q.order_status === "delivered") && q.order_status_at && inRange(dayKey(q.order_status_at), range.from, range.to)).length,
  }

  // ------------------------------------------------ compras a chegar
  const openPos = input.purchaseOrders.filter((po) => po.status === "sent" || po.status === "partial")
  const remaining = (po: PurchaseOrder) =>
    po.purchase_order_items?.length
      ? sum(po.purchase_order_items, (i) => Math.max(Number(i.quantity) - Number(i.received_quantity ?? 0), 0) * Number(i.unit_cost))
      : Number(po.total_amount)
  const latePos = openPos.filter((po) => po.expected_date && po.expected_date < today)
  const purchases = {
    open: openPos.length,
    openValue: sum(openPos, remaining),
    late: latePos,
    next: openPos.filter((po) => !latePos.includes(po)).sort((a, b) => (a.expected_date ?? "9").localeCompare(b.expected_date ?? "9")),
    drafts: input.purchaseOrders.filter((po) => po.status === "draft").length,
  }

  // ------------------------------------------------ devoluções do período
  const periodReturns = input.returns.filter((r) => inRange(dayKey(r.created_at), range.from, range.to))
  const returns = {
    count: periodReturns.length,
    exchanges: periodReturns.filter((r) => r.kind === "exchange").length,
    refunded: sum(periodReturns, (r) => Number(r.refund_amount)),
  }

  // ------------------------------------------------ o que pede atenção agora
  const attention: Attention[] = []
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
  if (recOverdue.length)
    attention.push({ key: "rec", tone: "danger", text: `${plural(recOverdue.length, "parcela vencida", "parcelas vencidas")} a receber: ${money(finance.receivableOverdue)}`, to: "/app/finance" })
  if (stages[0].count)
    attention.push({ key: "credit", tone: "danger", text: `${plural(stages[0].count, "pedido parado", "pedidos parados")} aguardando liberação de crédito`, to: "/app/commercial" })
  if (stages[3].count)
    attention.push({ key: "bill", tone: "warning", text: `${plural(stages[3].count, "pedido conferido", "pedidos conferidos")} esperando faturar no PDV`, to: "/app/commercial" })
  if (zeroed.some((r) => r.perDay > 0))
    attention.push({ key: "zero", tone: "danger", text: `${plural(zeroed.filter((r) => r.perDay > 0).length, "produto que vende está zerado", "produtos que vendem estão zerados")}`, to: "/app/purchases" })
  if (gridOut.length)
    attention.push({ key: "grid", tone: "warning", text: `${plural(gridOut.length, "tamanho/cor esgotado", "tamanhos/cores esgotados")} que estavam vendendo`, to: "/app/pos/products" })
  if (ending.length)
    attention.push({ key: "ending", tone: "warning", text: `${plural(ending.length, "produto acaba", "produtos acabam")} em até 10 dias ou já está no mínimo`, to: "/app/purchases" })
  if (latePos.length)
    attention.push({ key: "po", tone: "warning", text: `${plural(latePos.length, "compra atrasada", "compras atrasadas")} do fornecedor`, to: "/app/purchases" })
  if (payOverdue.length)
    attention.push({ key: "pay", tone: "danger", text: `${plural(payOverdue.length, "conta vencida", "contas vencidas")} a pagar: ${money(finance.payableOverdue)}`, to: "/app/finance" })
  if (paySoon.length)
    attention.push({ key: "paysoon", tone: "warning", text: `${plural(paySoon.length, "conta vence", "contas vencem")} nos próximos 7 dias: ${money(finance.payableSoon)}`, to: "/app/finance" })

  return {
    totals: now,
    previous: before,
    profit,
    margin,
    marginCoverage,
    series,
    channels,
    payments,
    topProducts,
    categories,
    topCustomers,
    identifiedShare: now.revenue ? identified / now.revenue : 0,
    sellers,
    monthGoal,
    monthRevenue,
    stock: { cost: stockCost, retail: stockRetail, units: stockUnits, zeroed, ending, stuck, gridOut, products: tracked.length },
    finance,
    orders,
    purchases,
    returns,
    attention,
  }
}

export type RetailDashboardData = ReturnType<typeof buildRetailDashboard>
