import { describe, expect, it } from "vitest"

import { crustsForSize, flavorFromPrice, isPizzaFlavor, pizzaName, pizzaPrice } from "./pizzaMath"

const media = { id: "m", name: "Média", slices: 6, max_flavors: 2, recipe_factor: 0.7, sort: 0 }
const grande = { id: "g", name: "Grande", slices: 8, max_flavors: 3, recipe_factor: 1, sort: 1 }
const calabresa = { id: "c", name: "Calabresa", pizza_prices: { m: 45, g: 60 } }
const marguerita = { id: "mg", name: "Marguerita", pizza_prices: { m: 50, g: 66 } }
const portuguesa = { id: "p", name: "Portuguesa", pizza_prices: { g: 70 } }
const catupiry = { id: "b", name: "Catupiry", prices: { m: 8, g: 10 }, sort: 0 }

describe("pizza", () => {
  it("cobra a média dos sabores no tamanho", () => {
    expect(pizzaPrice(grande, [calabresa], null)).toBe(60)
    expect(pizzaPrice(grande, [calabresa, marguerita], null)).toBe(63)
    expect(pizzaPrice(grande, [calabresa, marguerita, portuguesa], null)).toBe(65.33)
  })

  it("soma a borda do tamanho", () => {
    expect(pizzaPrice(media, [calabresa, marguerita], catupiry)).toBe(55.5)
  })

  it("não monta com sabor ou borda que não serve no tamanho", () => {
    expect(pizzaPrice(media, [portuguesa], null)).toBeNull()
    expect(pizzaPrice(media, [calabresa], { ...catupiry, prices: { g: 10 } })).toBeNull()
    expect(pizzaPrice(media, [], null)).toBeNull()
  })

  it("nomeia com a fração", () => {
    expect(pizzaName("Média", ["Calabresa"])).toBe("Pizza Média Calabresa")
    expect(pizzaName("Grande", ["Calabresa", "Marguerita"])).toBe("Pizza Grande ½ Calabresa ½ Marguerita")
    expect(pizzaName("Grande", ["A", "B", "C"])).toBe("Pizza Grande ⅓ A ⅓ B ⅓ C")
  })

  it("reconhece sabor, preço inicial e bordas do tamanho", () => {
    expect(isPizzaFlavor(calabresa)).toBe(true)
    expect(isPizzaFlavor({ pizza_prices: {} })).toBe(false)
    expect(isPizzaFlavor({ pizza_prices: null })).toBe(false)
    expect(flavorFromPrice(portuguesa, [media, grande])).toBe(70)
    expect(crustsForSize({ sizes: [media, grande], crusts: [catupiry, { ...catupiry, id: "x", prices: { g: 5 } }] }, "m")).toHaveLength(1)
  })
})
