// Relatório do salão: comandas, tempo de preparo, garçons e horários do período.

import type { PrepStation, TableOrder, TableOrderItem } from "@/services/tablesApi"

import { activeItems, orderSubtotal, serviceFee } from "./tableMath"

export type ReportTableOrder = TableOrder & { sales?: { total_amount: number | string | null } | null }

/** Acima disso (do pedido ao pronto) conta como atrasado, igual à tela da cozinha. */
export const LATE_MINUTES = 25

const minutes = (from: string | null, to: string | null) =>
  from && to ? Math.max(0, (new Date(to).getTime() - new Date(from).getTime()) / 60_000) : null

const avg = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null)

const round2 = (value: number) => Math.round(value * 100) / 100

/** Valor cobrado: o da venda quando dá para ler; senão consumo + taxa (sem desconto). */
export function orderRevenue(order: ReportTableOrder) {
  const sale = order.sales?.total_amount
  if (sale != null && Number.isFinite(Number(sale))) return Number(sale)
  const subtotal = orderSubtotal(order)
  return round2(subtotal + serviceFee(subtotal, Number(order.service_fee_pct ?? 0)))
}

export function orderFee(order: ReportTableOrder) {
  return serviceFee(orderSubtotal(order), Number(order.service_fee_pct ?? 0))
}

export interface PrepStats {
  count: number
  /** Do pedido até começar o preparo. */
  wait: number | null
  /** Do início do preparo até ficar pronto. */
  prep: number | null
  /** Do pedido até ficar pronto. */
  total: number | null
  late: number
}

function prepStats(items: TableOrderItem[]): PrepStats {
  const done = items.filter((item) => item.ready_at)
  const totals = done.map((item) => minutes(item.created_at, item.ready_at) as number)
  return {
    count: done.length,
    wait: avg(done.flatMap((item) => (item.started_at ? [minutes(item.created_at, item.started_at) as number] : []))),
    prep: avg(done.flatMap((item) => (item.started_at ? [minutes(item.started_at, item.ready_at) as number] : []))),
    total: avg(totals),
    late: totals.filter((value) => value > LATE_MINUTES).length,
  }
}

export function buildSalonReport(orders: ReportTableOrder[]) {
  const closed = orders.filter((order) => order.status === "closed")
  const cancelledOrders = orders.filter((order) => order.status === "cancelled")
  const revenue = round2(closed.reduce((sum, order) => sum + orderRevenue(order), 0))
  const fees = round2(closed.reduce((sum, order) => sum + orderFee(order), 0))
  const guests = closed.reduce((sum, order) => sum + order.guests, 0)
  const stays = closed.flatMap((order) => {
    const value = minutes(order.opened_at, order.closed_at)
    return value == null ? [] : [value]
  })
  const allItems = orders.flatMap((order) => order.table_order_items)
  const cancelledItems = allItems.filter((item) => item.status === "cancelled")
  const closedItems = closed.flatMap((order) => activeItems(order))

  // Preparo: só itens que passaram pela cozinha/bar e foram marcados prontos.
  const stationItems = allItems.filter((item) => item.station !== "none" && item.status !== "cancelled")
  const stations = (["kitchen", "bar"] as const)
    .map((station) => ({ station, ...prepStats(stationItems.filter((item) => item.station === station)) }))
    .filter((row) => row.count > 0)

  // Pratos: mais pedidos nas comandas fechadas, com o tempo médio até ficar pronto.
  const dishMap = new Map<string, { name: string; station: PrepStation; quantity: number; revenue: number; items: TableOrderItem[] }>()
  for (const item of closedItems) {
    const key = item.product_id ?? item.product_name
    const row = dishMap.get(key) ?? { name: item.product_name, station: item.station, quantity: 0, revenue: 0, items: [] }
    row.quantity += item.quantity
    row.revenue = round2(row.revenue + item.quantity * item.unit_price)
    row.items.push(item)
    dishMap.set(key, row)
  }
  const dishes = [...dishMap.values()]
    .map(({ items, ...row }) => ({ ...row, ...prepStats(items.filter((item) => item.station !== "none")) }))
    .sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue)

  // Garçons: quem abriu a comanda responde por ela.
  const waiterMap = new Map<string, { name: string; orders: number; guests: number; revenue: number; fees: number; cancelled: number }>()
  for (const order of orders) {
    const name = order.opened_by_name?.trim() || "Sem nome"
    const row = waiterMap.get(name) ?? { name, orders: 0, guests: 0, revenue: 0, fees: 0, cancelled: 0 }
    row.cancelled += order.table_order_items.filter((item) => item.status === "cancelled").length
    if (order.status === "closed") {
      row.orders += 1
      row.guests += order.guests
      row.revenue = round2(row.revenue + orderRevenue(order))
      row.fees = round2(row.fees + orderFee(order))
    }
    waiterMap.set(name, row)
  }
  const waiters = [...waiterMap.values()]
    .map((row) => ({ ...row, ticket: row.orders ? round2(row.revenue / row.orders) : 0 }))
    .sort((a, b) => b.revenue - a.revenue)

  // Horário: comandas fechadas pela hora em que a mesa foi aberta.
  const hourMap = new Map<number, { hour: number; orders: number; guests: number; revenue: number }>()
  for (const order of closed) {
    const hour = new Date(order.opened_at).getHours()
    const row = hourMap.get(hour) ?? { hour, orders: 0, guests: 0, revenue: 0 }
    row.orders += 1
    row.guests += order.guests
    row.revenue = round2(row.revenue + orderRevenue(order))
    hourMap.set(hour, row)
  }
  const hours = [...hourMap.values()].sort((a, b) => a.hour - b.hour)

  return {
    closed: closed.length,
    cancelledOrders: cancelledOrders.length,
    revenue,
    fees,
    guests,
    ticket: closed.length ? round2(revenue / closed.length) : 0,
    perGuest: guests ? round2(revenue / guests) : 0,
    stay: avg(stays),
    cancelledItems: cancelledItems.length,
    cancelledValue: round2(cancelledItems.reduce((sum, item) => sum + item.quantity * item.unit_price, 0)),
    stations,
    dishes,
    waiters,
    hours,
    cancellations: cancelledItems
      .map((item) => ({
        ...item,
        order: orders.find((order) => order.id === item.order_id) ?? null,
      }))
      .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? "")),
  }
}

/** "12 min", "1h 05min"; vazio quando não há dado. */
export function minutesLabel(value: number | null) {
  if (value == null) return "—"
  const total = Math.round(value)
  if (total < 60) return `${total} min`
  return `${Math.floor(total / 60)}h ${String(total % 60).padStart(2, "0")}min`
}
