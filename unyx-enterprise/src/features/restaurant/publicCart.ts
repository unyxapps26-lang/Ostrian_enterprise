// Carrinho do cliente no cardápio digital (pedido pelo celular). Regras puras, sem tela.
// O banco confere tudo de novo (preço, opções, esgotado); aqui é só para o cliente ver certo.

import type { PublicCartLine, PublicMenuItem } from "@/services/tablesApi"

export const MAX_QTY = 20

export const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

export interface CartLine {
  key: string
  product_id: string
  name: string
  quantity: number
  unit_price: number
  options: string[]
  option_names: string[]
  notes: string | null
}

export function lineKey(productId: string, options: string[], notes: string | null) {
  return `${productId}|${[...options].sort().join(",")}|${(notes ?? "").trim().toLowerCase()}`
}

/** Preço de uma unidade com os adicionais escolhidos. */
export function unitPrice(item: PublicMenuItem, chosen: string[]) {
  let total = Number(item.price)
  for (const group of item.options) for (const option of group.options) if (chosen.includes(option.id)) total += Number(option.price)
  return Math.round(total * 100) / 100
}

/** Primeiro problema das opções (mínimo/máximo de cada grupo), ou null se está tudo certo. */
export function optionsProblem(item: PublicMenuItem, chosen: string[]) {
  for (const group of item.options) {
    const count = group.options.filter((o) => chosen.includes(o.id)).length
    if (count < group.min) return group.min === 1 ? `Escolha uma opção em "${group.name}".` : `Escolha ${group.min} opções em "${group.name}".`
    if (group.max > 0 && count > group.max) return `No máximo ${group.max} em "${group.name}".`
  }
  return null
}

/** Marca/desmarca uma opção; em grupo de escolha única troca a anterior. */
export function toggleOption(item: PublicMenuItem, chosen: string[], groupId: string, optionId: string) {
  const group = item.options.find((g) => g.id === groupId)
  if (!group) return chosen
  if (chosen.includes(optionId)) return chosen.filter((id) => id !== optionId)
  const inGroup = group.options.map((o) => o.id)
  if (group.max === 1) return [...chosen.filter((id) => !inGroup.includes(id)), optionId]
  const count = chosen.filter((id) => inGroup.includes(id)).length
  if (group.max > 0 && count >= group.max) return chosen
  return [...chosen, optionId]
}

export function buildLine(item: PublicMenuItem, chosen: string[], quantity: number, notes: string | null): CartLine {
  const cleanNotes = notes?.trim() ? notes.trim().slice(0, 140) : null
  const optionNames = item.options.flatMap((g) => g.options.filter((o) => chosen.includes(o.id)).map((o) => o.name))
  return {
    key: lineKey(item.id, chosen, cleanNotes),
    product_id: item.id,
    name: item.name,
    quantity: clampQty(quantity),
    unit_price: unitPrice(item, chosen),
    options: [...chosen],
    option_names: optionNames,
    notes: cleanNotes,
  }
}

const clampQty = (qty: number) => Math.max(1, Math.min(MAX_QTY, Math.round(qty)))

/** Junta com a linha igual (mesmo item, opções e observação). */
export function addLine(cart: CartLine[], line: CartLine) {
  const same = cart.find((l) => l.key === line.key)
  if (!same) return [...cart, line]
  return cart.map((l) => (l.key === line.key ? { ...l, quantity: clampQty(l.quantity + line.quantity) } : l))
}

/** Quantidade 0 tira a linha do carrinho. */
export function setLineQty(cart: CartLine[], key: string, quantity: number) {
  if (quantity <= 0) return cart.filter((l) => l.key !== key)
  return cart.map((l) => (l.key === key ? { ...l, quantity: clampQty(quantity) } : l))
}

export const cartCount = (cart: CartLine[]) => cart.reduce((n, l) => n + l.quantity, 0)
export const cartTotal = (cart: CartLine[]) => Math.round(cart.reduce((sum, l) => sum + l.unit_price * l.quantity, 0) * 100) / 100

export function toOrderItems(cart: CartLine[]): PublicCartLine[] {
  return cart.map((l) => ({ product_id: l.product_id, quantity: l.quantity, notes: l.notes, options: l.options }))
}

/** Tira do carrinho o que saiu do cardápio ou esgotou e atualiza nome e preço. */
export function reconcileCart(cart: CartLine[], items: PublicMenuItem[]) {
  return cart.flatMap((line) => {
    const item = items.find((i) => i.id === line.product_id)
    if (!item || item.sold_out) return []
    const known = new Set(item.options.flatMap((g) => g.options.map((o) => o.id)))
    if (line.options.some((id) => !known.has(id))) return []
    return [{ ...line, name: item.name, unit_price: unitPrice(item, line.options) }]
  })
}

// ---------------------------------------------------------------- guardado no celular

const cartKey = (token: string) => `unyx.menu.cart:${token}`
const ordersKey = (token: string) => `unyx.menu.orders:${token}`
const nameKey = "unyx.menu.name"

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Navegador sem armazenamento (aba anônima cheia): segue só na memória.
  }
}

export const loadCart = (token: string) => {
  const cart = read<CartLine[]>(cartKey(token), [])
  return Array.isArray(cart) ? cart : []
}
export const saveCart = (token: string, cart: CartLine[]) => write(cartKey(token), cart)

/** Pedidos enviados deste celular (id + quando), só das últimas 12 horas. */
export function loadOrderIds(token: string, now = Date.now()) {
  const list = read<Array<{ id: string; at: number }>>(ordersKey(token), [])
  return (Array.isArray(list) ? list : []).filter((o) => now - o.at < 12 * 3_600_000).slice(-20)
}
export function rememberOrder(token: string, id: string, now = Date.now()) {
  const list = [...loadOrderIds(token, now), { id, at: now }].slice(-20)
  write(ordersKey(token), list)
  return list
}

export const loadName = () => read<string>(nameKey, "")
export const saveName = (name: string) => write(nameKey, name.trim().slice(0, 60))
