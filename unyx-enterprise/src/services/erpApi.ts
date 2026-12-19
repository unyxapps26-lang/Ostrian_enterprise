// Financeiro, estoque, compras e comercial.
// Tabelas e funções SQL em supabase/recovered_db_only_objects_2026-11.sql.

import type { CreditSnapshot } from "@/lib/credit"
import { fetchAllPages } from "@/lib/fetchAllPages"
import { supabase } from "@/lib/supabase"

function raise(error: { message: string } | null) {
  if (error) throw new Error(error.message)
}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}) {
  const { data, error } = await supabase.rpc(fn, args)
  raise(error)
  return data as T
}

async function insertRows(table: string, rows: Record<string, unknown> | Record<string, unknown>[]) {
  const { error } = await supabase.from(table).insert(rows)
  raise(error)
}

async function updateRow(table: string, id: string, values: Record<string, unknown>) {
  const { error } = await supabase.from(table).update(values).eq("id", id)
  raise(error)
}

async function deleteRow(table: string, id: string) {
  const { error } = await supabase.from(table).delete().eq("id", id)
  raise(error)
}

// ================================================================ financeiro

export type OpenStatus = "open" | "paid" | "cancelled"
export type PaymentMethodKey = "cash" | "pix" | "debit_card" | "credit_card" | "transfer" | "other"

export interface Receivable {
  id: string
  branch_id: string | null
  customer_id: string
  sale_id: string | null
  description: string | null
  installment_no: number
  installments_total: number
  amount: number
  paid_amount: number
  due_date: string
  status: OpenStatus
  paid_at: string | null
  created_at: string
  customers?: { name: string; customer_code: string | null } | null
}

export interface Payable {
  id: string
  supplier_id: string | null
  purchase_order_id: string | null
  description: string
  category: string | null
  installment_no: number
  installments_total: number
  amount: number
  due_date: string
  status: OpenStatus
  paid_at: string | null
  created_at: string
  suppliers?: { name: string } | null
}

export interface FinanceEntry {
  id: string
  kind: "income" | "expense"
  category: string
  description: string | null
  amount: number
  entry_date: string
  status: "paid" | "pending"
  created_at: string
}

export interface BankAccount {
  id: string
  name: string
  active: boolean
}

export interface BankStatementLine {
  id: string
  account_id: string
  line_date: string
  description: string | null
  amount: number
  matched_type: "receivable" | "payable" | "entry" | null
  matched_id: string | null
  reconciled: boolean
  created_at: string
}

export type CustomerCredit = CreditSnapshot

export async function listReceivables() {
  const { data, error } = await supabase
    .from("receivables")
    .select("*, customers(name, customer_code)")
    .order("due_date", { ascending: true })
    .limit(500)
  raise(error)
  return (data ?? []) as Receivable[]
}

export const createReceivables = (input: {
  customerId: string
  amount: number
  installments: number
  firstDue: string | null
  intervalDays: number
  description: string | null
}) =>
  rpc<number>("create_receivables", {
    p_customer: input.customerId,
    p_amount: input.amount,
    p_installments: input.installments,
    p_first_due: input.firstDue,
    p_interval_days: input.intervalDays,
    p_description: input.description,
  })

export const receivePayment = (input: { id: string; amount: number; method: PaymentMethodKey }) =>
  rpc<Receivable>("receive_payment", { p_receivable: input.id, p_amount: input.amount, p_method: input.method })

export const cancelReceivable = (id: string) => rpc<void>("cancel_receivable", { p_receivable: id })

export const getCustomerCredit = (customerId: string) =>
  rpc<CustomerCredit | null>("customer_credit", { p_customer: customerId })

/** Depois da venda no PDV: grava o canal e lança o valor a prazo no contas a receber. */
export const posAttachCommercial = (input: {
  saleId: string
  channel: "retail" | "wholesale"
  credit: number
  installments: number
  intervalDays: number
}) =>
  rpc<number>("pos_attach_commercial", {
    p_sale: input.saleId,
    p_channel: input.channel,
    p_credit: input.credit,
    p_installments: input.installments,
    p_first_due: null,
    p_interval_days: input.intervalDays,
  })

export async function listPayables() {
  const { data, error } = await supabase
    .from("payables")
    .select("*, suppliers(name)")
    .order("due_date", { ascending: true })
    .limit(500)
  raise(error)
  return (data ?? []) as Payable[]
}

export async function createPayables(input: {
  supplierId: string | null
  description: string
  category: string | null
  amount: number
  installments: number
  firstDue: string
  intervalDays: number
}) {
  const n = Math.max(1, Math.floor(input.installments))
  const each = Math.floor((input.amount / n) * 100) / 100
  const rest = Math.round((input.amount - each * n) * 100) / 100
  const first = new Date(`${input.firstDue}T12:00:00`)
  const rows = Array.from({ length: n }, (_, i) => {
    const due = new Date(first)
    due.setDate(due.getDate() + i * input.intervalDays)
    return {
      supplier_id: input.supplierId,
      description: input.description,
      category: input.category,
      installment_no: i + 1,
      installments_total: n,
      amount: i === n - 1 ? Math.round((each + rest) * 100) / 100 : each,
      due_date: due.toISOString().slice(0, 10),
    }
  })
  await insertRows("payables", rows)
}

export const payPayable = (id: string) => rpc<void>("pay_payable", { p_id: id })
export const cancelPayable = (id: string) => updateRow("payables", id, { status: "cancelled" })

export async function listFinanceEntries() {
  const { data, error } = await supabase
    .from("finance_entries")
    .select("*")
    .order("entry_date", { ascending: false })
    .limit(500)
  raise(error)
  return (data ?? []) as FinanceEntry[]
}

export const createFinanceEntry = (input: Omit<FinanceEntry, "id" | "created_at">) =>
  insertRows("finance_entries", input)
export const deleteFinanceEntry = (id: string) => deleteRow("finance_entries", id)

export async function listBankAccounts() {
  const { data, error } = await supabase.from("bank_accounts").select("*").order("name")
  raise(error)
  return (data ?? []) as BankAccount[]
}

export const createBankAccount = (name: string) => insertRows("bank_accounts", { name })

export async function listStatementLines(accountId: string) {
  const { data, error } = await supabase
    .from("bank_statement_lines")
    .select("*")
    .eq("account_id", accountId)
    .order("line_date", { ascending: false })
    .limit(300)
  raise(error)
  return (data ?? []) as BankStatementLine[]
}

export const createStatementLines = (
  rows: Array<{ account_id: string; line_date: string; description: string | null; amount: number }>
) => insertRows("bank_statement_lines", rows)
export const deleteStatementLine = (id: string) => deleteRow("bank_statement_lines", id)

export const reconcileStatementLine = (input: {
  lineId: string
  type: "receivable" | "payable" | "entry"
  id: string
}) => rpc<void>("reconcile_statement_line", { p_line: input.lineId, p_type: input.type, p_id: input.id })

export const unreconcileStatementLine = (id: string) =>
  updateRow("bank_statement_lines", id, { reconciled: false, matched_type: null, matched_id: null })

// ================================================================ estoque

export type StockKind =
  | "opening"
  | "in"
  | "out"
  | "adjust"
  | "inventory"
  | "transfer_in"
  | "transfer_out"
  | "return"
  | "auto"

export interface Warehouse {
  id: string
  branch_id: string | null
  name: string
  is_default: boolean
  active: boolean
  created_at: string
}

export interface StockBalance {
  product_id: string
  warehouse_id: string
  quantity: number
}

export interface StockMovement {
  id: string
  product_id: string
  warehouse_id: string
  kind: StockKind
  quantity: number
  unit_cost: number | null
  lot_code: string | null
  expires_on: string | null
  reason: string | null
  ref_type: string | null
  created_at: string
  products?: { name: string; unit: string | null } | null
  warehouses?: { name: string } | null
}

export interface StockLot {
  id: string
  product_id: string
  warehouse_id: string
  lot_code: string
  expires_on: string | null
  quantity: number
  products?: { name: string; unit: string | null } | null
  warehouses?: { name: string } | null
}

export async function listWarehouses() {
  const { data, error } = await supabase
    .from("warehouses")
    .select("*")
    .order("is_default", { ascending: false })
    .order("name")
  raise(error)
  return (data ?? []) as Warehouse[]
}

export async function saveWarehouse(input: {
  id?: string
  name: string
  branch_id: string | null
  is_default: boolean
  active: boolean
}) {
  // Só um depósito padrão por empresa: desmarca os outros antes.
  if (input.is_default) {
    const { error } = await supabase.from("warehouses").update({ is_default: false }).eq("is_default", true)
    raise(error)
  }
  const values = { name: input.name, branch_id: input.branch_id, is_default: input.is_default, active: input.active }
  if (input.id) await updateRow("warehouses", input.id, values)
  else await insertRows("warehouses", values)
}

export async function listStockBalances(warehouseId?: string | null) {
  const data = await rpc<StockBalance[] | null>("stock_balances", { p_warehouse: warehouseId ?? null })
  return (data ?? []).map((row) => ({ ...row, quantity: Number(row.quantity) }))
}

export async function listStockMovements(limit = 300) {
  const { data, error } = await supabase
    .from("stock_movements")
    .select("*, products(name, unit), warehouses(name)")
    .order("created_at", { ascending: false })
    .limit(limit)
  raise(error)
  return (data ?? []) as StockMovement[]
}

export async function listStockLots() {
  const { data, error } = await supabase
    .from("stock_lots")
    .select("*, products(name, unit), warehouses(name)")
    .gt("quantity", 0)
    .order("expires_on", { ascending: true, nullsFirst: false })
    .limit(500)
  raise(error)
  return (data ?? []) as StockLot[]
}

export const registerStockMovement = (input: {
  productId: string
  kind: "in" | "out" | "adjust"
  quantity: number
  warehouseId: string | null
  lotCode: string | null
  expiresOn: string | null
  unitCost: number | null
  reason: string | null
}) =>
  rpc("register_stock_movement", {
    p_product: input.productId,
    p_kind: input.kind,
    p_quantity: input.quantity,
    p_warehouse: input.warehouseId,
    p_lot_code: input.lotCode,
    p_expires_on: input.expiresOn,
    p_unit_cost: input.unitCost,
    p_reason: input.reason,
  })

export const transferStock = (input: {
  productId: string
  fromId: string
  toId: string
  quantity: number
  reason: string | null
}) =>
  rpc<void>("transfer_stock", {
    p_product: input.productId,
    p_from: input.fromId,
    p_to: input.toId,
    p_quantity: input.quantity,
    p_reason: input.reason,
  })

export const applyInventory = (input: {
  warehouseId: string
  counts: Array<{ product_id: string; counted: number }>
  reason: string
}) => rpc<number>("apply_inventory", { p_warehouse: input.warehouseId, p_counts: input.counts, p_reason: input.reason })

// ================================================================ compras

export type PurchaseOrderStatus = "draft" | "sent" | "partial" | "received" | "cancelled"

export interface Supplier {
  id: string
  name: string
  document: string | null
  contact_name: string | null
  phone: string | null
  email: string | null
  notes: string | null
  active: boolean
  created_at: string
  /** Do cadastro completo (supabase/suppliers_full.sql); ausentes antes dele. */
  code?: number | null
  status?: "active" | "inactive" | "blocked" | "review"
  allow_purchases?: boolean
  category?: string | null
  city?: string | null
  state?: string | null
}

export interface PurchaseOrderItem {
  id: string
  purchase_order_id: string
  product_id: string
  product_name: string
  quantity: number
  unit_cost: number
  received_quantity: number
}

export interface PurchaseOrder {
  id: string
  number: number
  supplier_id: string
  status: PurchaseOrderStatus
  expected_date: string | null
  total_amount: number
  notes: string | null
  created_at: string
  suppliers?: { name: string } | null
  purchase_order_items?: PurchaseOrderItem[]
}

export interface PurchaseRequest {
  id: string
  product_id: string | null
  product_name: string
  quantity: number
  status: "open" | "ordered" | "cancelled"
  notes: string | null
  created_at: string
}

export interface SupplierQuote {
  id: string
  product_id: string
  supplier_id: string
  unit_cost: number
  min_quantity: number
  valid_until: string | null
  quoted_at: string
  notes: string | null
  products?: { name: string } | null
  suppliers?: { name: string } | null
}

export async function listSuppliers() {
  const { data, error } = await supabase.from("suppliers").select("*").order("name")
  raise(error)
  return (data ?? []) as Supplier[]
}

/** Salva o fornecedor e devolve o id (útil para selecioná-lo logo após criar). */
export async function saveSupplier(input: Omit<Supplier, "id" | "created_at"> & { id?: string }) {
  const { id, ...values } = input
  if (id) {
    await updateRow("suppliers", id, values)
    return id
  }
  const { data, error } = await supabase.from("suppliers").insert(values).select("id").single()
  raise(error)
  return (data as { id: string }).id
}

export const deleteSupplier = (id: string) => deleteRow("suppliers", id)

export async function listPurchaseOrders() {
  const { data, error } = await supabase
    .from("purchase_orders")
    .select("*, suppliers(name), purchase_order_items(*)")
    .order("created_at", { ascending: false })
    .limit(200)
  raise(error)
  return (data ?? []) as PurchaseOrder[]
}

export async function createPurchaseOrder(input: {
  supplierId: string
  expectedDate: string | null
  notes: string | null
  items: Array<{ product_id: string; product_name: string; quantity: number; unit_cost: number }>
  requestIds?: string[]
}) {
  const total = input.items.reduce((sum, item) => sum + item.quantity * item.unit_cost, 0)
  const { data, error } = await supabase
    .from("purchase_orders")
    .insert({
      supplier_id: input.supplierId,
      expected_date: input.expectedDate,
      notes: input.notes,
      total_amount: Math.round(total * 100) / 100,
    })
    .select("id")
    .single()
  raise(error)
  const orderId = (data as { id: string }).id
  const { error: itemsError } = await supabase
    .from("purchase_order_items")
    .insert(input.items.map((item) => ({ ...item, purchase_order_id: orderId })))
  if (itemsError) {
    await supabase.from("purchase_orders").delete().eq("id", orderId)
    raise(itemsError)
  }
  if (input.requestIds?.length) {
    const { error: reqError } = await supabase
      .from("purchase_requests")
      .update({ status: "ordered" })
      .in("id", input.requestIds)
    raise(reqError)
  }
  return orderId
}

export const setPurchaseOrderStatus = (id: string, status: PurchaseOrderStatus) =>
  updateRow("purchase_orders", id, { status })

export const receivePurchaseOrder = (input: {
  orderId: string
  items: Array<{
    item_id: string
    quantity: number
    lot_code?: string
    expires_on?: string
    /** Produto com grade: quanto chegou de cada combinação (soma = quantity). */
    variants?: Array<{ variant_id: string; quantity: number }>
  }>
  warehouseId: string | null
  firstDue: string | null
  installments: number
}) =>
  rpc("receive_purchase_order", {
    p_po: input.orderId,
    p_items: input.items,
    p_warehouse: input.warehouseId,
    p_first_due: input.firstDue,
    p_installments: input.installments,
  })

export async function listPurchaseRequests() {
  const { data, error } = await supabase
    .from("purchase_requests")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(300)
  raise(error)
  return (data ?? []) as PurchaseRequest[]
}

export const createPurchaseRequest = (input: {
  product_id: string | null
  product_name: string
  quantity: number
  notes: string | null
}) => insertRows("purchase_requests", input)

export const setPurchaseRequestStatus = (id: string, status: PurchaseRequest["status"]) =>
  updateRow("purchase_requests", id, { status })

export async function listSupplierQuotes() {
  const { data, error } = await supabase
    .from("supplier_quotes")
    .select("*, products(name), suppliers(name)")
    .order("quoted_at", { ascending: false })
    .limit(500)
  raise(error)
  return (data ?? []) as SupplierQuote[]
}

export const createSupplierQuote = (input: {
  product_id: string
  supplier_id: string
  unit_cost: number
  min_quantity: number
  valid_until: string | null
  notes: string | null
}) => insertRows("supplier_quotes", input)

export const deleteSupplierQuote = (id: string) => deleteRow("supplier_quotes", id)

// ================================================================ comercial

export type QuoteStatus = "draft" | "sent" | "approved" | "rejected" | "expired"

export interface PriceTable {
  id: string
  name: string
  kind: "retail" | "wholesale" | "custom"
  active: boolean
  created_at: string
}

export interface ProductPrice {
  id: string
  product_id: string
  price_table_id: string
  min_quantity: number
  price: number
  products?: { name: string; unit: string | null; price: number } | null
}

export interface QuoteItem {
  id: string
  quote_id: string
  product_id: string | null
  product_name: string
  quantity: number
  unit_price: number
  total_amount: number
}

export interface Quote {
  id: string
  number: number
  branch_id: string | null
  customer_id: string | null
  customer_name: string | null
  price_table_id: string | null
  status: QuoteStatus
  valid_until: string | null
  subtotal: number
  discount_amount: number
  total_amount: number
  notes: string | null
  created_at: string
  /** Pedido de venda (supabase/retail_sales_orders.sql): nulo enquanto é só orçamento. */
  order_status?: SalesOrderStatus | null
  order_payment?: "cash" | "credit" | null
  ordered_at?: string | null
  order_status_at?: string | null
  sale_id?: string | null
  delivery_id?: string | null
  credit_released_at?: string | null
  credit_released_amount?: number | null
  order_history?: Array<{ status: SalesOrderStatus; at: string; by: string | null; note: string | null }> | null
  customers?: { name: string; customer_code: string | null } | null
  quote_items?: QuoteItem[]
}

export type SalesOrderStatus = "awaiting_credit" | "approved" | "picking" | "checked" | "invoiced" | "delivered" | "cancelled"

export interface SaleReturn {
  id: string
  sale_id: string
  kind: "return" | "exchange"
  reason: string | null
  refund_method: "cash" | "pix" | "card" | "store_credit" | "none"
  refund_amount: number
  restocked: boolean
  created_at: string
  customers?: { name: string } | null
  sale_return_items?: Array<{ id: string; product_name: string; quantity: number; total_amount: number }>
}

export interface SellerGoal {
  id: string
  profile_id: string
  month: string
  target_amount: number
}

export interface CommissionRule {
  id: string
  profile_id: string | null
  percent: number
}

export interface SellerSale {
  user_profile_id: string | null
  total_amount: number
  sold_at: string
}

export async function listPriceTables() {
  const { data, error } = await supabase.from("price_tables").select("*").order("name")
  raise(error)
  return (data ?? []) as PriceTable[]
}

export async function savePriceTable(input: { id?: string; name: string; kind: PriceTable["kind"]; active: boolean }) {
  const { id, ...values } = input
  if (id) await updateRow("price_tables", id, values)
  else await insertRows("price_tables", values)
}

export async function listProductPrices(priceTableId?: string | null) {
  let query = supabase.from("product_prices").select("*, products(name, unit, price)").order("min_quantity")
  if (priceTableId) query = query.eq("price_table_id", priceTableId)
  const { data, error } = await query.limit(2000)
  raise(error)
  return (data ?? []) as ProductPrice[]
}

export async function upsertProductPrice(input: {
  product_id: string
  price_table_id: string
  min_quantity: number
  price: number
}) {
  const { error } = await supabase
    .from("product_prices")
    .upsert(input, { onConflict: "product_id,price_table_id,min_quantity" })
  raise(error)
}

export const deleteProductPrice = (id: string) => deleteRow("product_prices", id)

export async function listQuotes() {
  const { data, error } = await supabase
    .from("quotes")
    .select("*, customers(name, customer_code), quote_items(*)")
    .order("created_at", { ascending: false })
    .limit(200)
  raise(error)
  return (data ?? []) as Quote[]
}

export async function saveQuote(input: {
  id?: string
  branch_id: string | null
  customer_id: string | null
  customer_name: string | null
  price_table_id: string | null
  valid_until: string | null
  discount_amount: number
  notes: string | null
  items: Array<{ product_id: string | null; product_name: string; quantity: number; unit_price: number }>
}) {
  const items = input.items.map((item) => ({
    ...item,
    total_amount: Math.round(item.quantity * item.unit_price * 100) / 100,
  }))
  const subtotal = Math.round(items.reduce((sum, item) => sum + item.total_amount, 0) * 100) / 100
  const values = {
    branch_id: input.branch_id,
    customer_id: input.customer_id,
    customer_name: input.customer_name,
    price_table_id: input.price_table_id,
    valid_until: input.valid_until,
    discount_amount: input.discount_amount,
    subtotal,
    total_amount: Math.max(0, Math.round((subtotal - input.discount_amount) * 100) / 100),
    notes: input.notes,
  }

  let quoteId = input.id
  if (quoteId) {
    await updateRow("quotes", quoteId, values)
    const { error } = await supabase.from("quote_items").delete().eq("quote_id", quoteId)
    raise(error)
  } else {
    const { data, error } = await supabase.from("quotes").insert(values).select("id").single()
    raise(error)
    quoteId = (data as { id: string }).id
  }
  await insertRows("quote_items", items.map((item) => ({ ...item, quote_id: quoteId })))
  return quoteId
}

export const setQuoteStatus = (id: string, status: QuoteStatus) => updateRow("quotes", id, { status })

/** Orçamento vira pedido. Devolve a etapa: approved, ou awaiting_credit se o crédito não cobrir. */
export async function convertQuoteToOrder(input: { id: string; payment: "cash" | "credit" }) {
  const { data, error } = await supabase.rpc("convert_quote_to_order", { p_quote: input.id, p_payment: input.payment })
  raise(error)
  return data as SalesOrderStatus
}

export async function setSalesOrderStatus(input: { id: string; status: SalesOrderStatus; note?: string | null }) {
  const { error } = await supabase.rpc("set_sales_order_status", { p_quote: input.id, p_status: input.status, p_note: input.note ?? null })
  raise(error)
}

export async function markSalesOrderInvoiced(input: { id: string; saleId: string }) {
  const { error } = await supabase.rpc("mark_sales_order_invoiced", { p_quote: input.id, p_sale: input.saleId })
  raise(error)
}

export async function linkSalesOrderDelivery(input: { id: string; deliveryId: string }) {
  const { error } = await supabase.rpc("link_sales_order_delivery", { p_quote: input.id, p_delivery: input.deliveryId })
  raise(error)
}

export async function getQuote(id: string) {
  const { data, error } = await supabase
    .from("quotes")
    .select("*, customers(name, customer_code), quote_items(*)")
    .eq("id", id)
    .maybeSingle()
  raise(error)
  return (data ?? null) as Quote | null
}
export const deleteQuote = (id: string) => deleteRow("quotes", id)

export async function listSaleReturns() {
  const { data, error } = await supabase
    .from("sale_returns")
    .select("*, customers(name), sale_return_items(id, product_name, quantity, total_amount)")
    .order("created_at", { ascending: false })
    .limit(200)
  raise(error)
  return (data ?? []) as SaleReturn[]
}

export const registerSaleReturn = (input: {
  saleId: string
  items: Array<{ sale_item_id: string; quantity: number }>
  reason: string | null
  refundMethod: SaleReturn["refund_method"]
  restock: boolean
  kind: SaleReturn["kind"]
}) =>
  rpc<SaleReturn>("register_sale_return", {
    p_sale: input.saleId,
    p_items: input.items,
    p_reason: input.reason,
    p_refund_method: input.refundMethod,
    p_restock: input.restock,
    p_kind: input.kind,
  })

export async function listSellerGoals(month: string) {
  const { data, error } = await supabase.from("seller_goals").select("*").eq("month", month)
  raise(error)
  return (data ?? []) as SellerGoal[]
}

export async function upsertSellerGoal(input: { profile_id: string; month: string; target_amount: number }) {
  const { error } = await supabase.from("seller_goals").upsert(input, { onConflict: "profile_id,month" })
  raise(error)
}

export const deleteSellerGoal = (id: string) => deleteRow("seller_goals", id)

export async function listCommissionRules() {
  const { data, error } = await supabase.from("commission_rules").select("*")
  raise(error)
  return (data ?? []) as CommissionRule[]
}

export async function saveCommissionRule(input: { id?: string; profile_id: string | null; percent: number }) {
  const { id, ...values } = input
  if (id) await updateRow("commission_rules", id, values)
  else await insertRows("commission_rules", values)
}

export const deleteCommissionRule = (id: string) => deleteRow("commission_rules", id)

/** Vendas concluídas do mês, para metas e comissões. */
export async function listMonthSales(month: string) {
  const start = `${month.slice(0, 7)}-01T00:00:00`
  const next = new Date(`${month.slice(0, 7)}-01T12:00:00`)
  next.setMonth(next.getMonth() + 1)
  const end = `${next.toISOString().slice(0, 7)}-01T00:00:00`
  // O servidor devolve no máximo 1000 linhas por vez: busca o mês inteiro em páginas.
  return fetchAllPages<SellerSale>((from, to) =>
    supabase
      .from("sales")
      .select("id, user_profile_id, total_amount, sold_at")
      .eq("status", "completed")
      .gte("sold_at", start)
      .lt("sold_at", end)
      .order("id", { ascending: true })
      .range(from, to)
  )
}

// ================================================================ produto: embalagens e custo

export interface ProductPackaging {
  id: string
  product_id: string
  name: string
  units: number
  barcode: string | null
  price: number | null
  active: boolean
}

export interface CostHistoryRow {
  source: "cotacao" | "compra"
  supplier_name: string | null
  unit_cost: number
  happened_on: string
}

export async function listProductPackagings(productId: string) {
  const { data, error } = await supabase
    .from("product_packagings")
    .select("*")
    .eq("product_id", productId)
    .order("units")
  raise(error)
  return (data ?? []) as ProductPackaging[]
}

/** Atacado: mínimo e múltiplo de venda do produto (vazio = sem regra). */
export const saveProductWholesaleRules = (input: { id: string; wholesale_min_quantity: number | null; wholesale_multiple: number | null }) =>
  updateRow("products", input.id, {
    wholesale_min_quantity: input.wholesale_min_quantity,
    wholesale_multiple: input.wholesale_multiple,
  })

/** Monta ou muda a grade (tamanho × cor) do produto. Devolve quantas combinações criou e o saldo antigo zerado. */
export const saveProductGrid = (input: { productId: string; sizes: string[]; colors: string[] }) =>
  rpc<{ created: number; previous_stock: number }>("save_product_grid", {
    p_product: input.productId,
    p_sizes: input.sizes,
    p_colors: input.colors,
  })

export type GridStockMode = "in" | "out" | "count"

/** Entrada, saída ou contagem pela grade: [{variant_id, quantity}]. */
export const gridStockEntry = (input: {
  productId: string
  mode: GridStockMode
  entries: Array<{ variant_id: string; quantity: number }>
  reason?: string | null
}) =>
  rpc<number>("grid_stock_entry", {
    p_product: input.productId,
    p_entries: input.entries,
    p_mode: input.mode,
    p_reason: input.reason ?? null,
  })

/** Todas as embalagens ativas da empresa: o PDV usa para o código da caixa e o preço por embalagem. */
export async function listAllProductPackagings() {
  const { data, error } = await supabase.from("product_packagings").select("*").eq("active", true)
  raise(error)
  return (data ?? []) as ProductPackaging[]
}

export const createProductPackaging = (input: {
  product_id: string
  name: string
  units: number
  barcode: string | null
  price: number | null
}) => insertRows("product_packagings", input)

export const deleteProductPackaging = (id: string) => deleteRow("product_packagings", id)

export const listProductCostHistory = (productId: string) =>
  rpc<CostHistoryRow[] | null>("product_cost_history", { p_product: productId }).then((rows) => rows ?? [])
