import { describe, expect, it } from "vitest"

import type { Product, ProductCategory } from "@/types/domain"

import { buildMenuRows, groupBySection, isSoldOutToday, marginTone, reorder, todayInSaoPaulo } from "./menuView"

const product = (id: string, over: Partial<Product>): Product =>
  ({
    id,
    organization_id: "org",
    branch_id: null,
    category_id: "c-lanches",
    name: id,
    description: null,
    barcode: null,
    sku: null,
    category: null,
    brand: null,
    product_kind: "food",
    size_label: null,
    dosage: null,
    unit: "un",
    price: 30,
    cost_price: null,
    stock_quantity: 0,
    min_stock_quantity: 0,
    track_inventory: false,
    allow_fractional_quantity: false,
    perishable: false,
    prescription_required: false,
    controlled_substance: false,
    preparation_time_minutes: null,
    menu_item: true,
    active: true,
    created_at: "",
    updated_at: "",
    ...over,
  }) as Product

const category = (id: string, name: string, sort = 0): ProductCategory =>
  ({ id, organization_id: "org", branch_id: null, name, description: null, segment: "restaurant", sort_order: sort, active: true, created_at: "", updated_at: "" }) as ProductCategory

const categories = [category("c-lanches", "Lanches", 20), category("c-bebidas", "Bebidas", 10)]

describe("cardápio do restaurante", () => {
  it("calcula a margem pela ficha técnica e aponta prato sem ficha", () => {
    const pao = product("pao", { menu_item: false, cost_price: 2, unit: "un", track_inventory: true, stock_quantity: 5 })
    const burger = product("burger", { price: 40 })
    const fritas = product("fritas", { price: 20 })
    const rows = buildMenuRows([pao, burger, fritas], categories, [
      { product_id: "burger", yield_portions: 1, recipe_items: [{ ingredient_id: "pao", quantity: 5, waste_pct: 0 }] },
    ])
    const byId = new Map(rows.map((r) => [r.product.id, r]))
    expect(byId.get("burger")).toMatchObject({ kind: "dish", cost: 10, costSource: "recipe", hasRecipe: true, needsRecipe: false })
    expect(byId.get("burger")?.marginPct).toBeCloseTo(75)
    expect(byId.get("burger")?.stock.label).toBe("Pela ficha técnica")
    expect(byId.get("fritas")).toMatchObject({ needsRecipe: true, marginPct: null })
    // Sem ficha, mas com custo informado no cadastro: escolha do dono, não é alerta.
    const manual = buildMenuRows([product("suco", { price: 10, cost_price: 4 })], categories, [], "2026-12-16")[0]
    expect(manual).toMatchObject({ needsRecipe: false, costSource: "product", marginPct: 60 })
    expect(byId.get("pao")).toMatchObject({ kind: "ingredient", needsRecipe: false })
  })

  it("bebida de revenda usa o custo de compra e não pede ficha", () => {
    const refri = product("refri", { category_id: "c-bebidas", product_kind: "retail", prep_station: "none", price: 8, cost_price: 4, track_inventory: true, stock_quantity: -2 })
    const [row] = buildMenuRows([refri], categories, [])
    expect(row).toMatchObject({ kind: "drink", costSource: "product", marginPct: 50, needsRecipe: false })
    expect(row.stock.tone).toBe("danger")
    expect(row.stock.label).toContain("negativo")
  })

  it("avisa unidade de peso num item vendido por unidade", () => {
    const [row] = buildMenuRows([product("batata", { unit: "g" })], categories, [])
    expect(row.unitWarning).toContain("un")
  })

  it("esgotado só vale no dia marcado", () => {
    const today = todayInSaoPaulo(new Date("2026-12-15T12:00:00Z"))
    expect(today).toBe("2026-12-15")
    expect(isSoldOutToday({ sold_out_on: "2026-12-15" }, today)).toBe(true)
    expect(isSoldOutToday({ sold_out_on: "2026-12-14" }, today)).toBe(false)
    expect(isSoldOutToday({ sold_out_on: null }, today)).toBe(false)
  })

  it("agrupa por seção na ordem escolhida e os itens pela ordem manual", () => {
    const rows = buildMenuRows(
      [
        product("x-bacon", { menu_sort: 20 }),
        product("x-salada", { menu_sort: 10 }),
        product("suco", { category_id: "c-bebidas" }),
        product("avulso", { category_id: null }),
      ],
      categories,
      []
    )
    const groups = groupBySection(rows, categories)
    expect(groups.map((g) => g.section)).toEqual(["Bebidas", "Lanches", "Sem seção"])
    expect(groups[1].rows.map((r) => r.product.id)).toEqual(["x-salada", "x-bacon"])
  })

  it("subir um item renumera só o que mudou", () => {
    const list = [
      { id: "a", s: 10 },
      { id: "b", s: 20 },
      { id: "c", s: 0 },
    ]
    expect(reorder(list, "b", -1, (i) => i.s)).toEqual([
      { id: "b", sort: 10 },
      { id: "a", sort: 20 },
      { id: "c", sort: 30 },
    ])
    expect(reorder(list, "a", -1, (i) => i.s)).toEqual([])
  })

  it("faixas de margem", () => {
    expect(marginTone(70)).toBe("success")
    expect(marginTone(60)).toBe("warning")
    expect(marginTone(40)).toBe("danger")
    expect(marginTone(null)).toBe("")
  })
})
