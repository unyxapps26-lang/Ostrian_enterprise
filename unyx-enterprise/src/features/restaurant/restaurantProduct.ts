// Tipos de item do cadastro de produto no restaurante (prato, revenda, insumo).

import type { ProductKind } from "@/types/domain"

import type { OptionGroupDraft } from "./menuOptions"

export interface RestaurantProductForm {
  name: string
  branch_id: string
  category_id: string
  category: string
  description: string
  product_kind: ProductKind
  menu_item: boolean
  track_inventory: boolean
  allow_fractional_quantity: boolean
  unit: string
  size_label: string
  preparation_time_minutes: string
  prep_station: "" | "kitchen" | "bar" | "none"
  price: string
  cost_price: string
  barcode: string
  brand: string
  stock_quantity: string
  min_stock_quantity: string
  perishable: boolean
  option_groups: OptionGroupDraft[]
  /** Sabor de pizza: preço por tamanho (id do tamanho → texto digitado). */
  is_pizza: boolean
  pizza_prices: Record<string, string>
  active: boolean
}

export type RestaurantItemType = "dish" | "pizza" | "resale" | "ingredient"

export function restaurantItemType(form: Pick<RestaurantProductForm, "menu_item" | "product_kind" | "is_pizza">): RestaurantItemType {
  if (!form.menu_item) return "ingredient"
  if (form.is_pizza) return "pizza"
  return form.product_kind === "food" || form.product_kind === "service" ? "dish" : "resale"
}

/** O que muda no formulário ao trocar o tipo do item. */
export function restaurantTypeDefaults(type: RestaurantItemType): Partial<RestaurantProductForm> {
  if (type === "dish") {
    return { product_kind: "food", menu_item: true, is_pizza: false, track_inventory: false, unit: "un", allow_fractional_quantity: false, prep_station: "" }
  }
  if (type === "pizza") {
    return {
      product_kind: "food",
      menu_item: true,
      is_pizza: true,
      track_inventory: false,
      unit: "un",
      allow_fractional_quantity: false,
      prep_station: "",
      option_groups: [],
    }
  }
  if (type === "resale") {
    return { product_kind: "retail", menu_item: true, is_pizza: false, track_inventory: true, unit: "un", allow_fractional_quantity: false, prep_station: "" }
  }
  return {
    is_pizza: false,
    product_kind: "retail",
    menu_item: false,
    track_inventory: true,
    unit: "kg",
    allow_fractional_quantity: true,
    prep_station: "none",
    price: "0",
    option_groups: [],
  }
}

/** Preços digitados por tamanho → números (só os preenchidos). Erro se nenhum ou algum inválido. */
export function parsePizzaPrices(prices: Record<string, string>, sizeNames: Record<string, string>) {
  const result: Record<string, number> = {}
  for (const [sizeId, text] of Object.entries(prices)) {
    if (!text.trim() || !(sizeId in sizeNames)) continue
    const value = Number(text.replace(",", "."))
    if (!(value > 0 && value <= 9999)) return { error: `Preço inválido na ${sizeNames[sizeId]}.` }
    result[sizeId] = Math.round(value * 100) / 100
  }
  if (Object.keys(result).length === 0) return { error: "Informe o preço do sabor em pelo menos um tamanho." }
  return { prices: result }
}
