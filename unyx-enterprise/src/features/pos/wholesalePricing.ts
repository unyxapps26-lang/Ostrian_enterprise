// Preço de atacado no PDV (Fase 2 do Atacado/Varejo).
// - Tabela da venda: a do cliente, se tiver; senão, no canal Atacado, a primeira tabela de atacado ativa.
// - Faixa por quantidade: na tabela vale a maior quantidade mínima atingida (priceFor do Comercial).
// - Embalagem com preço (caixa c/ 12 = R$ 50): a partir dessas unidades, o preço da unidade é o da caixa.
// - Entre tabela e embalagem vale o menor preço; sem nenhum dos dois, o preço do cadastro.

import { priceFor } from "@/features/commercial/pricing"
import type { PriceTable, ProductPackaging, ProductPrice } from "@/services/erpApi"

export type PriceSource =
  | { kind: "table"; tableName: string; minQuantity: number }
  | { kind: "pack"; packName: string; units: number; packPrice: number }

type TierRow = Pick<ProductPrice, "product_id" | "price_table_id" | "min_quantity" | "price">
type PackRow = Pick<ProductPackaging, "product_id" | "name" | "units" | "price" | "active">

const round2 = (value: number) => Math.round(value * 100) / 100

/** Qual tabela vale para a venda. A tabela do cliente vence o canal. */
export function resolvePriceTable(
  tables: Pick<PriceTable, "id" | "name" | "kind" | "active">[],
  customerTableId: string | null | undefined,
  channel: "retail" | "wholesale"
) {
  const active = tables.filter((table) => table.active)
  const ofCustomer = customerTableId ? active.find((table) => table.id === customerTableId) : undefined
  if (ofCustomer) return ofCustomer
  if (channel === "wholesale") return active.find((table) => table.kind === "wholesale") ?? null
  return null
}

/** Preço da unidade para a quantidade, com a origem para mostrar no carrinho e no cupom. */
export function wholesaleUnitPrice(input: {
  basePrice: number
  productId: string
  quantity: number
  table: Pick<PriceTable, "id" | "name"> | null
  tiers: TierRow[]
  packs: PackRow[]
}): { price: number; source: PriceSource | null } {
  const { basePrice, productId, quantity, table, tiers, packs } = input
  const candidates: Array<{ price: number; source: PriceSource }> = []

  if (table) {
    const reached = tiers
      .filter((tier) => tier.product_id === productId && tier.price_table_id === table.id && Number(tier.min_quantity) <= quantity)
      .sort((a, b) => Number(b.min_quantity) - Number(a.min_quantity))[0]
    if (reached) {
      candidates.push({
        price: priceFor(basePrice, tiers, productId, table.id, quantity),
        source: { kind: "table", tableName: table.name, minQuantity: Number(reached.min_quantity) },
      })
    }
  }

  const pack = packs
    .filter(
      (row) =>
        row.product_id === productId &&
        row.active !== false &&
        row.price != null &&
        Number(row.price) > 0 &&
        Number(row.units) > 1 &&
        quantity >= Number(row.units)
    )
    .map((row) => ({ row, unit: round2(Number(row.price) / Number(row.units)) }))
    .sort((a, b) => a.unit - b.unit)[0]
  if (pack) {
    candidates.push({
      price: pack.unit,
      source: { kind: "pack", packName: pack.row.name, units: Number(pack.row.units), packPrice: Number(pack.row.price) },
    })
  }

  if (candidates.length === 0) return { price: Number(basePrice), source: null }
  return candidates.sort((a, b) => a.price - b.price)[0]
}

/** Texto curto da origem do preço ("Atacado a partir de 12", "Caixa c/ 12"). */
export function priceSourceLabel(source: PriceSource | null | undefined) {
  if (!source) return null
  if (source.kind === "table") {
    return source.minQuantity > 1 ? `${source.tableName} a partir de ${formatUnits(source.minQuantity)}` : source.tableName
  }
  return `${source.packName} c/ ${formatUnits(source.units)}`
}

function formatUnits(value: number) {
  return Number.isInteger(value) ? String(value) : value.toLocaleString("pt-BR", { maximumFractionDigits: 3 })
}

/** Problema da quantidade numa venda de atacado (mínimo e múltiplo do produto), ou null se estiver certa. */
export function wholesaleQuantityProblem(
  product: { wholesale_min_quantity?: number | null; wholesale_multiple?: number | null; unit?: string | null },
  quantity: number
) {
  const min = Number(product.wholesale_min_quantity) || 0
  const multiple = Number(product.wholesale_multiple) || 0
  if (min > 0 && quantity < min) return `mínimo de ${formatUnits(min)} no atacado`
  if (multiple > 0) {
    const ratio = quantity / multiple
    if (Math.abs(ratio - Math.round(ratio)) > 1e-6) return `vende de ${formatUnits(multiple)} em ${formatUnits(multiple)} no atacado`
  }
  return null
}

/** Código de barras de uma embalagem: o produto e quantas unidades lançar. */
export function findPackByBarcode<T extends { barcode: string | null; active: boolean; product_id: string; units: number }>(
  packs: T[],
  code: string
) {
  const q = code.trim().toLowerCase()
  if (!q) return null
  return packs.find((pack) => pack.active !== false && pack.barcode?.trim().toLowerCase() === q) ?? null
}
