import { describe, expect, it } from "vitest"

import type { Product, ProductVariant } from "@/types/domain"

import { buildGridReport, cellLabel } from "./gridReport"

const product = { id: "p1", name: "Camiseta", active: true, grid_sizes: ["P", "M", "G"], grid_colors: ["Preto", "Branco"] } as Product
const plain = { id: "p2", name: "Boné", active: true, grid_sizes: null, grid_colors: null } as Product

function variant(id: string, size: string | null, color: string | null, stock: number, patch: Partial<ProductVariant> = {}) {
  return { id, product_id: "p1", name: `${size}/${color}`, size, color, stock_quantity: stock, active: true, price: 50, sort_order: 0, ...patch } as ProductVariant
}

const variants = [
  variant("pp", "P", "Preto", 4),
  variant("mp", "M", "Preto", 0),
  variant("gp", "G", "Preto", 6),
  variant("mb", "m", "Branco", 2),
  variant("old", "GG", "Preto", 0, { active: false }),
  { id: "x", product_id: "p2", name: "Único", size: null, color: null, stock_quantity: 9, active: true } as ProductVariant,
]

const sales = [
  { status: "completed", sale_items: [{ variant_id: "mp", quantity: 3, total_amount: 150 }, { variant_id: "pp", quantity: 1, total_amount: 50 }] },
  { status: "completed", sale_items: [{ variant_id: "mb", quantity: 2, total_amount: 100 }, { variant_id: null, quantity: 1, total_amount: 10 }] },
  { status: "cancelled", sale_items: [{ variant_id: "gp", quantity: 5, total_amount: 250 }] },
]

describe("buildGridReport", () => {
  const report = buildGridReport({ products: [product, plain], variants, sales, days: 30 })

  it("keeps only grid combinations and drops inactive empty ones", () => {
    expect(report.cells.map((c) => c.variant.id).sort()).toEqual(["gp", "mb", "mp", "pp"])
    expect(report.totalSold).toBe(6)
    expect(report.totalStock).toBe(12)
  })

  it("groups sizes ignoring case, in grid order", () => {
    expect(report.bySize.map((r) => [r.label, r.sold, r.stock])).toEqual([
      ["P", 1, 4],
      ["M", 5, 2],
      ["G", 0, 6],
    ])
    expect(report.bySize[1].soldShare).toBeCloseTo(5 / 6)
    expect(report.bySize[1].sellThrough).toBeCloseTo(5 / 7)
  })

  it("groups colors", () => {
    expect(report.byColor.map((r) => [r.label, r.sold])).toEqual([
      ["Preto", 4],
      ["Branco", 2],
    ])
  })

  it("finds stuck combinations and stockouts", () => {
    expect(report.stuck.map((c) => c.variant.id)).toEqual(["gp"])
    expect(report.stockouts.map((c) => c.variant.id)).toEqual(["mp"])
  })

  it("computes coverage from the period pace", () => {
    const pp = report.cells.find((c) => c.variant.id === "pp")!
    expect(pp.coverage).toBe(120)
    expect(cellLabel(pp)).toBe("P / Preto")
  })
})
