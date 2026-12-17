// Pedido montado na comanda e ainda não enviado para a cozinha. Fica guardado neste aparelho
// (localStorage) para não se perder se o garçom fechar a janela ou a tela recarregar.

import type { ChosenOption } from "./menuOptions"

export interface DraftItem {
  key: string
  productId: string
  name: string
  price: number
  quantity: number
  notes: string
  optionIds: string[]
  options: ChosenOption[]
  /** Pizza montada (tamanho + sabores + borda): vai pelo add_table_order_pizzas. */
  pizza?: DraftPizza
}

export interface DraftPizza {
  sizeId: string
  flavorIds: string[]
  crustId: string | null
}

function isDraftPizza(value: unknown): value is DraftPizza {
  const pizza = value as DraftPizza
  return (
    typeof pizza?.sizeId === "string" &&
    Array.isArray(pizza.flavorIds) &&
    pizza.flavorIds.length > 0 &&
    pizza.flavorIds.every((id) => typeof id === "string") &&
    (pizza.crustId === null || typeof pizza.crustId === "string")
  )
}

const PREFIX = "unyx.table-draft."
/** Rascunho esquecido some depois de 12 h (turno encerrado). */
const MAX_AGE_MS = 12 * 60 * 60 * 1000

function isDraftItem(value: unknown): value is DraftItem {
  const item = value as DraftItem
  return (
    typeof item?.key === "string" &&
    typeof item.productId === "string" &&
    typeof item.name === "string" &&
    typeof item.price === "number" &&
    typeof item.quantity === "number" &&
    Array.isArray(item.optionIds) &&
    (item.pizza === undefined || isDraftPizza(item.pizza))
  )
}

export function loadDraft(orderId: string): DraftItem[] {
  try {
    const raw = window.localStorage.getItem(PREFIX + orderId)
    if (!raw) return []
    const parsed = JSON.parse(raw) as { savedAt?: number; items?: unknown[] }
    if (!parsed.savedAt || Date.now() - parsed.savedAt > MAX_AGE_MS || !Array.isArray(parsed.items)) {
      window.localStorage.removeItem(PREFIX + orderId)
      return []
    }
    return parsed.items.filter(isDraftItem).map((item) => ({ ...item, notes: item.notes ?? "", options: item.options ?? [] }))
  } catch {
    return []
  }
}

export function saveDraft(orderId: string, items: DraftItem[]) {
  try {
    if (items.length === 0) window.localStorage.removeItem(PREFIX + orderId)
    else window.localStorage.setItem(PREFIX + orderId, JSON.stringify({ savedAt: Date.now(), items }))
  } catch {
    // Sem armazenamento: o rascunho vale só enquanto a janela estiver aberta.
  }
}

/** Quantos itens a comanda tem montados e ainda não enviados (para avisar no mapa de mesas). */
export function draftCount(orderId: string) {
  return loadDraft(orderId).length
}
