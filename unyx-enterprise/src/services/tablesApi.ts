// Mesas, comandas e cozinha do restaurante (supabase/restaurant_tables.sql).
// Toda gravação passa pelas funções do banco: preço vem do cadastro, filial é conferida lá
// e fechar a conta vira uma venda normal do caixa (pos_complete_sale).

import { supabase } from "@/lib/supabase"
import type { ChosenOption } from "@/features/restaurant/menuOptions"
import type { PaymentMethod } from "@/types/domain"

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
}) {
  const { data, error } = await rpc("open_delivery_order", {
    p_branch: input.branchId,
    p_customer_name: input.customerName,
    p_customer_phone: input.customerPhone,
    p_address: input.address,
    p_fee: input.fee,
    p_eta: input.eta,
  })
  raise(error)
  return data as string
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

export interface PublicMenu {
  store: string
  branch: string | null
  items: Array<{
    id: string
    name: string
    description: string | null
    price: number
    section: string
    image_url: string | null
    sold_out: boolean
    options: Array<{ id: string; name: string; min: number; max: number; options: Array<{ id: string; name: string; price: number }> }>
  }>
}

/** Cardápio público do QR Code (sem login). */
export async function getPublicMenu(orgId: string, branchId: string | null) {
  const { data, error } = await rpc("public_menu", { p_org: orgId, p_branch: branchId })
  raise(error)
  return (data ?? null) as PublicMenu | null
}
