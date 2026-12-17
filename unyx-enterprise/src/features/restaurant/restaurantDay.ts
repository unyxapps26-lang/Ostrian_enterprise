// Dia do restaurante: o que está acontecendo agora no salão, na cozinha e no caixa.
// Usado no Início, no Dashboard e nos Alertas quando a empresa é restaurante.

import type { OnlineOrder, Reservation, RestaurantTable, TableCall, TableOrder } from "@/services/tablesApi"

import { LATE_MINUTES } from "./salonReport"
import { kitchenPending, minutesSince, orderSubtotal, orderTitle } from "./tableMath"

const round2 = (value: number) => Math.round(value * 100) / 100

/** Venda do dia (só o que entra na conta do faturamento). */
export interface DaySale {
  total_amount: number | string | null
  status: string
  sold_at?: string | null
}

export interface HourSales {
  hour: number
  revenue: number
  count: number
}

/**
 * Vendas por hora do dia (horário do aparelho). Vai da primeira hora com venda (ou 11h)
 * até a hora atual (ou a última venda), para o gráfico não ter 24 colunas vazias.
 */
export function salesByHour(sales: DaySale[], now: number): HourSales[] {
  const map = new Map<number, HourSales>()
  for (const sale of sales) {
    if (sale.status !== "completed" || !sale.sold_at) continue
    const hour = new Date(sale.sold_at).getHours()
    const row = map.get(hour) ?? { hour, revenue: 0, count: 0 }
    row.revenue = round2(row.revenue + Number(sale.total_amount ?? 0))
    row.count += 1
    map.set(hour, row)
  }
  const hours = [...map.keys()]
  const nowHour = new Date(now).getHours()
  const first = Math.min(11, ...hours)
  const last = Math.max(Math.max(first, nowHour), ...hours)
  return Array.from({ length: last - first + 1 }, (_, i) => map.get(first + i) ?? { hour: first + i, revenue: 0, count: 0 })
}

export interface RestaurantDayInput {
  tables: RestaurantTable[]
  openOrders: TableOrder[]
  closedOrders: TableOrder[]
  sales: DaySale[]
  reservations: Reservation[]
  onlineOrders: OnlineOrder[]
  calls: TableCall[]
  /** null = não se sabe (consulta falhou ou sem permissão): não gera aviso de caixa. */
  cashOpen: boolean | null
  now: number
}

export type RestaurantAlertSeverity = "danger" | "warn"

export interface RestaurantAlert {
  key: string
  severity: RestaurantAlertSeverity
  title: string
  detail: string
  to: string
  /** Minutos de espera, para ordenar (mais antigo primeiro dentro da mesma gravidade). */
  minutes: number
}

/** Pronto e ninguém levou: a partir daqui vira aviso. */
export const READY_WAIT_MINUTES = 5
/** Chamado da mesa sem resposta: a partir daqui fica vermelho. */
export const CALL_DANGER_MINUTES = 5
/** Reserva que não chegou: tolerância antes do aviso. */
export const RESERVATION_LATE_MINUTES = 15

export function buildRestaurantDay(input: RestaurantDayInput) {
  const { tables, openOrders, closedOrders, sales, reservations, onlineOrders, calls, now } = input
  const tableIds = new Set(tables.map((table) => table.id))

  // Salão: mesa ocupada = comanda aberta numa mesa que existe no cadastro.
  const tableOrders = openOrders.filter((order) => order.table_id && tableIds.has(order.table_id))
  const occupiedIds = new Set(tableOrders.map((order) => order.table_id as string))
  const guestsNow = tableOrders.reduce((sum, order) => sum + (order.guests || 0), 0)
  const billRequested = openOrders.filter((order) => order.status === "bill_requested")
  const openValue = round2(openOrders.reduce((sum, order) => sum + orderSubtotal(order), 0))
  const takeaway = {
    counter: openOrders.filter((order) => !tableOrders.includes(order) && order.service_type !== "pickup" && order.service_type !== "delivery").length,
    pickup: openOrders.filter((order) => order.service_type === "pickup").length,
    delivery: openOrders.filter((order) => order.service_type === "delivery").length,
  }

  // Cozinha e bar: o que ainda não ficou pronto e o que está pronto esperando o garçom.
  const queue = openOrders.flatMap((order) =>
    order.table_order_items
      .filter((item) => kitchenPending(item) && item.status !== "ready")
      .map((item) => ({ order, item, wait: minutesSince(item.created_at, now) }))
  )
  const ready = openOrders.flatMap((order) =>
    order.table_order_items
      .filter((item) => item.station !== "none" && item.status === "ready")
      .map((item) => ({ order, item, wait: minutesSince(item.ready_at ?? item.created_at, now) }))
  )
  const late = queue.filter((entry) => entry.wait > LATE_MINUTES)
  const oldestWait = queue.reduce((max, entry) => Math.max(max, entry.wait), 0)

  // Vendas do dia: tudo o que fechou no caixa (PDV, mesas, balcão e entregas).
  const completed = sales.filter((sale) => sale.status === "completed")
  const revenue = round2(completed.reduce((sum, sale) => sum + Number(sale.total_amount ?? 0), 0))
  const closedTables = closedOrders.filter((order) => order.status === "closed")
  const guestsServed = closedTables.reduce((sum, order) => sum + (order.guests || 0), 0)

  // Reservas de hoje ainda por chegar.
  const booked = reservations
    .filter((reservation) => reservation.status === "booked")
    .sort((a, b) => a.reserved_for.localeCompare(b.reserved_for))
  const nextReservation = booked.find((r) => new Date(r.reserved_for).getTime() >= now - RESERVATION_LATE_MINUTES * 60000) ?? null
  const lateReservations = booked.filter(
    (r) => now - new Date(r.reserved_for).getTime() > RESERVATION_LATE_MINUTES * 60000
  )

  return {
    tables: { total: tables.length, occupied: occupiedIds.size, guestsNow },
    orders: { open: openOrders.length, billRequested: billRequested.length, openValue, ...takeaway },
    kitchen: { queue: queue.length, ready: ready.length, late: late.length, oldestWait },
    sales: {
      revenue,
      count: completed.length,
      ticket: completed.length ? round2(revenue / completed.length) : 0,
      closedTables: closedTables.length,
      guestsServed,
      byHour: salesByHour(sales, now),
    },
    reservations: { remaining: booked.length, next: nextReservation, late: lateReservations.length },
    online: { pending: onlineOrders.length, calls: calls.length },
    alerts: restaurantAlerts({ ...input, late, ready, billRequested, lateReservations }),
  }
}

export type RestaurantDay = ReturnType<typeof buildRestaurantDay>

type Entry = { order: TableOrder; wait: number }

function restaurantAlerts(
  input: RestaurantDayInput & {
    late: Entry[]
    ready: Entry[]
    billRequested: TableOrder[]
    lateReservations: Reservation[]
  }
): RestaurantAlert[] {
  const { now } = input
  const alerts: RestaurantAlert[] = []
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

  // Pratos atrasados: um aviso por comanda, com o mais antigo.
  for (const [order, entries] of groupByOrder(input.late)) {
    const oldest = Math.max(...entries.map((entry) => entry.wait))
    alerts.push({
      key: `late-${order.id}`,
      severity: "danger",
      title: `${orderTitle(order)}: ${plural(entries.length, "item atrasado", "itens atrasados")}`,
      detail: `Pedido há ${oldest} min na cozinha/bar (limite ${LATE_MINUTES} min).`,
      to: "/app/pos/kitchen",
      minutes: oldest,
    })
  }

  for (const call of input.calls) {
    const wait = minutesSince(call.created_at, now)
    alerts.push({
      key: `call-${call.id}`,
      severity: wait >= CALL_DANGER_MINUTES ? "danger" : "warn",
      title: `${call.table_label} ${call.kind === "bill" ? "pediu a conta" : "chamou o garçom"}`,
      detail: wait === 0 ? "Agora mesmo." : `Esperando há ${wait} min.`,
      to: "/app/pos/tables",
      minutes: wait,
    })
  }

  if (input.onlineOrders.length > 0) {
    const wait = Math.max(...input.onlineOrders.map((order) => minutesSince(order.created_at, now)))
    alerts.push({
      key: "online",
      severity: wait >= CALL_DANGER_MINUTES ? "danger" : "warn",
      title: `${plural(input.onlineOrders.length, "pedido pelo celular", "pedidos pelo celular")} aguardando aceite`,
      detail: `O mais antigo chegou há ${wait} min.`,
      to: "/app/pos/tables",
      minutes: wait,
    })
  }

  for (const [order, entries] of groupByOrder(input.ready.filter((entry) => entry.wait >= READY_WAIT_MINUTES))) {
    const oldest = Math.max(...entries.map((entry) => entry.wait))
    alerts.push({
      key: `ready-${order.id}`,
      severity: "warn",
      title: `${orderTitle(order)}: ${plural(entries.length, "item pronto", "itens prontos")} para levar`,
      detail: `Pronto há ${oldest} min esperando o garçom.`,
      to: "/app/pos/tables",
      minutes: oldest,
    })
  }

  for (const order of input.billRequested) {
    // Pediu a conta pelo QR: o chamado acima já avisa.
    if (input.calls.some((call) => call.kind === "bill" && call.table_id && call.table_id === order.table_id)) continue
    alerts.push({
      key: `bill-${order.id}`,
      severity: "warn",
      title: `${orderTitle(order)} pediu a conta`,
      detail: `Comanda aberta há ${minutesSince(order.opened_at, now)} min. Feche no caixa.`,
      to: "/app/pos/tables",
      minutes: 0,
    })
  }

  // Retirada e entrega que passaram do horário combinado.
  for (const order of input.openOrders) {
    if ((order.service_type !== "pickup" && order.service_type !== "delivery") || !order.pickup_at) continue
    if (order.service_type === "delivery" && order.dispatched_at) continue
    const over = minutesSince(order.pickup_at, now)
    if (new Date(order.pickup_at).getTime() >= now || over < 1) continue
    alerts.push({
      key: `due-${order.id}`,
      severity: over >= 15 ? "danger" : "warn",
      title: `${orderTitle(order)} passou do horário`,
      detail:
        order.service_type === "delivery"
          ? `Entrega prevista há ${over} min e ainda não saiu.`
          : `Retirada combinada há ${over} min.`,
      to: order.service_type === "delivery" ? "/app/deliveries" : "/app/pos/tables",
      minutes: over,
    })
  }

  for (const reservation of input.lateReservations) {
    const over = minutesSince(reservation.reserved_for, now)
    alerts.push({
      key: `res-${reservation.id}`,
      severity: "warn",
      title: `Reserva de ${reservation.customer_name} não chegou`,
      detail: `Marcada para ${new Date(reservation.reserved_for).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} (${over} min atrás). Marque Chegou ou Não veio.`,
      to: "/app/pos/tables",
      minutes: over,
    })
  }

  if (input.cashOpen === false && input.openOrders.length > 0) {
    alerts.push({
      key: "cash-closed",
      severity: "danger",
      title: "Caixa fechado com comandas abertas",
      detail: `${plural(input.openOrders.length, "comanda aberta", "comandas abertas")}: sem caixa aberto não dá para fechar a conta.`,
      to: "/app/pos/cash",
      minutes: 0,
    })
  }

  return alerts.sort(
    (a, b) => Number(b.severity === "danger") - Number(a.severity === "danger") || b.minutes - a.minutes
  )
}

function groupByOrder(entries: Entry[]) {
  const map = new Map<TableOrder, Entry[]>()
  for (const entry of entries) map.set(entry.order, [...(map.get(entry.order) ?? []), entry])
  return map
}
