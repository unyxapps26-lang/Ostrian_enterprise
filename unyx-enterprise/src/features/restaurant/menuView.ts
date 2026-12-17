// Regras da tela Cardápio do restaurante: tipo do item, custo pela ficha técnica,
// margem, esgotado hoje, avisos de estoque e unidade, agrupamento por seção.

import type { Product, ProductCategory } from "@/types/domain"

import { dishMargin, recipeCost } from "../recipes/recipeMath"

export type MenuKind = "dish" | "drink" | "ingredient"

export interface MenuRecipe {
  product_id: string
  yield_portions: number
  recipe_items: Array<{ ingredient_id: string; quantity: number; waste_pct: number }>
}

export interface MenuRow {
  product: Product
  kind: MenuKind
  section: string
  /** Custo da porção: pela ficha técnica, senão o custo cadastrado. */
  cost: number | null
  costSource: "recipe" | "product" | null
  marginPct: number | null
  hasRecipe: boolean
  /** Prato (feito na casa) sem ficha técnica: sem custo real nem baixa de ingredientes. */
  needsRecipe: boolean
  soldOut: boolean
  optionCount: number
  stock: { label: string; tone: "" | "warning" | "danger" }
  unitWarning: string | null
}

const WEIGHT_UNITS = new Set(["g", "kg", "ml", "l", "lt"])
const DRINK_WORDS = /bebida|drink|suco|refri|cerveja|vinho|chopp|água|agua|caf[eé]/i

/** Data de hoje em São Paulo (AAAA-MM-DD), a mesma que o banco usa para "esgotado hoje". */
export function todayInSaoPaulo(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now)
}

export function isSoldOutToday(product: Pick<Product, "sold_out_on">, today = todayInSaoPaulo()) {
  return product.sold_out_on === today
}

export function menuKind(product: Product, section: string): MenuKind {
  if (product.menu_item === false) return "ingredient"
  if (product.prep_station === "bar" || DRINK_WORDS.test(section)) return "drink"
  return "dish"
}

export function sectionName(product: Product, categoriesById: Map<string, ProductCategory>) {
  const category = product.category_id ? categoriesById.get(product.category_id) : null
  return category?.name ?? product.product_categories?.name ?? product.category?.trim() ?? "Sem seção"
}

function stockInfo(product: Product, kind: MenuKind, hasRecipe: boolean): MenuRow["stock"] {
  if (product.track_inventory === false) {
    if (kind === "ingredient") return { label: "Não controla", tone: "" }
    return { label: hasRecipe ? "Pela ficha técnica" : "Sem controle", tone: "" }
  }
  const qty = Number(product.stock_quantity ?? 0)
  const qtyText = `${Number.isInteger(qty) ? qty : qty.toFixed(3).replace(/0+$/, "").replace(".", ",")} ${product.unit}`
  if (qty < 0) return { label: `${qtyText} (negativo)`, tone: "danger" }
  const min = Number(product.min_stock_quantity ?? 0)
  if (qty <= 0) return { label: `${qtyText} · zerado`, tone: "danger" }
  if (min > 0 && qty <= min) return { label: `${qtyText} · abaixo do mínimo`, tone: "warning" }
  return { label: qtyText, tone: "" }
}

function unitWarning(product: Product, kind: MenuKind) {
  const unit = (product.unit ?? "").trim().toLowerCase()
  if (kind !== "ingredient" && WEIGHT_UNITS.has(unit) && !product.allow_fractional_quantity) {
    return `Vendido por "${product.unit}" no cardápio: confira se a unidade não deveria ser "un".`
  }
  return null
}

export function buildMenuRows(
  products: Product[],
  categories: ProductCategory[],
  recipes: MenuRecipe[],
  today = todayInSaoPaulo()
): MenuRow[] {
  const categoriesById = new Map(categories.map((c) => [c.id, c]))
  const productById = new Map(products.map((p) => [p.id, p]))
  const recipeByProduct = new Map(recipes.map((r) => [r.product_id, r]))
  const usedAsIngredient = new Set(recipes.flatMap((r) => r.recipe_items.map((i) => i.ingredient_id)))

  return products.map((product) => {
    const section = sectionName(product, categoriesById)
    const kind = menuKind(product, section)
    const recipe = recipeByProduct.get(product.id)
    let cost: number | null = null
    let costSource: MenuRow["costSource"] = null
    if (recipe) {
      cost = recipeCost(
        recipe.recipe_items.map((item) => ({
          quantity: item.quantity,
          waste_pct: item.waste_pct,
          unit_cost: productById.get(item.ingredient_id)?.cost_price ?? null,
        })),
        recipe.yield_portions
      ).portion
      costSource = "recipe"
    } else if (product.cost_price != null && Number(product.cost_price) > 0) {
      cost = Number(product.cost_price)
      costSource = "product"
    }
    const price = Number(product.price ?? 0)
    const marginPct = kind !== "ingredient" && cost != null && price > 0 ? dishMargin(price, cost).marginPct : null
    // Revenda (refrigerante em lata, água) não precisa de ficha: o custo é o da compra.
    const madeHere = product.product_kind === "food" || product.product_kind === "service"
    // Prato sem ficha mas com custo informado é escolha do dono (cadastrado "sem ficha técnica"): não é alerta.
    const needsRecipe = kind !== "ingredient" && madeHere && !recipe && costSource !== "product" && !usedAsIngredient.has(product.id)
    return {
      product,
      kind,
      section,
      cost,
      costSource,
      marginPct,
      hasRecipe: Boolean(recipe),
      needsRecipe,
      soldOut: isSoldOutToday(product, today),
      optionCount: (product.option_groups ?? []).reduce((sum, group) => sum + (group.options?.length ?? 0), 0),
      stock: stockInfo(product, kind, Boolean(recipe)),
      unitWarning: unitWarning(product, kind),
    }
  })
}

/** Ordem do cardápio: seção (ordem da seção, depois nome) e item (ordem manual, depois nome). */
export function groupBySection(rows: MenuRow[], categories: ProductCategory[]) {
  const order = new Map(categories.map((c) => [c.name, c.sort_order ?? 0]))
  const groups = new Map<string, MenuRow[]>()
  for (const row of rows) {
    const list = groups.get(row.section) ?? []
    list.push(row)
    groups.set(row.section, list)
  }
  return [...groups.entries()]
    .sort(([a], [b]) => {
      if (a === "Sem seção") return 1
      if (b === "Sem seção") return -1
      return (order.get(a) ?? 0) - (order.get(b) ?? 0) || a.localeCompare(b, "pt-BR")
    })
    .map(([section, list]) => ({
      section,
      category: categories.find((c) => c.name === section) ?? null,
      rows: list.sort(
        (a, b) =>
          (a.product.menu_sort ?? 0) - (b.product.menu_sort ?? 0) || a.product.name.localeCompare(b.product.name, "pt-BR")
      ),
    }))
}

/**
 * Nova ordem ao subir/descer um item (ou seção) uma posição: devolve só quem mudou,
 * numerando a lista inteira de 10 em 10 para não haver empates.
 */
export function reorder<T extends { id: string }>(list: T[], id: string, direction: -1 | 1, current: (item: T) => number) {
  const index = list.findIndex((item) => item.id === id)
  const swapWith = index + direction
  if (index < 0 || swapWith < 0 || swapWith >= list.length) return []
  const next = [...list]
  ;[next[index], next[swapWith]] = [next[swapWith], next[index]]
  return next
    .map((item, position) => ({ id: item.id, sort: (position + 1) * 10, before: current(item) }))
    .filter((change) => change.sort !== change.before)
    .map(({ id: changedId, sort }) => ({ id: changedId, sort }))
}

export function marginTone(marginPct: number | null): "" | "success" | "warning" | "danger" {
  if (marginPct == null) return ""
  if (marginPct >= 65) return "success"
  if (marginPct >= 55) return "warning"
  return "danger"
}
