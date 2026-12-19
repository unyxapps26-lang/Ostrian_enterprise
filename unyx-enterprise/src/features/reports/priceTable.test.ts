import { describe, expect, it } from "vitest"

import { priceTableOf } from "./reportMath"

describe("priceTableOf", () => {
  it("reads the price table the PDV writes in the sale notes", () => {
    expect(priceTableOf("Modo: Atacado / Varejo\nTabela de preço: Atacado\nAutorizacao: x")).toBe("Atacado")
  })

  it("returns null when the sale used the list price", () => {
    expect(priceTableOf("Modo: Atacado / Varejo")).toBeNull()
    expect(priceTableOf(null)).toBeNull()
  })
})
