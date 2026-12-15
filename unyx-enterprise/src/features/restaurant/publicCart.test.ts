import { describe, expect, it } from "vitest"

import type { PublicMenuItem } from "@/services/tablesApi"

import {
  addLine,
  buildLine,
  cartCount,
  cartTotal,
  optionsProblem,
  reconcileCart,
  setLineQty,
  toggleOption,
  unitPrice,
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
