import { describe, expect, it } from "vitest"

import type { ProductVariant } from "@/types/domain"

import { buildGridMatrix, gridCellCount, hasGrid, mergeGridList, parseGridList } from "./productGrid"

function variant(patch: Partial<ProductVariant>): ProductVariant {
  return { id: "v", product_id: "p1", name: "", price: 10, stock_quantity: 0, active: true, sort_order: 0, ...patch } as ProductVariant
}

describe("parseGridList", () => {
  it("splits by comma, semicolon or line and drops repeats", () => {
    expect(parseGridList("P, M;G\n gg ,  m ,, ")).toEqual(["P", "M", "G", "gg"])
  })

  it("merges preset values without repeating", () => {
    expect(mergeGridList(["P", "M"], ["m", "G"])).toEqual(["P", "M", "G"])
  })
})

describe("grid helpers", () => {
  it("knows when a product has a grid", () => {
    expect(hasGrid({ grid_sizes: ["P"], grid_colors: null })).toBe(true)
    expect(hasGrid({ grid_sizes: [], grid_colors: [] })).toBe(false)
    expect(hasGrid(null)).toBe(false)
  })

  it("counts cells with an empty axis as one", () => {
    expect(gridCellCount(["P", "M"], [])).toBe(2)
    expect(gridCellCount(["P", "M"], ["Azul", "Preto"])).toBe(4)
  })

  it("builds the matrix and finds leftovers with stock outside the grid", () => {
    const matrix = buildGridMatrix({ id: "p1", grid_sizes: ["P", "M"], grid_colors: ["Azul"] }, [
      variant({ id: "a", size: "P", color: "Azul", stock_quantity: 2 }),
      variant({ id: "b", size: "m", color: "azul", stock_quantity: 3 }),
      variant({ id: "c", size: "G", color: "Azul", stock_quantity: 1 }),
      variant({ id: "d", size: "GG", color: "Azul", stock_quantity: 0 }),
      variant({ id: "x", product_id: "other", size: "P", color: "Azul", stock_quantity: 9 }),
      variant({ id: "plain", stock_quantity: 5 }),
    ])
    expect(matrix.cell("M", "Azul")?.id).toBe("b")
    expect(matrix.leftovers.map((v) => v.id)).toEqual(["c"])
    expect(matrix.total).toBe(6)
  })

  it("uses one empty column when the grid has only colors", () => {
    const matrix = buildGridMatrix({ id: "p1", grid_sizes: null, grid_colors: ["Azul"] }, [variant({ id: "a", color: "Azul" })])
    expect(matrix.sizes).toEqual([""])
    expect(matrix.cell("", "Azul")?.id).toBe("a")
  })
})
