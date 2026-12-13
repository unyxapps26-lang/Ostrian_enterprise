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
  active: boolean
}

export type RestaurantItemType = "dish" | "resale" | "ingredient"

export function restaurantItemType(form: Pick<RestaurantProductForm, "menu_item" | "product_kind">): RestaurantItemType {
  if (!form.menu_item) return "ingredient"
  return form.product_kind === "food" || form.product_kind === "service" ? "dish" : "resale"
}

/** O que muda no formulário ao trocar o tipo do item. */
export function restaurantTypeDefaults(type: RestaurantItemType): Partial<RestaurantProductForm> {
  if (type === "dish") {
    return { product_kind: "food", menu_item: true, track_inventory: false, unit: "un", allow_fractional_quantity: false, prep_station: "" }
  }
  if (type === "resale") {
    return { product_kind: "retail", menu_item: true, track_inventory: true, unit: "un", allow_fractional_quantity: false, prep_station: "" }
  }
  return {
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
