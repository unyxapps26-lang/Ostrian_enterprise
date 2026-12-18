// Mesas, comandas e cozinha do restaurante (supabase/restaurant_tables.sql).
// Toda gravação passa pelas funções do banco: preço vem do cadastro, filial é conferida lá
// e fechar a conta vira uma venda normal do caixa (pos_complete_sale).

import { supabase } from "@/lib/supabase"
import type { ChosenOption } from "@/features/restaurant/menuOptions"
import type { PaymentMethod } from "@/types/domain"
import type { PublicHome } from "./homeOrdersApi"

export type PrepStation = "kitchen" | "bar" | "none"
export type TableOrderStatus = "open" | "bill_requested" | "closed" | "cancelled"
export type TableItemStatus = "pending" | "preparing" | "ready" | "delivered" | "cancelled"

export interface RestaurantTable {
  id: string
  branch_id: string
  label: string
  area: string | null
  seats: number
  sort: number
}

export interface TableItemPizza {
  size_id: string
  size: string
  slices: number
  recipe_factor: number
  flavors: Array<{ id: string; name: string; fraction: number }>
  crust_id: string | null
  crust: string | null
}

export interface TableOrderItem {
  id: string
  order_id: string
  product_id: string | null
  variant_id: string | null
  product_name: string
  quantity: number
  unit_price: number
  notes: string | null
  /** Opções escolhidas (ponto, adicionais); o preço já está em unit_price. */
  options: ChosenOption[]
  /** Pizza montada (tamanho, sabores com a fração e borda). */
  pizza?: TableItemPizza | null
  station: PrepStation
  status: TableItemStatus
  added_by_name: string | null
  created_at: string
  started_at: string | null
  ready_at: string | null
  delivered_at: string | null
  cancel_reason: string | null
}

/** Mesa, balcão (senha), retirada (cliente busca no horário) ou delivery (entrega no endereço). */
export type TableServiceType = "table" | "counter" | "pickup" | "delivery"

export interface TableOrder {
  id: string
  branch_id: string
  table_id: string | null
  service_type: TableServiceType
  customer_phone: string | null
  /** Retirada: horário combinado. Delivery: previsão de entrega. */
  pickup_at: string | null
  /** Delivery: endereço, taxa (já lançada como item) e quando saiu para entrega. */
  delivery_address?: string | null
  delivery_fee?: number | null
  dispatched_at?: string | null
  /** Endereço em campos (CEP, rua, número...); delivery_address é a linha pronta. */
  delivery_details?: unknown
  delivery_payment?: "cash" | "pix" | "credit" | "debit" | "paid" | null
  /** Dinheiro: quanto o cliente vai pagar (o motoboy leva o troco). */
  delivery_change_for?: number | null
  /** Número do pedido online (cardápio de casa), para achar quando o cliente liga. */
  online_code?: number | null
  /** Observação do pedido (ex.: delivery: "interfone quebrado"). */
  notes?: string | null
  code: number
  label: string
  status: TableOrderStatus
  guests: number
  customer_name: string | null
  opened_by_name: string | null
  opened_at: string
  closed_at: string | null
  sale_id: string | null
  service_fee_pct: number | null
  table_order_items: TableOrderItem[]
}

function raise(error: { message: string } | null) {
  if (error) throw new Error(error.message)
}

const num = (value: unknown) => Number(value ?? 0)

const rpc = (name: string, args: Record<string, unknown>) =>
  supabase.rpc(name as never, args as never) as unknown as Promise<{ data: unknown; error: { message: string } | null }>

function normalizeOrder(order: TableOrder): TableOrder {
  return {
    ...order,
    service_type: order.service_type ?? (order.table_id ? "table" : "counter"),
    service_fee_pct: order.service_fee_pct == null ? null : num(order.service_fee_pct),
    delivery_fee: order.delivery_fee == null ? null : num(order.delivery_fee),
    delivery_change_for: order.delivery_change_for == null ? null : num(order.delivery_change_for),
    table_order_items: [...(order.table_order_items ?? [])]
      .map((item) => ({
        ...item,
        quantity: num(item.quantity),
        unit_price: num(item.unit_price),
        options: Array.isArray(item.options) ? item.options : [],
      }))
      .sort((a, b) => a.created_at.localeCompare(b.created_at)),
  }
}

export async function listRestaurantTables(branchId: string) {
  const { data, error } = await supabase
    .from("restaurant_tables" as never)
    .select("id, branch_id, label, area, seats, sort")
    .eq("branch_id", branchId)
    .eq("active", true)
    .order("sort")
  raise(error)
  return (data ?? []) as unknown as RestaurantTable[]
}

// "*": colunas novas (delivery) entram sozinhas e o app segue funcionando antes do script rodar.
const ORDER_COLUMNS = "*, table_order_items(*)"

/** Comandas em aberto da filial (mapa de mesas e cozinha). */
export async function listOpenTableOrders(branchId: string) {
  const { data, error } = await supabase
    .from("table_orders" as never)
    .select(ORDER_COLUMNS)
    .eq("branch_id", branchId)
    .in("status", ["open", "bill_requested"])
    .order("opened_at")
  raise(error)
  return ((data ?? []) as unknown as TableOrder[]).map(normalizeOrder)
}

/** Comandas encerradas hoje (histórico rápido da tela). */
export async function listClosedTableOrders(branchId: string, sinceIso: string) {
  const { data, error } = await supabase
    .from("table_orders" as never)
    .select(ORDER_COLUMNS)
    .eq("branch_id", branchId)
    .in("status", ["closed", "cancelled"])
    .gte("closed_at", sinceIso)
    .order("closed_at", { ascending: false })
    .limit(100)
  raise(error)
  return ((data ?? []) as unknown as TableOrder[]).map(normalizeOrder)
}

export async function saveRestaurantTable(input: {
  branchId: string
  id: string | null
  label: string
  area: string
  seats: number
}) {
  const { data, error } = await rpc("save_restaurant_table", {
    p_branch: input.branchId,
    p_id: input.id,
    p_label: input.label,
    p_area: input.area,
    p_seats: input.seats,
    p_sort: null,
  })
  raise(error)
  return data as string
}

export async function archiveRestaurantTable(id: string) {
  const { error } = await rpc("archive_restaurant_table", { p_id: id })
  raise(error)
}

export async function openTableOrder(input: {
  branchId: string
  tableId: string | null
  label: string | null
  guests: number
  customerName: string | null
  serviceType?: TableServiceType
  customerPhone?: string | null
  pickupAt?: string | null
}) {
  const { data, error } = await rpc("open_table_order", {
    p_branch: input.branchId,
    p_table: input.tableId,
    p_label: input.label,
    p_guests: input.guests,
    p_customer_name: input.customerName,
    p_service_type: input.serviceType ?? (input.tableId ? "table" : "counter"),
    p_customer_phone: input.customerPhone ?? null,
    p_pickup_at: input.pickupAt ?? null,
  })
  raise(error)
  return data as string
}

export async function addTableOrderItems(
  orderId: string,
  items: Array<{
    product_id: string
    variant_id: string | null
    quantity: number
    notes: string | null
    /** Ids das opções escolhidas (products.option_groups). */
    options?: string[]
  }>
) {
  const { data, error } = await rpc("add_table_order_items", { p_order: orderId, p_items: items })
  raise(error)
  return num(data)
}

export async function setTableItemStatus(itemId: string, status: Exclude<TableItemStatus, "cancelled">) {
  const { error } = await rpc("set_table_item_status", { p_item: itemId, p_status: status })
  raise(error)
}

export async function cancelTableItem(itemId: string, reason: string) {
  const { error } = await rpc("cancel_table_item", { p_item: itemId, p_reason: reason })
  raise(error)
}

export async function updateTableOrder(input: {
  orderId: string
  tableId?: string | null
  guests?: number | null
  customerName?: string | null
  billRequested?: boolean | null
}) {
  const { error } = await rpc("update_table_order", {
    p_order: input.orderId,
    p_table: input.tableId ?? null,
    p_guests: input.guests ?? null,
    p_customer_name: input.customerName ?? null,
    p_bill_requested: input.billRequested ?? null,
  })
  raise(error)
}

export async function cancelTableOrder(orderId: string, reason: string) {
  const { error } = await rpc("cancel_table_order", { p_order: orderId, p_reason: reason })
  raise(error)
}

export async function closeTableOrder(input: {
  orderId: string
  sessionId: string
  operatorEmployeeId: string
  operatorPassword: string
  payments: Array<{ method: PaymentMethod; amount: number; change_amount: number }>
  serviceFeePct: number
  discountAmount: number
}) {
  const { data, error } = await rpc("close_table_order", {
    p_order: input.orderId,
    p_session_id: input.sessionId,
    p_operator_employee_id: input.operatorEmployeeId,
    p_operator_password: input.operatorPassword,
    p_payments: input.payments,
    p_service_fee_pct: input.serviceFeePct,
    p_discount_amount: input.discountAmount,
    p_manager_authorization: null,
  })
  raise(error)
  return data as string
}

/** Transfere itens para outra comanda aberta (juntar mesas, item lançado na mesa errada). */
export async function moveTableOrderItems(input: { itemIds: string[]; targetOrderId: string }) {
  const { data, error } = await rpc("move_table_order_items", { p_items: input.itemIds, p_target: input.targetOrderId })
  raise(error)
  return Number(data ?? 0)
}

/** Separa itens numa comanda nova, para pagar à parte. */
export async function splitTableOrder(input: { orderId: string; itemIds: string[]; customerName?: string | null }) {
  const { data, error } = await rpc("split_table_order", {
    p_order: input.orderId,
    p_items: input.itemIds,
    p_customer_name: input.customerName ?? null,
  })
  raise(error)
  return data as string
}

/** Delivery: abre o pedido com endereço e taxa (a taxa já entra como item da conta). */
export async function openDeliveryOrder(input: {
  branchId: string
  customerName: string
  customerPhone: string
  address: string
  fee: number
  eta: string | null
  details?: Record<string, string> | null
  payment?: TableOrder["delivery_payment"]
  changeFor?: number | null
  notes?: string | null
}) {
  const base = {
    p_branch: input.branchId,
    p_customer_name: input.customerName,
    p_customer_phone: input.customerPhone,
    p_address: input.address,
    p_fee: input.fee,
    p_eta: input.eta,
  }
  const { data, error } = await rpc("open_delivery_order", {
    ...base,
    p_details: input.details ?? null,
    p_payment: input.payment ?? null,
    p_change_for: input.changeFor ?? null,
    p_notes: input.notes ?? null,
  })
  // Banco ainda sem restaurant_delivery_details.sql: abre sem pagamento/campos (não trava o caixa).
  if (error && /open_delivery_order|schema cache|function/i.test(error.message) && /could not find|does not exist|schema cache/i.test(error.message)) {
    const retry = await rpc("open_delivery_order", base)
    raise(retry.error)
    return retry.data as string
  }
  raise(error)
  return data as string
}

export async function setDeliveryPayment(input: { orderId: string; payment: TableOrder["delivery_payment"]; changeFor: number | null }) {
  const { error } = await rpc("set_delivery_payment", { p_order: input.orderId, p_payment: input.payment, p_change_for: input.changeFor })
  if (error && /set_delivery_payment/i.test(error.message)) {
    throw new Error("Rode o script restaurant_delivery_details.sql no Supabase para trocar a forma de pagamento.")
  }
  raise(error)
}

/** Último delivery deste telefone (nome e endereço para preencher o pedido novo). */
export async function findDeliveryCustomer(branchId: string, phone: string) {
  const { data, error } = await supabase
    .from("table_orders" as never)
    .select("*")
    .eq("branch_id", branchId)
    .eq("service_type", "delivery")
    .eq("customer_phone", phone)
    .order("opened_at", { ascending: false })
    .limit(1)
  if (error) return null
  const row = ((data ?? []) as unknown as Array<Partial<TableOrder>>)[0]
  return row ? { name: row.customer_name ?? null, address: row.delivery_address ?? null, details: row.delivery_details ?? null } : null
}

export async function setDeliveryDispatched(input: { orderId: string; dispatched: boolean }) {
  const { error } = await rpc("set_delivery_dispatched", { p_order: input.orderId, p_dispatched: input.dispatched })
  raise(error)
}

// ---------------------------------------------------------------- reservas

export type ReservationStatus = "booked" | "seated" | "no_show" | "cancelled"

export interface Reservation {
  id: string
  branch_id: string
  table_id: string | null
  customer_name: string
  customer_phone: string | null
  party_size: number
  reserved_for: string
  notes: string | null
  status: ReservationStatus
  order_id: string | null
}

export async function listReservations(branchId: string, fromIso: string, toIso: string) {
  const { data, error } = await supabase
    .from("restaurant_reservations" as never)
    .select("id, branch_id, table_id, customer_name, customer_phone, party_size, reserved_for, notes, status, order_id")
    .eq("branch_id", branchId)
    .gte("reserved_for", fromIso)
    .lt("reserved_for", toIso)
    .order("reserved_for")
  if (error && /restaurant_reservations|schema cache|does not exist/i.test(error.message)) {
    throw new Error("Reservas ainda não liberadas: rode o script restaurant_delivery_reservations.sql no Supabase.")
  }
  raise(error)
  return (data ?? []) as unknown as Reservation[]
}

export async function saveReservation(input: {
  id: string | null
  branchId: string
  customerName: string
  customerPhone: string | null
  partySize: number
  reservedFor: string
  tableId: string | null
  notes: string | null
}) {
  const { data, error } = await rpc("save_reservation", {
    p_id: input.id,
    p_branch: input.branchId,
    p_customer_name: input.customerName,
    p_customer_phone: input.customerPhone,
    p_party_size: input.partySize,
    p_reserved_for: input.reservedFor,
    p_table: input.tableId,
    p_notes: input.notes,
  })
  raise(error)
  return data as string
}

export async function setReservationStatus(input: { id: string; status: ReservationStatus; orderId?: string | null }) {
  const { error } = await rpc("set_reservation_status", { p_id: input.id, p_status: input.status, p_order: input.orderId ?? null })
  raise(error)
}

// ---------------------------------------------------------------- cardápio digital

export type PublicMenuItem = {
  id: string
  name: string
  description: string | null
  price: number
  section: string
  image_url: string | null
  sold_out: boolean
  options: Array<{ id: string; name: string; min: number; max: number; options: Array<{ id: string; name: string; price: number }> }>
  /** Sabor de pizza: preço em cada tamanho (só vem quando a casa tem pizzaria). */
  pizza_prices?: Record<string, number> | null
}

/** Pizzaria no cardápio do cliente: tamanhos e bordas para montar a pizza. */
export interface PublicPizza {
  sizes: Array<{ id: string; name: string; slices: number; max_flavors: number }>
  crusts: Array<{ id: string; name: string; prices: Record<string, number> }>
}

export interface PublicMenu {
  store: string
  branch: string | null
  /** Identidade da casa no cardápio (null até o dono configurar). */
  logo?: string | null
  cover?: string | null
  tagline?: string | null
  theme?: string | null
  /** Mesa do QR Code (quando o link é de uma mesa). */
  table?: string | null
  /** Mesa do QR guardada para uma reserva agora: o cliente não pede por ela. */
  reserved?: boolean
  /** O cliente pode pedir pelo celular (mesa do QR + pedidos ligados na filial). */
  ordering?: boolean
  /** Tamanhos e bordas (null = a casa não vende pizza montada). */
  pizza?: PublicPizza | null
  /** Pedido de casa (delivery / retirada) quando o link não é de mesa e a filial ligou. */
  home?: PublicHome | null
  /** Várias filiais recebendo pedidos e nenhuma no link: o cliente escolhe. */
  home_branches?: Array<{ id: string; name: string }> | null
  items: PublicMenuItem[]
}

/** Cardápio público do QR Code (sem login). tableToken = código secreto da mesa no QR. */
export async function getPublicMenu(orgId: string, branchId: string | null, tableToken: string | null = null) {
  const { data, error } = await rpc("public_menu", { p_org: orgId, p_branch: branchId, ...(tableToken ? { p_table: tableToken } : {}) })
  raise(error)
  return (data ?? null) as PublicMenu | null
}

export interface MenuBranding {
  logo: string | null
  cover: string | null
  tagline: string | null
  theme: string | null
}

/** Dono/gerente salva logo, capa e frase do cardápio digital. */
export async function saveMenuBranding(input: MenuBranding) {
  const { error } = await rpc("save_menu_branding", {
    p_logo_url: input.logo,
    p_cover_url: input.cover,
    p_tagline: input.tagline,
    p_theme: input.theme,
  })
  if (error?.message.includes("save_menu_branding")) {
    throw new Error("Ainda não liberado: rode o script restaurant_menu_branding.sql no Supabase.")
  }
  raise(error)
}

export interface PublicCartLine {
  product_id: string | null
  quantity: number
  notes: string | null
  options: string[]
  /** Pizza montada pelo cliente (o banco confere tamanho, sabores e borda). */
  pizza?: { size_id: string; flavors: string[]; crust_id: string | null }
}

/** Cliente envia o pedido da mesa; devolve o id para acompanhar. */
export async function placePublicOrder(input: { tableToken: string; customerName: string | null; items: PublicCartLine[] }) {
  const { data, error } = await rpc("public_place_order", {
    p_table: input.tableToken,
    p_customer_name: input.customerName,
    p_items: input.items,
  })
  raise(error)
  return data as string
}

export type OnlineOrderStatus = "pending" | "accepted" | "rejected"

export interface PublicOrderStatus {
  id: string
  status: OnlineOrderStatus
  reject_reason: string | null
  created_at: string
  total: number
  table: string
  items: Array<{ name: string; quantity: number; status: TableItemStatus | null }>
}

export async function getPublicOrders(ids: string[]) {
  if (ids.length === 0) return []
  const { data, error } = await rpc("public_online_orders", { p_ids: ids })
  raise(error)
  return ((data ?? []) as PublicOrderStatus[]).map((o) => ({ ...o, total: num(o.total) }))
}

export async function callWaiter(input: { tableToken: string; kind: TableCallKind }) {
  const { error } = await rpc("public_call_waiter", { p_table: input.tableToken, p_kind: input.kind })
  raise(error)
}

// ---------------------------------------------------------------- pedidos pelo celular (equipe)

export type OnlineOrdersMode = "off" | "approve" | "auto"
export type TableCallKind = "waiter" | "bill"

export interface OnlineOrder {
  id: string
  branch_id: string
  table_id: string | null
  table_label: string
  customer_name: string | null
  items: Array<{ product_id: string; quantity: number; notes: string | null; name: string; option_names: string[]; unit_price: number }>
  total: number
  status: OnlineOrderStatus
  created_at: string
}

export interface TableCall {
  id: string
  table_id: string | null
  table_label: string
  kind: TableCallKind
  created_at: string
}

const missingOnline = (message: string) => /restaurant_(online_orders|table_calls|settings)|schema cache|does not exist/i.test(message)
const ONLINE_SQL_MESSAGE = "Pedido pelo celular ainda não liberado: rode o script restaurant_online_orders.sql no Supabase."

export async function getOnlineOrdersMode(branchId: string): Promise<OnlineOrdersMode | null> {
  const { data, error } = await supabase
    .from("restaurant_settings" as never)
    .select("online_orders")
    .eq("branch_id", branchId)
    .maybeSingle()
  // null = script ainda não rodou (a tela esconde a função sem quebrar).
  if (error && missingOnline(error.message)) return null
  raise(error)
  return ((data as { online_orders?: OnlineOrdersMode } | null)?.online_orders ?? "off") as OnlineOrdersMode
}

export async function saveOnlineOrdersMode(input: { branchId: string; mode: OnlineOrdersMode }) {
  const { error } = await rpc("save_restaurant_settings", { p_branch: input.branchId, p_online_orders: input.mode })
  if (error && missingOnline(error.message)) throw new Error(ONLINE_SQL_MESSAGE)
  raise(error)
}

/** Mesas com o código do QR (só para quem cuida do cardápio). */
export async function listTableQrTokens(branchId: string) {
  const { data, error } = await supabase
    .from("restaurant_tables" as never)
    .select("id, label, area, sort, qr_token")
    .eq("branch_id", branchId)
    .eq("active", true)
    .order("sort")
  if (error && /qr_token/i.test(error.message)) throw new Error(ONLINE_SQL_MESSAGE)
  raise(error)
  return (data ?? []) as unknown as Array<{ id: string; label: string; area: string | null; sort: number; qr_token: string }>
}

export async function resetTableQr(tableId: string) {
  const { data, error } = await rpc("reset_table_qr", { p_table: tableId })
  raise(error)
  return data as string
}

export async function listPendingOnlineOrders(branchId: string) {
  const { data, error } = await supabase
    .from("restaurant_online_orders" as never)
    .select("*")
    .eq("branch_id", branchId)
    .eq("status", "pending")
    .order("created_at")
  if (error && missingOnline(error.message)) return []
  raise(error)
  // Pedidos de casa (delivery / retirada) ficam na tela Delivery, não nas Mesas.
  return ((data ?? []) as unknown as Array<OnlineOrder & { channel?: string }>)
    .filter((o) => !o.channel || o.channel === "table")
    .map((o) => ({ ...o, total: num(o.total) }))
}

export async function acceptOnlineOrder(id: string) {
  const { data, error } = await rpc("accept_online_order", { p_id: id })
  raise(error)
  return data as string
}

export async function rejectOnlineOrder(input: { id: string; reason: string | null }) {
  const { error } = await rpc("reject_online_order", { p_id: input.id, p_reason: input.reason })
  raise(error)
}

export async function listOpenTableCalls(branchId: string) {
  const { data, error } = await supabase
    .from("restaurant_table_calls" as never)
    .select("id, table_id, table_label, kind, created_at")
    .eq("branch_id", branchId)
    .is("resolved_at", null)
    .order("created_at")
  if (error && missingOnline(error.message)) return []
  raise(error)
  return (data ?? []) as unknown as TableCall[]
}

export async function resolveTableCall(id: string) {
  const { error } = await rpc("resolve_table_call", { p_id: id })
  raise(error)
}
