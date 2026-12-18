import { describe, expect, it } from "vitest"

import {
  findPackByBarcode,
  priceSourceLabel,
  resolvePriceTable,
  wholesaleQuantityProblem,
  wholesaleUnitPrice,
} from "./wholesalePricing"

const tables = [
  { id: "var", name: "Varejo", kind: "retail" as const, active: true },
  { id: "atc", name: "Atacado", kind: "wholesale" as const, active: true },
  { id: "esp", name: "Cliente ouro", kind: "custom" as const, active: true },
  { id: "old", name: "Antiga", kind: "custom" as const, active: false },
]

const tiers = [
  { product_id: "p1", price_table_id: "atc", min_quantity: 1, price: 9 },
  { product_id: "p1", price_table_id: "atc", min_quantity: 12, price: 8 },
  { product_id: "p1", price_table_id: "esp", min_quantity: 1, price: 7 },
]

const packs = [{ product_id: "p1", name: "Caixa", units: 24, price: 168, active: true }]

describe("resolvePriceTable", () => {
  it("usa a tabela do cliente antes do canal", () => {
    expect(resolvePriceTable(tables, "esp", "retail")?.id).toBe("esp")
    expect(resolvePriceTable(tables, "esp", "wholesale")?.id).toBe("esp")
  })

  it("no canal Atacado sem tabela do cliente usa a tabela de atacado", () => {
    expect(resolvePriceTable(tables, null, "wholesale")?.id).toBe("atc")
    expect(resolvePriceTable(tables, "old", "wholesale")?.id).toBe("atc")
  })

  it("no varejo sem tabela do cliente fica no preço do cadastro", () => {
    expect(resolvePriceTable(tables, null, "retail")).toBeNull()
    expect(resolvePriceTable(tables, "old", "retail")).toBeNull()
  })
})

describe("wholesaleUnitPrice", () => {
  const base = { basePrice: 10, productId: "p1", tiers, packs: [] }

  it("sem tabela e sem embalagem fica no cadastro", () => {
    expect(wholesaleUnitPrice({ ...base, quantity: 5, table: null })).toEqual({ price: 10, source: null })
  })

  it("aplica a faixa atingida da tabela", () => {
    const table = { id: "atc", name: "Atacado" }
    expect(wholesaleUnitPrice({ ...base, quantity: 3, table }).price).toBe(9)
    const twelve = wholesaleUnitPrice({ ...base, quantity: 12, table })
    expect(twelve.price).toBe(8)
    expect(priceSourceLabel(twelve.source)).toBe("Atacado a partir de 12")
  })

  it("embalagem com preço vale a partir das unidades dela, em qualquer canal", () => {
    expect(wholesaleUnitPrice({ ...base, packs, quantity: 23, table: null }).price).toBe(10)
    const box = wholesaleUnitPrice({ ...base, packs, quantity: 24, table: null })
    expect(box.price).toBe(7)
    expect(priceSourceLabel(box.source)).toBe("Caixa c/ 24")
  })

  it("entre tabela e embalagem vale o menor preço", () => {
    const table = { id: "atc", name: "Atacado" }
    expect(wholesaleUnitPrice({ ...base, packs, quantity: 24, table }).price).toBe(7)
    expect(wholesaleUnitPrice({ ...base, packs: [{ ...packs[0], price: 216 }], quantity: 24, table }).price).toBe(8)
  })

  it("ignora embalagem inativa, sem preço ou de 1 unidade", () => {
    for (const pack of [{ ...packs[0], active: false }, { ...packs[0], price: null }, { ...packs[0], units: 1, price: 5 }]) {
      expect(wholesaleUnitPrice({ ...base, packs: [pack], quantity: 30, table: null }).price).toBe(10)
    }
  })
})

describe("wholesaleQuantityProblem", () => {
  it("sem regra aceita qualquer quantidade", () => {
    expect(wholesaleQuantityProblem({}, 1)).toBeNull()
  })

  it("confere o mínimo e o múltiplo", () => {
    const product = { wholesale_min_quantity: 12, wholesale_multiple: 6 }
    expect(wholesaleQuantityProblem(product, 6)).toBe("mínimo de 12 no atacado")
    expect(wholesaleQuantityProblem(product, 13)).toBe("vende de 6 em 6 no atacado")
    expect(wholesaleQuantityProblem(product, 18)).toBeNull()
    expect(wholesaleQuantityProblem({ wholesale_multiple: 0.5 }, 1.5)).toBeNull()
  })
})

describe("findPackByBarcode", () => {
  it("acha a embalagem ativa pelo código", () => {
    const rows = [
      { product_id: "p1", units: 12, barcode: "789000", active: true },
      { product_id: "p2", units: 6, barcode: "789111", active: false },
    ]
    expect(findPackByBarcode(rows, " 789000 ")?.product_id).toBe("p1")
    expect(findPackByBarcode(rows, "789111")).toBeNull()
    expect(findPackByBarcode(rows, "")).toBeNull()
  })
})
