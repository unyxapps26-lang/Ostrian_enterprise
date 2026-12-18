// Pedido de venda (Fase 3 do Atacado/Varejo): etapas, o que cada etapa permite e a reserva de estoque.
// As mesmas transições são conferidas no banco (set_sales_order_status em supabase/retail_sales_orders.sql).

import type { ProductPackaging, Quote, SalesOrderStatus } from "@/services/erpApi"

export const ORDER_STATUS_LABEL: Record<SalesOrderStatus, string> = {
  awaiting_credit: "Aguardando crédito",
  approved: "A separar",
  picking: "Em separação",
  checked: "Conferido",
  invoiced: "Faturado",
  delivered: "Entregue",
  cancelled: "Cancelado",
}

export const ORDER_STATUS_ORDER: SalesOrderStatus[] = [
  "awaiting_credit",
  "approved",
  "picking",
  "checked",
  "invoiced",
  "delivered",
  "cancelled",
]

/** Etapas em que a mercadoria fica reservada para o pedido (ainda não saiu do estoque). */
const RESERVING: SalesOrderStatus[] = ["awaiting_credit", "approved", "picking", "checked"]

export function isOrderOpen(status: SalesOrderStatus | null | undefined) {
  return Boolean(status && RESERVING.includes(status))
}

/** Pode faturar (abrir no PDV) a partir de liberado, em separação ou conferido. */
export function canInvoice(status: SalesOrderStatus | null | undefined) {
  return status === "approved" || status === "picking" || status === "checked"
}

export function canCancel(status: SalesOrderStatus | null | undefined) {
  return isOrderOpen(status)
}

/** Quanto de cada produto está reservado em pedidos abertos (fora o pedido informado). */
export function reservedByProduct(orders: Pick<Quote, "id" | "order_status" | "quote_items">[], exceptOrderId?: string) {
  const reserved = new Map<string, number>()
  for (const order of orders) {
    if (order.id === exceptOrderId || !isOrderOpen(order.order_status)) continue
    for (const item of order.quote_items ?? []) {
      if (!item.product_id) continue
      reserved.set(item.product_id, (reserved.get(item.product_id) ?? 0) + Number(item.quantity))
    }
  }
  return reserved
}

/**
 * Quantidade em embalagens para a separação: 30 un com caixa de 12 = "2 Caixa + 6 un".
 * Usa a maior embalagem que cabe; sem embalagem, só a quantidade.
 */
export function packBreakdown(
  quantity: number,
  unit: string,
  packs: Pick<ProductPackaging, "name" | "units" | "active">[]
) {
  const usable = packs.filter((pack) => pack.active !== false && Number(pack.units) > 1).sort((a, b) => Number(b.units) - Number(a.units))
  let rest = quantity
  const parts: string[] = []
  for (const pack of usable) {
    const count = Math.floor((rest + 1e-9) / Number(pack.units))
    if (count > 0) {
      parts.push(`${count} ${pack.name}`)
      rest = Math.round((rest - count * Number(pack.units)) * 1000) / 1000
    }
  }
  if (parts.length === 0) return null
  if (rest > 0) parts.push(`${formatNumber(rest)} ${unit}`)
  return parts.join(" + ")
}

function formatNumber(value: number) {
  return Number.isInteger(value) ? String(value) : value.toLocaleString("pt-BR", { maximumFractionDigits: 3 })
}
