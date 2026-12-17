// Contas da pizza (iguais às do banco em restaurant_pizza.sql): preço pela média dos sabores
// no tamanho + borda, nome "Pizza Grande ½ Calabresa ½ Marguerita".

import type { PizzaConfig, PizzaCrust, PizzaSize } from "@/services/pizzaApi"
import type { Product } from "@/types/domain"

type Flavor = Pick<Product, "id" | "name" | "pizza_prices">

/** O produto é sabor de pizza quando tem preço em algum tamanho. */
export function isPizzaFlavor(product: Pick<Product, "pizza_prices"> | null | undefined) {
  return Boolean(product?.pizza_prices && Object.keys(product.pizza_prices).length > 0)
}

/** Preço do sabor no tamanho (undefined = não é servido nesse tamanho). */
export function flavorPrice(flavor: Flavor, sizeId: string) {
  const value = flavor.pizza_prices?.[sizeId]
  return value == null ? undefined : Number(value)
}

/** Menor preço entre os tamanhos ativos ("a partir de"). */
export function flavorFromPrice(flavor: Flavor, sizes: Array<Pick<PizzaSize, "id">>) {
  const prices = sizes.map((s) => flavorPrice(flavor, s.id)).filter((p): p is number => p !== undefined)
  return prices.length ? Math.min(...prices) : undefined
}

const round2 = (value: number) => Math.round(value * 100) / 100

/** Média dos sabores no tamanho + borda. null = algum sabor ou a borda não serve no tamanho. */
export function pizzaPrice(size: Pick<PizzaSize, "id">, flavors: Flavor[], crust: Pick<PizzaCrust, "prices"> | null) {
  if (flavors.length === 0) return null
  const prices = flavors.map((f) => flavorPrice(f, size.id))
  if (prices.some((p) => p === undefined)) return null
  const average = round2((prices as number[]).reduce((sum, p) => sum + p, 0) / prices.length)
  if (!crust) return average
  const crustPrice = crust.prices[size.id]
  if (crustPrice == null) return null
  return round2(average + crustPrice)
}

const FRACTION: Record<number, string> = { 2: "½", 3: "⅓", 4: "¼" }

export function pizzaName(sizeName: string, flavorNames: string[]) {
  if (flavorNames.length <= 1) return `Pizza ${sizeName} ${flavorNames[0] ?? ""}`.trim()
  const mark = FRACTION[flavorNames.length] ?? "¼"
  return `Pizza ${sizeName} ${flavorNames.map((n) => `${mark} ${n}`).join(" ")}`
}

/** Bordas servidas no tamanho. */
export function crustsForSize(config: PizzaConfig, sizeId: string) {
  return config.crusts.filter((c) => c.prices[sizeId] != null)
}

/** Pizzaria em uso: tem tamanho cadastrado. */
export function pizzaReady(config: PizzaConfig | null | undefined): config is PizzaConfig {
  return Boolean(config && config.sizes.length > 0)
}
