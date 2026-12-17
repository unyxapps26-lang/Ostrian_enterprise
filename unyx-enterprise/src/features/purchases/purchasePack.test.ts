import { describe, expect, it } from "vitest"

import { packUnits, toProductUnit } from "./purchasePack"

describe("compra em embalagem", () => {
  it("caixa vira unidade no pedido", () => {
    expect(toProductUnit(2, 30, 12)).toEqual({ quantity: 24, unitCost: 2.5 })
    expect(toProductUnit(1, 10, 3)).toEqual({ quantity: 3, unitCost: 3.3333 })
    expect(toProductUnit(5, 4, 1)).toEqual({ quantity: 5, unitCost: 4 })
  })

  it("lê o conteúdo da embalagem", () => {
    expect(packUnits("12")).toBe(12)
    expect(packUnits("2,5")).toBe(2.5)
    expect(packUnits("")).toBeNaN()
    expect(packUnits("0")).toBeNaN()
  })
})
