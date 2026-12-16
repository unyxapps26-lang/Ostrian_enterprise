// Contas da comanda e da cozinha. O banco refaz a conta ao fechar; aqui é para a tela.

import type { TableOrder, TableOrderItem } from "@/services/tablesApi"

const round2 = (value: number) => Math.round(value * 100) / 100

export function activeItems(order: Pick<TableOrder, "table_order_items">) {
  return order.table_order_items.filter((item) => item.status !== "cancelled")
}

export function orderSubtotal(order: Pick<TableOrder, "table_order_items">) {
  return round2(activeItems(order).reduce((sum, item) => sum + round2(item.quantity * item.unit_price), 0))
}

export function serviceFee(subtotal: number, pct: number) {
  if (!Number.isFinite(pct) || pct <= 0) return 0
  return round2((subtotal * pct) / 100)
}

export function billTotal(subtotal: number, pct: number, discount: number) {
  return round2(subtotal + serviceFee(subtotal, pct) - (Number.isFinite(discount) ? discount : 0))
}

/** Valor por pessoa, arredondado para cima no centavo (ninguém paga a menos). */
export function perPerson(total: number, people: number) {
  if (people <= 1) return total
  return Math.ceil((total / people) * 100) / 100
}

/** Divide o total em partes iguais, em centavos, sem sobrar nem faltar (os centavos extras vão nas primeiras). */
export function splitEvenly(total: number, parts: number): number[] {
  const n = Math.max(1, Math.floor(parts))
  const cents = Math.round(total * 100)
  const base = Math.floor(cents / n)
  const rest = cents - base * n
  return Array.from({ length: n }, (_, i) => (base + (i < rest ? 1 : 0)) / 100)
}

export function minutesSince(iso: string, now = Date.now()) {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000))
}

export function elapsedLabel(minutes: number) {
  if (minutes < 60) return `${minutes} min`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`
}

/** Itens que ainda estão na cozinha/bar (aguardando, preparando ou prontos para levar). */
export function kitchenPending(item: TableOrderItem) {
  return item.station !== "none" && (item.status === "pending" || item.status === "preparing" || item.status === "ready")
}

/** Nome da comanda nas telas: "Mesa 04", "Senha 12 · João", "Retirada · Maria 19:30". */
export function orderTitle(order: Pick<TableOrder, "service_type" | "label" | "code" | "customer_name" | "pickup_at">) {
  if (order.service_type === "counter") {
    return order.customer_name ? `Senha ${order.code} · ${order.customer_name}` : `Senha ${order.code}`
  }
  if (order.service_type === "delivery") {
    return order.customer_name ? `Delivery · ${order.customer_name}` : `Delivery ${order.code}`
  }
  if (order.service_type === "pickup") {
    const time = order.pickup_at
      ? new Date(order.pickup_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
      : ""
    return ["Retirada", [order.customer_name, time].filter(Boolean).join(" ")].filter(Boolean).join(" · ")
  }
  return order.label
}

/** Minutos até o horário de retirada (negativo = atrasado). */
export function minutesUntil(iso: string, now = Date.now()) {
  return Math.round((new Date(iso).getTime() - now) / 60000)
}

/** Situação da mesa no mapa. */
export type TableState = "free" | "occupied" | "ready" | "bill"

export function tableState(order: TableOrder | undefined): TableState {
  if (!order) return "free"
  if (order.status === "bill_requested") return "bill"
  if (order.table_order_items.some((item) => item.status === "ready")) return "ready"
  return "occupied"
}

/** Tempo de espera na cozinha: até 15 min normal, até 25 atenção, depois atrasado. */
export function waitTone(minutes: number): "" | "warning" | "danger" {
  if (minutes > 25) return "danger"
  if (minutes > 15) return "warning"
  return ""
}

/**
 * Impressão automática da cozinha: itens que chegaram depois da última olhada (`seen`),
 * ainda aguardando e da estação desta tela. Um grupo por comanda.
 */
export function unseenKitchenItems(
  orders: TableOrder[],
  seen: ReadonlySet<string>,
  station: "kitchen" | "bar" | "all"
) {
  return orders
    .map((order) => ({
      order,
      items: order.table_order_items.filter(
        (item) =>
          !seen.has(item.id) &&
          item.status === "pending" &&
          item.station !== "none" &&
          (station === "all" || item.station === station)
      ),
    }))
    .filter((group) => group.items.length > 0)
}

/** Situação do pedido de balcão/retirada (o card não é de mesa, então o texto muda). */
export function takeawayStatus(order: TableOrder) {
  const items = order.table_order_items.filter((item) => item.status !== "cancelled")
  if (order.status === "bill_requested") return "Conta pedida"
  if (items.length === 0) return "Sem itens"
  if (items.some((item) => item.status === "ready")) return "Pronto"
  if (items.some((item) => kitchenPending(item))) return "Na cozinha"
  return "Entregue"
}
