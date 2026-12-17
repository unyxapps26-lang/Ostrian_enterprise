import { describe, expect, it } from "vitest"

import type { PublicMenuItem } from "@/services/tablesApi"

import {
  addLine,
  buildLine,
  buildPizzaLine,
  cartCount,
  cartTotal,
  isOnlineFlavor,
  optionsProblem,
  pricePizza,
  reconcileCart,
  setLineQty,
  toOrderItems,
  toggleOption,
  unitPrice,
  type CartLine,
} from "./publicCart"

const burger: PublicMenuItem = {
  id: "b",
  name: "X-Burguer",
  description: null,
  price: 30,
  section: "Lanches",
  image_url: null,
  sold_out: false,
  options: [
    { id: "g1", name: "Ponto", min: 1, max: 1, options: [{ id: "mal", name: "Mal passado", price: 0 }, { id: "bem", name: "Bem passado", price: 0 }] },
    { id: "g2", name: "Adicionais", min: 0, max: 2, options: [{ id: "bacon", name: "Bacon", price: 4 }, { id: "ovo", name: "Ovo", price: 2.5 }, { id: "queijo", name: "Queijo", price: 3 }] },
  ],
}

describe("carrinho do cardápio digital", () => {
  it("soma os adicionais no preço da unidade", () => {
    expect(unitPrice(burger, ["bem", "bacon", "ovo"])).toBe(36.5)
  })

  it("confere o mínimo e o máximo de cada grupo", () => {
    expect(optionsProblem(burger, [])).toBe('Escolha uma opção em "Ponto".')
    expect(optionsProblem(burger, ["mal"])).toBeNull()
    expect(optionsProblem(burger, ["mal", "bacon", "ovo", "queijo"])).toBe('No máximo 2 em "Adicionais".')
  })

  it("escolha única troca a opção; múltipla para no máximo", () => {
    expect(toggleOption(burger, ["mal"], "g1", "bem")).toEqual(["bem"])
    expect(toggleOption(burger, ["bacon", "ovo"], "g2", "queijo")).toEqual(["bacon", "ovo"])
    expect(toggleOption(burger, ["bacon"], "g2", "bacon")).toEqual([])
  })

  it("junta linhas iguais e separa observações diferentes", () => {
    let cart = addLine([], buildLine(burger, ["mal"], 1, null))
    cart = addLine(cart, buildLine(burger, ["mal"], 2, ""))
    cart = addLine(cart, buildLine(burger, ["mal"], 1, "sem cebola"))
    expect(cart).toHaveLength(2)
    expect(cartCount(cart)).toBe(4)
    expect(cartTotal(cart)).toBe(120)
    cart = setLineQty(cart, cart[0].key, 0)
    expect(cart).toHaveLength(1)
  })

  it("limita a 20 unidades por linha", () => {
    const cart = addLine([buildLine(burger, ["mal"], 19, null)], buildLine(burger, ["mal"], 5, null))
    expect(cart[0].quantity).toBe(20)
  })

  it("tira do carrinho o que esgotou ou saiu do cardápio e atualiza o preço", () => {
    const cart = [buildLine(burger, ["mal", "bacon"], 1, null), { ...buildLine(burger, ["mal"], 1, null), product_id: "sumiu", key: "x" }]
    expect(reconcileCart(cart, [{ ...burger, price: 32 }])).toMatchObject([{ product_id: "b", unit_price: 36 }])
    expect(reconcileCart(cart, [{ ...burger, sold_out: true }])).toEqual([])
  })
})

describe("pizza montada pelo celular", () => {
  const pizza = {
    sizes: [
      { id: "m", name: "Média", slices: 6, max_flavors: 1 },
      { id: "g", name: "Grande", slices: 8, max_flavors: 2 },
    ],
    crusts: [{ id: "cat", name: "Catupiry", prices: { g: 8 } as Record<string, number> }],
  }
  const flavor = (id: string, name: string, prices: Record<string, number>, sold_out = false): PublicMenuItem => ({
    id, name, description: null, price: Math.min(...Object.values(prices)), section: "Pizzas", image_url: null, sold_out, options: [], pizza_prices: prices,
  })
  const cala = flavor("cala", "Calabresa", { m: 40, g: 50 })
  const marg = flavor("marg", "Marguerita", { g: 60 })
  const items = [cala, marg, burger]

  it("sabor só conta quando a casa tem tamanhos", () => {
    expect(isOnlineFlavor(pizza, cala)).toBe(true)
    expect(isOnlineFlavor(pizza, burger)).toBe(false)
    expect(isOnlineFlavor(null, cala)).toBe(false)
  })

  it("meio a meio cobra a média + borda e envia a montagem", () => {
    const line = buildPizzaLine(pizza, items, { sizeId: "g", flavorIds: ["cala", "marg"], crustId: "cat" }, 2, " bem assada ")
    if (typeof line === "string") throw new Error(line)
    expect(line.unit_price).toBe(63)
    expect(line.name).toBe("Pizza Grande ½ Calabresa ½ Marguerita · Borda Catupiry")
    expect(cartTotal([line])).toBe(126)
    expect(toOrderItems([line])).toEqual([
      { product_id: null, quantity: 2, notes: "bem assada", options: [], pizza: { size_id: "g", flavors: ["cala", "marg"], crust_id: "cat" } },
    ])
  })

  it("explica o que impede", () => {
    expect(pricePizza(pizza, items, { sizeId: "m", flavorIds: ["marg"], crustId: null })).toBe("Marguerita não é feita na Média.")
    expect(pricePizza(pizza, items, { sizeId: "m", flavorIds: ["cala", "marg"], crustId: null })).toBe("A Média aceita até 1 sabor(es).")
    expect(pricePizza(pizza, items, { sizeId: "m", flavorIds: ["cala"], crustId: "cat" })).toBe("Essa borda não é servida neste tamanho.")
    expect(pricePizza(pizza, items, { sizeId: "g", flavorIds: [], crustId: null })).toBe("Escolha pelo menos um sabor.")
  })

  it("carrinho tira a pizza quando um sabor esgota e atualiza o preço", () => {
    const line = buildPizzaLine(pizza, items, { sizeId: "g", flavorIds: ["cala"], crustId: null }, 1, null) as CartLine
    expect(reconcileCart([line], [flavor("cala", "Calabresa", { g: 55 }), marg], pizza)[0].unit_price).toBe(55)
    expect(reconcileCart([line], [flavor("cala", "Calabresa", { g: 50 }, true)], pizza)).toEqual([])
    expect(reconcileCart([line], items, null)).toEqual([])
  })
})
