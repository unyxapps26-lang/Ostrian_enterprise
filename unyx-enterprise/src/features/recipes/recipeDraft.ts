// Ficha técnica sendo montada na tela (antes de salvar): usada na tela Fichas técnicas e no cadastro do prato.

import type { Recipe } from "@/services/recipesApi"
import type { Product } from "@/types/domain"

import { parseDecimal } from "../erp/helpers"
import { recipeCost } from "./recipeMath"

export interface RecipeLine {
  key: number
  ingredientId: string
  quantity: string
  waste: string
  /** Quantidade digitada em g/ml para insumo em kg/L (convertida ao salvar). */
  small?: boolean
}

export interface RecipeDraft {
  yieldText: string
  instructions: string
  note: string
  lines: RecipeLine[]
}

let lineSeq = 0
export const newRecipeLine = (ingredientId = "", quantity = "", waste = "0"): RecipeLine => ({
  key: ++lineSeq,
  ingredientId,
  quantity,
  waste,
})

const decimalText = (value: number) => String(value).replace(".", ",")

export function emptyRecipeDraft(): RecipeDraft {
  return { yieldText: "1", instructions: "", note: "", lines: [newRecipeLine()] }
}

export function recipeDraftFrom(recipe: Recipe | null | undefined): RecipeDraft {
  if (!recipe) return emptyRecipeDraft()
  return {
    yieldText: decimalText(recipe.yield_portions),
    instructions: recipe.instructions ?? "",
    note: "",
    lines:
      recipe.recipe_items.length > 0
        ? recipe.recipe_items.map((item) => newRecipeLine(item.ingredient_id, decimalText(item.quantity), decimalText(item.waste_pct)))
        : [newRecipeLine()],
  }
}

const parseNumber = parseDecimal

type Ingredient = Pick<Product, "name" | "unit" | "cost_price">

/** Insumo em kg ou L aceita a quantidade em g ou ml. */
export function smallUnit(unit: string | null | undefined) {
  const u = (unit ?? "").toLowerCase()
  return u === "kg" ? "g" : u === "l" ? "ml" : null
}

/** Quantidade da linha na unidade do insumo (g → kg, ml → L). */
export function lineQuantity(line: RecipeLine, ingredient: Pick<Product, "unit"> | undefined) {
  const value = parseNumber(line.quantity)
  return line.small && smallUnit(ingredient?.unit) ? value / 1000 : value
}

/** Troca kg ↔ g (ou L ↔ ml) mantendo a quantidade: 0,15 kg vira 150 g. */
export function toggleSmall(line: RecipeLine): RecipeLine {
  const value = parseNumber(line.quantity)
  const small = !line.small
  if (!Number.isFinite(value)) return { ...line, small }
  const next = small ? value * 1000 : value / 1000
  return { ...line, small, quantity: String(Math.round(next * 10000) / 10000).replace(".", ",") }
}

/** Linhas com algo digitado (as vazias são ignoradas). */
export function filledLines(draft: RecipeDraft) {
  return draft.lines.filter((line) => line.ingredientId || line.quantity.trim())
}

/** A ficha tem algum ingrediente preenchido (o cadastro do prato só salva ficha quando tem). */
export function hasRecipe(draft: RecipeDraft) {
  return filledLines(draft).length > 0
}

/** Custo da ficha montada: total, porção e quantos ingredientes estão sem custo. */
export function draftCost(draft: RecipeDraft, productById: Map<string, Pick<Product, "cost_price" | "unit">>) {
  const yieldPortions = parseNumber(draft.yieldText)
  const lines = filledLines(draft)
    .map((line) => {
      const ingredient = productById.get(line.ingredientId)
      return { line, ingredient, quantity: lineQuantity(line, ingredient) }
    })
    .filter((row) => row.ingredient && row.quantity > 0)
    .map((row) => ({
      quantity: row.quantity,
      waste_pct: row.line.waste.trim() ? parseNumber(row.line.waste) || 0 : 0,
      unit_cost: row.ingredient!.cost_price ?? null,
    }))
  return recipeCost(lines, yieldPortions > 0 ? yieldPortions : 0)
}

/**
 * Confere a ficha e devolve o que vai para o banco, ou a mensagem do que falta.
 * Linha sem ingrediente escolhido e sem quantidade é ignorada. empty = nenhuma linha usável
 * (no cadastro do prato a ficha é opcional e fica para depois).
 */
export function draftToItems(
  draft: RecipeDraft,
  productById: Map<string, Pick<Ingredient, "name" | "unit">>
): { yieldPortions?: number; items?: Array<{ ingredient_id: string; quantity: number; waste_pct: number }>; error?: string; empty?: boolean } {
  const seen = new Set<string>()
  const items: Array<{ ingredient_id: string; quantity: number; waste_pct: number }> = []
  for (const [index, line] of draft.lines.entries()) {
    const ingredient = productById.get(line.ingredientId)
    if (!ingredient && !line.quantity.trim()) continue
    const where = `Linha ${index + 1}`
    if (!ingredient) {
      return { error: `${where}: escolha o ingrediente na lista (digite parte do nome e toque na sugestão) ou cadastre com "Insumo novo".` }
    }
    if (seen.has(line.ingredientId)) return { error: `${where}: ${ingredient.name} já está na ficha.` }
    seen.add(line.ingredientId)
    const quantity = Math.round(lineQuantity(line, ingredient) * 10000) / 10000
    if (!(quantity > 0)) return { error: `${where}: informe a quantidade de ${ingredient.name}.` }
    const waste = line.waste.trim() ? parseNumber(line.waste) : 0
    if (Number.isNaN(waste) || waste < 0 || waste > 90) return { error: `${where}: a perda de ${ingredient.name} deve ficar entre 0 e 90%.` }
    items.push({ ingredient_id: line.ingredientId, quantity, waste_pct: waste })
  }
  if (items.length === 0) return { error: "Inclua ao menos um ingrediente.", empty: true }
  const yieldPortions = parseNumber(draft.yieldText)
  if (!(yieldPortions > 0)) return { error: "Informe quantas porções a receita rende." }
  return { yieldPortions, items }
}

/** Preço sugerido para o CMV alvo (ex.: custo 9 com alvo 30% → 30,00), arredondado para cima em 0,50. */
export function suggestedPrice(portionCost: number, targetCmvPct: number) {
  if (!(portionCost > 0) || !(targetCmvPct > 0)) return null
  // Arredonda em centavos antes (2,40 / 0,30 = 8,0000000001 não pode virar 8,50).
  return Math.ceil(Math.round((portionCost / (targetCmvPct / 100)) * 200) / 100) / 2
}
