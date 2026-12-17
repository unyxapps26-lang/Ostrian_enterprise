import { describe, expect, it } from "vitest"

import { draftCost, draftToItems, emptyRecipeDraft, hasRecipe, newRecipeLine, suggestedPrice, toggleSmall } from "./recipeDraft"

const products = new Map([
  ["egg", { name: "Ovo", cost_price: 0.8, unit: "un" }],
  ["cheese", { name: "Queijo", cost_price: 40, unit: "kg" }],
])

describe("recipeDraft", () => {
  it("ignores empty lines and computes the portion cost with waste", () => {
    const draft = { ...emptyRecipeDraft(), yieldText: "2", lines: [newRecipeLine("egg", "3"), newRecipeLine("cheese", "0,1", "10"), newRecipeLine()] }
    expect(hasRecipe(draft)).toBe(true)
    // (3 x 0,80 + 0,1 x 1,1 x 40) / 2 = (2,40 + 4,40) / 2
    expect(draftCost(draft, products).portion).toBeCloseTo(3.4)
    expect(draftToItems(draft, products)).toEqual({
      yieldPortions: 2,
      items: [
        { ingredient_id: "egg", quantity: 3, waste_pct: 0 },
        { ingredient_id: "cheese", quantity: 0.1, waste_pct: 10 },
      ],
    })
  })

  it("accepts grams for an ingredient in kg", () => {
    const grams = toggleSmall(newRecipeLine("cheese", "0,15"))
    expect(grams).toMatchObject({ small: true, quantity: "150" })
    expect(toggleSmall(grams)).toMatchObject({ small: false, quantity: "0,15" })
    const draft = { ...emptyRecipeDraft(), lines: [grams] }
    expect(draftCost(draft, products).portion).toBeCloseTo(6)
    expect(draftToItems(draft, products).items).toEqual([{ ingredient_id: "cheese", quantity: 0.15, waste_pct: 0 }])
    // "g" em insumo por unidade não converte.
    expect(draftToItems({ ...emptyRecipeDraft(), lines: [{ ...newRecipeLine("egg", "2"), small: true }] }, products).items?.[0].quantity).toBe(2)
  })

  it("explains what is missing", () => {
    expect(hasRecipe(emptyRecipeDraft())).toBe(false)
    expect(draftToItems(emptyRecipeDraft(), products)).toEqual({ error: "Inclua ao menos um ingrediente.", empty: true })
    expect(draftToItems({ ...emptyRecipeDraft(), lines: [newRecipeLine("egg", "")] }, products)).toEqual({ error: "Linha 1: informe a quantidade de Ovo." })
    expect(draftToItems({ ...emptyRecipeDraft(), lines: [newRecipeLine("egg", "1"), newRecipeLine("egg", "2")] }, products)).toEqual({
      error: "Linha 2: Ovo já está na ficha.",
    })
    expect(draftToItems({ ...emptyRecipeDraft(), lines: [newRecipeLine("", "2")] }, products).error).toMatch(/^Linha 1: escolha o ingrediente/)
    // Ingrediente que não existe mais e sem quantidade: ignorado, não trava o cadastro.
    expect(draftToItems({ ...emptyRecipeDraft(), lines: [newRecipeLine("gone", "")] }, products)).toEqual({ error: "Inclua ao menos um ingrediente.", empty: true })
    expect(draftToItems({ ...emptyRecipeDraft(), yieldText: "0", lines: [newRecipeLine("egg", "1")] }, products)).toEqual({
      error: "Informe quantas porções a receita rende.",
    })
  })

  it("suggests the price for the target CMV rounded up to 50 cents", () => {
    expect(suggestedPrice(2.4, 30)).toBe(8)
    expect(suggestedPrice(12, 30)).toBe(40)
    expect(suggestedPrice(9.1, 30)).toBe(30.5)
    expect(suggestedPrice(0, 30)).toBeNull()
  })
})
