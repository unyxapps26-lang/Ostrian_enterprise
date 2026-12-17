// Pizzaria: tamanhos, bordas e lançamento de pizzas na comanda (supabase/restaurant_pizza.sql).

import { supabase } from "@/lib/supabase"

export interface PizzaSize {
  id: string
  name: string
  slices: number
  max_flavors: number
  /** Quanto da ficha técnica do sabor vai neste tamanho (1 = a ficha como cadastrada). */
  recipe_factor: number
  sort: number
}

export interface PizzaCrust {
  id: string
  name: string
  /** Preço por tamanho; tamanho sem preço = a borda não é servida nele. */
  prices: Record<string, number>
  sort: number
  /** Recheio da borda (insumo ou preparo) e quanto vai em cada tamanho, na unidade do insumo. */
  ingredient_id: string | null
  amounts: Record<string, number>
}

export interface PizzaConfig {
  sizes: PizzaSize[]
  crusts: PizzaCrust[]
}

/** Pizza montada para enviar à comanda. */
export interface PizzaLine {
  size_id: string
  flavors: string[]
  crust_id: string | null
  quantity: number
  notes: string | null
}

const rpc = (name: string, args: Record<string, unknown>) =>
  supabase.rpc(name as never, args as never) as unknown as Promise<{ data: unknown; error: { message: string } | null }>

const NOT_READY = "Pizzaria ainda não liberada: rode o script restaurant_pizza.sql no Supabase."

function missing(error: { message: string; code?: string } | null) {
  if (!error) return false
  const text = error.message.toLowerCase()
  return error.code === "42P01" || error.code === "PGRST205" || text.includes("pizza_sizes") || text.includes("pizza_crusts") || text.includes("could not find the function")
}

/** null = o script do banco ainda não rodou (a tela esconde a pizzaria). */
export async function getPizzaConfig(): Promise<PizzaConfig | null> {
  const [sizes, crusts] = await Promise.all([
    supabase.from("pizza_sizes" as never).select("id, name, slices, max_flavors, recipe_factor, sort").eq("active", true).order("sort"),
    supabase.from("pizza_crusts" as never).select("*").eq("active", true).order("sort"),
  ])
  if (missing(sizes.error) || missing(crusts.error)) return null
  if (sizes.error) throw new Error(sizes.error.message)
  if (crusts.error) throw new Error(crusts.error.message)
  return {
    sizes: ((sizes.data ?? []) as PizzaSize[]).map((s) => ({ ...s, recipe_factor: Number(s.recipe_factor) })),
    crusts: ((crusts.data ?? []) as PizzaCrust[]).map((c) => ({
      ...c,
      ingredient_id: c.ingredient_id ?? null,
      amounts: Object.fromEntries(Object.entries(c.amounts ?? {}).map(([k, v]) => [k, Number(v)])),
      prices: Object.fromEntries(Object.entries(c.prices ?? {}).map(([k, v]) => [k, Number(v)])),
    })),
  }
}

/** Tamanhos e bordas na ordem da tela. Borda nova pode apontar para tamanho novo por "new:<posição>". */
export async function savePizzaConfig(input: {
  sizes: Array<{ id: string | null; name: string; slices: number; max_flavors: number; recipe_factor: number }>
  crusts: Array<{
    id: string | null
    name: string
    prices: Record<string, number>
    ingredient_id?: string | null
    amounts?: Record<string, number>
  }>
}) {
  const { error } = await rpc("save_pizza_config", { p_sizes: input.sizes, p_crusts: input.crusts })
  if (error && missing(error)) throw new Error(NOT_READY)
  if (error) throw new Error(error.message)
}

export async function addTableOrderPizzas(orderId: string, pizzas: PizzaLine[]) {
  const { data, error } = await rpc("add_table_order_pizzas", { p_order: orderId, p_pizzas: pizzas })
  if (error && missing(error)) throw new Error(NOT_READY)
  if (error) throw new Error(error.message)
  return Number(data ?? 0)
}
