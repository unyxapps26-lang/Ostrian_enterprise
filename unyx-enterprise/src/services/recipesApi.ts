// Fichas técnicas (supabase/restaurant_recipes.sql). Gravação só pelas funções do banco,
// que validam, versionam e registram auditoria; a venda dá baixa nos ingredientes sozinha.

import { supabase } from "@/lib/supabase"

export interface RecipeItem {
  id: string
  recipe_id: string
  ingredient_id: string
  quantity: number
  waste_pct: number
  sort: number
}

export interface Recipe {
  id: string
  product_id: string
  yield_portions: number
  instructions: string | null
  version: number
  active: boolean
  updated_at: string
  recipe_items: RecipeItem[]
}

export interface RecipeVersion {
  id: string
  version: number
  yield_portions: number
  instructions: string | null
  items: Array<{ ingredient_id: string; name: string; unit: string; quantity: number; waste_pct: number; unit_cost: number | null }>
  note: string | null
  changed_by_name: string | null
  changed_at: string
}

export interface RecipeConsumptionRow {
  product_id: string
  product_name: string
  unit: string
  unit_cost: number | null
  planned: number
  losses: number
  inventory_gap: number
  actual: number
}

export interface RecipeCmv {
  revenue: number
  recipe_revenue: number
  theoretical_cost: number
  orders: number
  dishes: Array<{ product_id: string; name: string; qty: number; revenue: number; cost_per_portion: number; cost: number }>
}

export interface RecipeInput {
  productId: string
  yieldPortions: number
  instructions: string
  note: string
  items: Array<{ ingredient_id: string; quantity: number; waste_pct: number }>
}

function raise(error: { message: string } | null) {
  if (error) throw new Error(error.message)
}

const num = (value: unknown) => Number(value ?? 0)

export async function listRecipes() {
  const { data, error } = await supabase
    .from("recipes" as never)
    .select("id, product_id, yield_portions, instructions, version, active, updated_at, recipe_items(*)")
    .order("updated_at", { ascending: false })
  raise(error)
  return ((data ?? []) as unknown as Recipe[]).map((recipe) => ({
    ...recipe,
    yield_portions: num(recipe.yield_portions),
    recipe_items: [...(recipe.recipe_items ?? [])]
      .sort((a, b) => a.sort - b.sort)
      .map((item) => ({ ...item, quantity: num(item.quantity), waste_pct: num(item.waste_pct) })),
  }))
}

export async function listRecipeVersions(recipeId: string) {
  const { data, error } = await supabase
    .from("recipe_versions" as never)
    .select("id, version, yield_portions, instructions, items, note, changed_by_name, changed_at")
    .eq("recipe_id" as never, recipeId)
    .order("version", { ascending: false })
  raise(error)
  return (data ?? []) as unknown as RecipeVersion[]
}

export async function saveRecipe(input: RecipeInput) {
  const { data, error } = await supabase.rpc("save_recipe" as never, {
    p_product: input.productId,
    p_yield: input.yieldPortions,
    p_instructions: input.instructions,
    p_items: input.items,
    p_note: input.note,
  } as never)
  raise(error)
  return data as unknown as string
}

/** Produziu um lote do preparo: baixa os ingredientes e soma o lote no estoque do preparo. */
export async function producePreparation(input: { productId: string; quantity: number; note: string }) {
  const { data, error } = await supabase.rpc("produce_preparation" as never, {
    p_product: input.productId,
    p_quantity: input.quantity,
    p_note: input.note || null,
  } as never)
  raise(error)
  return data as unknown as string
}

export async function deleteRecipe(productId: string) {
  const { error } = await supabase.rpc("delete_recipe" as never, { p_product: productId } as never)
  raise(error)
}

export async function getRecipeConsumption(from: string, to: string) {
  const { data, error } = await supabase.rpc("recipe_consumption" as never, { p_from: from, p_to: to } as never)
  raise(error)
  return ((data ?? []) as unknown as RecipeConsumptionRow[]).map((row) => ({
    ...row,
    unit_cost: row.unit_cost == null ? null : num(row.unit_cost),
    planned: num(row.planned),
    losses: num(row.losses),
    inventory_gap: num(row.inventory_gap),
    actual: num(row.actual),
  }))
}

export async function getRecipeCmv(from: string, to: string, branchId: string | null) {
  const { data, error } = await supabase.rpc("recipe_cmv" as never, { p_from: from, p_to: to, p_branch: branchId } as never)
  raise(error)
  const raw = (data ?? {}) as RecipeCmv
  return {
    revenue: num(raw.revenue),
    recipe_revenue: num(raw.recipe_revenue),
    theoretical_cost: num(raw.theoretical_cost),
    orders: num(raw.orders),
    dishes: (raw.dishes ?? []).map((dish) => ({
      ...dish,
      qty: num(dish.qty),
      revenue: num(dish.revenue),
      cost_per_portion: num(dish.cost_per_portion),
      cost: num(dish.cost),
    })),
  } satisfies RecipeCmv
}
