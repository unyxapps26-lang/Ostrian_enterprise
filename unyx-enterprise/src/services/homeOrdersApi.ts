// Pedido de casa pelo cardápio digital: delivery e retirada (supabase/restaurant_home_orders.sql).
// O cliente (sem login) só fala com o banco por funções públicas; o preço é sempre calculado lá.

import { supabase } from "@/lib/supabase"
import type { DeliveryDetails } from "@/features/restaurant/deliveryInfo"
import type { HomeHour } from "@/features/restaurant/homeHours"
import type { PixKeyType } from "@/features/restaurant/pix"

import type { PublicCartLine } from "./tablesApi"

function raise(error: { message: string } | null) {
  if (error) throw new Error(error.message)
}

const num = (value: unknown) => Number(value ?? 0)

const rpc = (name: string, args: Record<string, unknown>) =>
  supabase.rpc(name as never, args as never) as unknown as Promise<{ data: unknown; error: { message: string } | null }>

export const HOME_SQL_MESSAGE = "Pedidos de casa ainda não liberados: rode o script restaurant_home_orders.sql no Supabase."
const missingHome = (message: string) => /home_|channel|public_place_home_order|accept_home_order|schema cache|does not exist|could not find/i.test(message)

export type HomeOrderType = "delivery" | "pickup"
export type HomePayment = "credit" | "debit" | "cash" | "pix"

export interface DeliveryZone {
  name: string
  fee: number
}

/** O que o cliente vê no cardápio para pedir de casa (vem dentro de public_menu). */
export interface PublicHome {
  branch_id: string
  /** Aberto agora (no horário e sem pausa). */
  open: boolean
  paused: boolean
  delivery: boolean
  pickup: boolean
  delivery_fee: number
  free_delivery_over: number | null
  zones: DeliveryZone[]
  min_order: number
  delivery_eta: number
  pickup_eta: number
  payments: { card: boolean; cash: boolean; pix: boolean }
  pix: { key: string; type: PixKeyType; name: string; city: string } | null
  whatsapp: string | null
  hours: HomeHour[]
  notice: string | null
}

export interface HomeOrderInput {
  orgId: string
  branchId: string | null
  type: HomeOrderType
  name: string
  phone: string
  address: DeliveryDetails | null
  payment: HomePayment
  changeFor: number | null
  notes: string | null
  items: PublicCartLine[]
}

export async function placeHomeOrder(input: HomeOrderInput) {
  const { data, error } = await rpc("public_place_home_order", {
    p_org: input.orgId,
    p_branch: input.branchId,
    p_order: {
      type: input.type,
      name: input.name,
      phone: input.phone,
      address: input.address,
      payment: input.payment,
      change_for: input.changeFor,
      notes: input.notes,
      items: input.items,
    },
  })
  raise(error)
  const result = data as { id: string; code: number; total: number; fee: number }
  return { ...result, total: num(result.total), fee: num(result.fee) }
}

/** Etapa do pedido para o cliente. */
export type HomeOrderStep = "received" | "preparing" | "ready" | "dispatched" | "done" | "rejected" | "cancelled"

export interface PublicHomeOrder {
  id: string
  code: number
  type: HomeOrderType
  status: "pending" | "accepted" | "rejected"
  step: HomeOrderStep
  reject_reason: string | null
  created_at: string
  decided_at: string | null
  eta_at: string | null
  dispatched_at: string | null
  customer_name: string
  total: number
  fee: number
  payment: HomePayment | null
  paid: boolean
  /** O cliente já anexou o comprovante do Pix (supabase/restaurant_home_receipts.sql). */
  receipt?: boolean
  items: Array<{ name: string; quantity: number; unit_price: number; notes: string | null }>
  whatsapp: string | null
}

export async function getHomeOrder(id: string) {
  const { data, error } = await rpc("public_home_order", { p_id: id })
  raise(error)
  if (!data) return null
  const o = data as PublicHomeOrder
  return {
    ...o,
    total: num(o.total),
    fee: num(o.fee),
    items: (o.items ?? []).map((i) => ({ ...i, quantity: num(i.quantity), unit_price: num(i.unit_price) })),
  }
}

// ---------------------------------------------------------------- comprovante do Pix

const RECEIPTS = "home-order-receipts"
export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024
const RECEIPT_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "application/pdf": "pdf",
}

/** Problema do arquivo escolhido pelo cliente, ou null se dá para enviar. */
export function receiptFileProblem(file: { type: string; size: number }) {
  if (!RECEIPT_TYPES[file.type]) return "Envie uma foto (JPG, PNG) ou PDF do comprovante."
  if (file.size > RECEIPT_MAX_BYTES) return "O arquivo passa de 5 MB. Envie um print da tela do comprovante."
  return null
}

/** Cliente (sem login): sobe o comprovante na pasta do pedido e avisa o pedido. */
export async function uploadHomeReceipt(orderId: string, file: Blob & { type: string; size: number }) {
  const problem = receiptFileProblem(file)
  if (problem) throw new Error(problem)
  const path = `${orderId}/comprovante-${Date.now()}.${RECEIPT_TYPES[file.type]}`
  const { error } = await supabase.storage.from(RECEIPTS).upload(path, file, { contentType: file.type, upsert: false })
  if (error) {
    if (/bucket|not found/i.test(error.message)) throw new Error("Esta loja ainda não recebe comprovante pelo cardápio. Mande pelo WhatsApp.")
    if (/row-level|policy|unauthorized/i.test(error.message)) throw new Error("Não dá mais para enviar comprovante neste pedido. Mande pelo WhatsApp da loja.")
    throw new Error(error.message)
  }
  const { error: attachError } = await rpc("public_attach_home_receipt", { p_id: orderId, p_path: path })
  raise(attachError)
}

/** Equipe: link temporário (10 min) para abrir o comprovante. */
export async function homeReceiptUrl(path: string) {
  const { data, error } = await supabase.storage.from(RECEIPTS).createSignedUrl(path, 600)
  raise(error)
  if (!data?.signedUrl) throw new Error("Não foi possível abrir o comprovante.")
  return data.signedUrl
}

// ---------------------------------------------------------------- cadastro confirmado por e-mail

export interface MenuAccountProfile {
  email: string
  name: string
  phone: string
  addresses: unknown[]
}

/** Manda o código de 6 dígitos para o e-mail (Edge Function menu-login). */
export async function requestMenuCode(orgId: string, email: string) {
  const { data, error } = await supabase.functions.invoke("menu-login", { body: { org: orgId, email: email.trim().toLowerCase() } })
  if (error) {
    // A função devolve { error } com a explicação; o cliente do Supabase guarda a resposta em error.context.
    const context = (error as { context?: Response }).context
    let message = "Não foi possível mandar o código agora. Tente de novo."
    try {
      const body = context ? await context.json() : null
      if (body?.error) message = body.error
    } catch {
      // resposta sem JSON
    }
    throw new Error(message)
  }
  return data as { ok: true; returning: boolean }
}

/** Confere o código: devolve o token deste celular e o cadastro guardado na loja. */
export async function verifyMenuCode(orgId: string, email: string, code: string) {
  const { data, error } = await rpc("public_menu_login_verify", { p_org: orgId, p_email: email.trim().toLowerCase(), p_code: code.trim() })
  raise(error)
  const result = data as { error?: string; token?: string; new?: boolean; profile?: MenuAccountProfile }
  if (result.error || !result.token || !result.profile) throw new Error(result.error ?? "Não foi possível confirmar o código.")
  return { token: result.token, isNew: Boolean(result.new), profile: result.profile }
}

/** Cadastro guardado na loja; null se o celular saiu ou a sessão venceu. */
export async function getMenuProfile(token: string) {
  const { data, error } = await rpc("public_menu_profile", { p_token: token })
  raise(error)
  return (data as MenuAccountProfile | null) ?? null
}

export async function saveMenuProfile(token: string, profile: { name: string; phone: string; addresses: unknown[] }) {
  const { error } = await rpc("public_save_menu_profile", {
    p_token: token,
    p_name: profile.name,
    p_phone: profile.phone,
    p_addresses: profile.addresses,
  })
  raise(error)
}

export async function menuLogout(token: string) {
  const { error } = await rpc("public_menu_logout", { p_token: token })
  raise(error)
}

export async function cancelHomeOrder(id: string) {
  const { error } = await rpc("public_cancel_home_order", { p_id: id })
  raise(error)
}

// ---------------------------------------------------------------- configuração (equipe)

export interface HomeSettings {
  home_orders: boolean
  home_paused: boolean
  home_delivery: boolean
  home_pickup: boolean
  whatsapp: string | null
  delivery_fee: number
  free_delivery_over: number | null
  delivery_zones: DeliveryZone[]
  min_order: number
  delivery_eta_min: number
  pickup_eta_min: number
  pay_card: boolean
  pay_cash: boolean
  pay_pix: boolean
  pix_key: string | null
  pix_key_type: PixKeyType | null
  pix_name: string | null
  pix_city: string | null
  hours: HomeHour[]
  home_notice: string | null
}

export const DEFAULT_HOME_SETTINGS: HomeSettings = {
  home_orders: false,
  home_paused: false,
  home_delivery: true,
  home_pickup: true,
  whatsapp: null,
  delivery_fee: 0,
  free_delivery_over: null,
  delivery_zones: [],
  min_order: 0,
  delivery_eta_min: 45,
  pickup_eta_min: 20,
  pay_card: true,
  pay_cash: true,
  pay_pix: false,
  pix_key: null,
  pix_key_type: null,
  pix_name: null,
  pix_city: null,
  hours: [],
  home_notice: null,
}

/** null = script do banco ainda não rodou. */
export async function getHomeSettings(branchId: string): Promise<HomeSettings | null> {
  const { data, error } = await supabase.from("restaurant_settings" as never).select("*").eq("branch_id", branchId).maybeSingle()
  if (error && /restaurant_settings|does not exist|schema cache/i.test(error.message)) return null
  raise(error)
  const row = data as Partial<HomeSettings> | null
  if (row && row.home_orders === undefined) return null
  if (!row) {
    // Sem linha: a filial nunca salvou nada. Confere se as colunas novas existem.
    const probe = await supabase.from("restaurant_settings" as never).select("home_orders").limit(1)
    if (probe.error) return null
    return { ...DEFAULT_HOME_SETTINGS }
  }
  return {
    ...DEFAULT_HOME_SETTINGS,
    ...row,
    delivery_fee: num(row.delivery_fee),
    free_delivery_over: row.free_delivery_over == null ? null : num(row.free_delivery_over),
    min_order: num(row.min_order),
    delivery_zones: Array.isArray(row.delivery_zones) ? row.delivery_zones.map((z) => ({ name: z.name, fee: num(z.fee) })) : [],
    hours: Array.isArray(row.hours) ? row.hours : [],
  } as HomeSettings
}

export async function saveHomeSettings(input: { branchId: string; settings: HomeSettings }) {
  const { error } = await rpc("save_home_order_settings", { p_branch: input.branchId, p_settings: input.settings })
  if (error && /save_home_order_settings/i.test(error.message) && /could not find|does not exist|schema cache/i.test(error.message)) {
    throw new Error(HOME_SQL_MESSAGE)
  }
  raise(error)
}

export async function setHomeOrdersPaused(input: { branchId: string; paused: boolean }) {
  const { error } = await rpc("set_home_orders_paused", { p_branch: input.branchId, p_paused: input.paused })
  raise(error)
}

// ---------------------------------------------------------------- fila da equipe

export interface HomeOrder {
  id: string
  branch_id: string
  channel: HomeOrderType
  home_code: number
  customer_name: string
  customer_phone: string
  delivery_address: string | null
  delivery_details: unknown
  delivery_fee: number
  receipt_path?: string | null
  receipt_at?: string | null
  payment: HomePayment | null
  change_for: number | null
  notes: string | null
  items: Array<{ product_id: string | null; quantity: number; notes: string | null; name: string; option_names: string[]; unit_price: number }>
  total: number
  status: "pending" | "accepted" | "rejected"
  created_at: string
}

export async function listPendingHomeOrders(branchId: string) {
  const { data, error } = await supabase
    .from("restaurant_online_orders" as never)
    .select("*")
    .eq("branch_id", branchId)
    .eq("status", "pending")
    .neq("channel", "table")
    .order("created_at")
  if (error && missingHome(error.message)) return []
  raise(error)
  return ((data ?? []) as unknown as HomeOrder[]).map((o) => ({
    ...o,
    total: num(o.total),
    delivery_fee: num(o.delivery_fee),
    change_for: o.change_for == null ? null : num(o.change_for),
    items: (o.items ?? []).map((i) => ({ ...i, quantity: num(i.quantity), unit_price: num(i.unit_price), option_names: i.option_names ?? [] })),
  }))
}

export async function acceptHomeOrder(input: { id: string; etaMinutes: number; paid: boolean }) {
  const { data, error } = await rpc("accept_home_order", { p_id: input.id, p_eta_minutes: input.etaMinutes, p_paid: input.paid })
  raise(error)
  return data as string
}
