// Relatório da grade (tamanho × cor): o que vende, o que encalha e o que acabou, por combinação,
// por tamanho e por cor. Só entram produtos com grade e variantes com tamanho ou cor.

import type { Product, ProductVariant, Sale, SaleItem } from "@/types/domain"

type SaleLike = Pick<Sale, "status"> & { sale_items?: Array<Pick<SaleItem, "variant_id" | "quantity" | "total_amount">> | null }

export interface GridCell {
  product: Product
  variant: ProductVariant
  size: string
  color: string
  stock: number
  sold: number
  revenue: number
  /** Venda sobre o que passou pela loja: vendido ÷ (vendido + estoque). */
  sellThrough: number | null
  /** Dias que o estoque dura no ritmo do período (null = não vendeu). */
  coverage: number | null
}

export interface GridAxisRow {
  label: string
  sold: number
  revenue: number
  stock: number
  soldShare: number
  sellThrough: number | null
}

export interface GridReport {
  cells: GridCell[]
  bySize: GridAxisRow[]
  byColor: GridAxisRow[]
  /** Tem estoque e não vendeu nada no período. */
  stuck: GridCell[]
  /** Vendeu no período e está sem estoque. */
  stockouts: GridCell[]
  products: Product[]
  totalSold: number
  totalStock: number
}

const isGridProduct = (product: Product) => (product.grid_sizes?.length ?? 0) > 0 || (product.grid_colors?.length ?? 0) > 0

function sellThrough(sold: number, stock: number) {
  const base = sold + Math.max(0, stock)
  return base > 0 ? sold / base : null
}

/** Junta rótulos do mesmo eixo (ignora maiúsculas) mantendo a ordem em que aparecem nas grades. */
function aggregate(cells: GridCell[], pick: (cell: GridCell) => string, order: string[], totalSold: number): GridAxisRow[] {
  const map = new Map<string, GridAxisRow>()
  for (const cell of cells) {
    const label = pick(cell)
    if (!label) continue
    const key = label.toLowerCase()
    const row = map.get(key) ?? { label, sold: 0, revenue: 0, stock: 0, soldShare: 0, sellThrough: null }
    row.sold += cell.sold
    row.revenue += cell.revenue
    row.stock += cell.stock
    map.set(key, row)
  }
  const position = new Map(order.map((label, index) => [label.toLowerCase(), index]))
  return Array.from(map.entries())
    .map(([, row]) => ({ ...row, soldShare: totalSold ? row.sold / totalSold : 0, sellThrough: sellThrough(row.sold, row.stock) }))
    .sort((a, b) => (position.get(a.label.toLowerCase()) ?? 1e9) - (position.get(b.label.toLowerCase()) ?? 1e9))
}

export function buildGridReport(input: { products: Product[]; variants: ProductVariant[]; sales: SaleLike[]; days: number }): GridReport {
  const days = Math.max(1, input.days)
  const products = input.products.filter((product) => product.active !== false && isGridProduct(product))
  const productById = new Map(products.map((product) => [product.id, product]))

  const soldByVariant = new Map<string, { sold: number; revenue: number }>()
  for (const sale of input.sales) {
    if (sale.status !== "completed") continue
    for (const item of sale.sale_items ?? []) {
      if (!item.variant_id) continue
      const row = soldByVariant.get(item.variant_id) ?? { sold: 0, revenue: 0 }
      row.sold += Number(item.quantity)
      row.revenue += Number(item.total_amount)
      soldByVariant.set(item.variant_id, row)
    }
  }

  const cells: GridCell[] = []
  for (const variant of input.variants) {
    const product = productById.get(variant.product_id)
    if (!product || (variant.size == null && variant.color == null)) continue
    const { sold, revenue } = soldByVariant.get(variant.id) ?? { sold: 0, revenue: 0 }
    const stock = Number(variant.stock_quantity ?? 0)
    // Combinação inativa sem saldo e sem venda não interessa mais.
    if (!variant.active && stock === 0 && sold === 0) continue
    cells.push({
      product,
      variant,
      size: variant.size ?? "",
      color: variant.color ?? "",
      stock,
      sold,
      revenue,
      sellThrough: sellThrough(sold, stock),
      coverage: sold > 0 ? Math.max(0, stock) / (sold / days) : null,
    })
  }

  const totalSold = cells.reduce((sum, cell) => sum + cell.sold, 0)
  const sizeOrder = products.flatMap((product) => product.grid_sizes ?? [])
  const colorOrder = products.flatMap((product) => product.grid_colors ?? [])

  return {
    cells,
    bySize: aggregate(cells, (cell) => cell.size, sizeOrder, totalSold),
    byColor: aggregate(cells, (cell) => cell.color, colorOrder, totalSold),
    stuck: cells.filter((cell) => cell.stock > 0 && cell.sold === 0).sort((a, b) => b.stock - a.stock),
    stockouts: cells.filter((cell) => cell.stock <= 0 && cell.sold > 0).sort((a, b) => b.sold - a.sold),
    products: products
      .filter((product) => cells.some((cell) => cell.product.id === product.id))
      .sort((a, b) => a.name.localeCompare(b.name)),
    totalSold,
    totalStock: cells.reduce((sum, cell) => sum + Math.max(0, cell.stock), 0),
  }
}

export function cellLabel(cell: Pick<GridCell, "size" | "color">) {
  return [cell.size, cell.color].filter(Boolean).join(" / ")
}
