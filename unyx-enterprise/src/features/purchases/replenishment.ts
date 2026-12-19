// Sugestão de reposição: o que comprar, quanto e de quem, a partir do estoque atual, do que já está
// pedido ao fornecedor, do ritmo de saída recente e do mínimo/máximo do cadastro.
//
// Regra (explicada na tela):
// - Ponto de pedido = estoque mínimo do cadastro; sem mínimo, 7 dias de venda.
// - Entra na lista quando estoque + já pedido ≤ ponto de pedido.
// - Repor até o máximo do cadastro; sem máximo, até o ponto de pedido + os dias de cobertura escolhidos.
// - A quantidade sobe para a embalagem de compra (a maior embalagem cadastrada do produto).

import type { PurchaseOrder, ProductPackaging } from "@/services/erpApi"
import type { Product } from "@/types/domain"

export const SAFETY_DAYS = 7
const FRACTIONAL_UNITS = new Set(["kg", "g", "l", "lt", "ml", "m", "m2", "m²", "m3", "m³"])

export interface LastPurchase {
  supplierId: string
  supplierName: string
  unitCost: number
  orderedAt: string
}

export interface ReplenishRow {
  product: Product
  stock: number
  onOrder: number
  daily: number
  coverage: number | null
  reorderPoint: number
  target: number
  suggested: number
  packUnits: number | null
  packName: string | null
  reason: string
  lastPurchase: LastPurchase | null
  unitCost: number | null
}

const OPEN_ORDER = new Set(["draft", "sent", "partial"])

/** Quanto de cada produto já foi pedido e ainda não chegou. */
export function onOrderByProduct(orders: PurchaseOrder[]) {
  const map = new Map<string, number>()
  for (const order of orders) {
    if (!OPEN_ORDER.has(order.status)) continue
    for (const item of order.purchase_order_items ?? []) {
      const rest = Number(item.quantity) - Number(item.received_quantity)
      if (item.product_id && rest > 0) map.set(item.product_id, (map.get(item.product_id) ?? 0) + rest)
    }
  }
  return map
}

/** Último fornecedor e custo de cada produto, pelo pedido de compra mais recente (não cancelado). */
export function lastPurchaseByProduct(orders: PurchaseOrder[]) {
  const map = new Map<string, LastPurchase>()
  const sorted = [...orders].filter((o) => o.status !== "cancelled").sort((a, b) => b.created_at.localeCompare(a.created_at))
  for (const order of sorted) {
    for (const item of order.purchase_order_items ?? []) {
      if (!item.product_id || map.has(item.product_id)) continue
      map.set(item.product_id, {
        supplierId: order.supplier_id,
        supplierName: order.suppliers?.name ?? "Fornecedor",
        unitCost: Number(item.unit_cost),
        orderedAt: order.created_at,
      })
    }
  }
  return map
}

/** Maior embalagem ativa (mais de 1 unidade) de cada produto: é como se compra do fornecedor. */
export function purchasePackByProduct(packagings: ProductPackaging[]) {
  const map = new Map<string, { units: number; name: string }>()
  for (const pack of packagings) {
    if (!pack.active || !(Number(pack.units) > 1)) continue
    const current = map.get(pack.product_id)
    if (!current || Number(pack.units) > current.units) map.set(pack.product_id, { units: Number(pack.units), name: pack.name })
  }
  return map
}

function roundUp(value: number, unit: string | null | undefined) {
  if (FRACTIONAL_UNITS.has((unit ?? "").trim().toLowerCase())) return Math.ceil(value * 1000) / 1000
  return Math.ceil(value - 1e-9)
}

export function buildReplenishment(input: {
  products: Product[]
  outByProduct: Map<string, number>
  windowDays: number
  coverDays: number
  onOrder: Map<string, number>
  packs: Map<string, { units: number; name: string }>
  lastPurchase: Map<string, LastPurchase>
}): ReplenishRow[] {
  const windowDays = Math.max(1, input.windowDays)
  const coverDays = Math.max(1, input.coverDays)
  const rows: ReplenishRow[] = []

  for (const product of input.products) {
    if (product.active === false || !product.track_inventory) continue
    const stock = Number(product.stock_quantity ?? 0)
    const onOrder = input.onOrder.get(product.id) ?? 0
    const daily = (input.outByProduct.get(product.id) ?? 0) / windowDays
    const min = Number(product.min_stock_quantity ?? 0) > 0 ? Number(product.min_stock_quantity) : null
    const max = Number(product.max_stock_quantity ?? 0) > 0 ? Number(product.max_stock_quantity) : null

    const reorderPoint = min ?? daily * SAFETY_DAYS
    const available = stock + onOrder
    if (!(reorderPoint > 0) || available > reorderPoint) continue

    const target = max != null && max > reorderPoint ? max : reorderPoint + daily * coverDays
    let suggested = roundUp(Math.max(0, target - available), product.unit)
    const pack = input.packs.get(product.id) ?? null
    if (pack && suggested > 0) suggested = Math.ceil(suggested / pack.units - 1e-9) * pack.units
    if (!(suggested > 0)) continue

    const reason =
      stock <= 0
        ? "Zerado"
        : min != null
          ? `Abaixo do mínimo (${formatNumber(min)})`
          : `Menos de ${SAFETY_DAYS} dias de venda`

    const lastPurchase = input.lastPurchase.get(product.id) ?? null
    const unitCost = lastPurchase?.unitCost ?? (product.cost_price == null ? null : Number(product.cost_price))

    rows.push({
      product,
      stock,
      onOrder,
      daily,
      coverage: daily > 0 ? Math.max(0, stock) / daily : null,
      reorderPoint,
      target,
      suggested,
      packUnits: pack?.units ?? null,
      packName: pack?.name ?? null,
      reason,
      lastPurchase,
      unitCost,
    })
  }

  // Zerados primeiro, depois quem acaba antes.
  return rows.sort((a, b) => {
    const zeroA = a.stock <= 0 ? 0 : 1
    const zeroB = b.stock <= 0 ? 0 : 1
    if (zeroA !== zeroB) return zeroA - zeroB
    const covA = a.coverage ?? Number.POSITIVE_INFINITY
    const covB = b.coverage ?? Number.POSITIVE_INFINITY
    if (covA !== covB) return covA - covB
    return a.product.name.localeCompare(b.product.name)
  })
}

/** Junta as linhas escolhidas por fornecedor: um pedido de compra (rascunho) para cada um. */
export function groupBySupplier<T extends { supplierId: string }>(lines: T[]) {
  const map = new Map<string, T[]>()
  for (const line of lines) {
    if (!line.supplierId) continue
    map.set(line.supplierId, [...(map.get(line.supplierId) ?? []), line])
  }
  return map
}

function formatNumber(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/\.?0+$/, "").replace(".", ",")
}
