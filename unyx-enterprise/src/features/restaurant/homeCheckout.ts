// Finalizar o pedido de casa: taxa de entrega, o que falta preencher e o que fica guardado no celular.
// Regras puras, sem tela. O banco confere tudo de novo (taxa, bairro, mínimo, pagamento).

import type { HomeOrderType, HomePayment, PublicHome } from "@/services/homeOrdersApi"

import { addressProblem, EMPTY_DETAILS, type DeliveryDetails } from "./deliveryInfo"

export interface HomeCustomer {
  name: string
  phone: string
  address: DeliveryDetails
}

export const EMPTY_CUSTOMER: HomeCustomer = { name: "", phone: "", address: { ...EMPTY_DETAILS } }

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase()

/** Taxa de entrega para o bairro (null = a loja não entrega lá). */
export function deliveryFee(home: Pick<PublicHome, "zones" | "delivery_fee" | "free_delivery_over">, district: string, subtotal: number) {
  let fee = Number(home.delivery_fee)
  if (home.zones.length > 0) {
    const zone = home.zones.find((z) => fold(z.name) === fold(district))
    if (!zone) return null
    fee = Number(zone.fee)
  }
  if (home.free_delivery_over != null && subtotal >= Number(home.free_delivery_over)) return 0
  return fee
}

export interface CheckoutState {
  type: HomeOrderType
  customer: HomeCustomer
  payment: HomePayment | null
  changeFor: number | null
}

/** Primeiro problema para enviar o pedido, ou null. */
export function checkoutProblem(home: PublicHome, state: CheckoutState, subtotal: number) {
  if (!home.open) return home.paused ? "A loja pausou os pedidos por alguns minutos." : "A loja está fechada agora."
  if (subtotal <= 0) return "O seu pedido está vazio."
  if (subtotal < Number(home.min_order)) return `O pedido mínimo é de ${brl(Number(home.min_order))}.`
  if (state.customer.name.trim().length < 2) return "Informe o seu nome."
  const phone = state.customer.phone.replace(/\D/g, "")
  if (phone.length < 10 || phone.length > 11) return "Informe o seu WhatsApp com DDD."
  if (state.type === "delivery") {
    const problem = addressProblem(state.customer.address)
    if (problem) return problem
    if (deliveryFee(home, state.customer.address.district, subtotal) === null) {
      return `A loja não entrega no bairro ${state.customer.address.district.trim()}.`
    }
  }
  if (!state.payment) return "Escolha a forma de pagamento."
  if (state.payment === "cash" && state.changeFor != null) {
    const fee = state.type === "delivery" ? (deliveryFee(home, state.customer.address.district, subtotal) ?? 0) : 0
    if (state.changeFor < subtotal + fee) return "O troco precisa ser para um valor maior que o total."
  }
  return null
}

/** Formas de pagamento que a loja aceita, na ordem em que aparecem. */
export function paymentOptions(home: PublicHome, type: HomeOrderType) {
  const when = type === "delivery" ? "na entrega" : "na retirada"
  const list: Array<{ value: HomePayment; label: string; help: string }> = []
  if (home.payments.pix && home.pix) list.push({ value: "pix", label: "Pix agora", help: "Você paga pelo app do banco ao fazer o pedido" })
  if (home.payments.card) {
    list.push({ value: "credit", label: "Cartão de crédito", help: `Na maquininha, ${when}` })
    list.push({ value: "debit", label: "Cartão de débito", help: `Na maquininha, ${when}` })
  }
  if (home.payments.cash) list.push({ value: "cash", label: "Dinheiro", help: when.charAt(0).toUpperCase() + when.slice(1) })
  return list
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

// ---------------------------------------------------------------- guardado no celular

const profileKey = "unyx.menu.profile"
const ordersKey = (orgId: string) => `unyx.menu.home-orders:${orgId}`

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
    // Navegador sem armazenamento: segue só na memória.
  }
}

// "Meu cadastro": o cliente preenche uma vez e usa sempre. Fica neste celular; confirmando o e-mail
// (código enviado por e-mail), também fica guardado na loja e vale em qualquer celular. Sem o código,
// ninguém consulta o endereço de outra pessoa.

export interface SavedAddress {
  id: string
  /** "Casa", "Trabalho"... */
  label: string
  address: DeliveryDetails
}

export interface HomeProfile {
  name: string
  phone: string
  addresses: SavedAddress[]
  /** E-mail confirmado por código (cadastro guardado na loja). */
  email?: string
}

export const EMPTY_PROFILE: HomeProfile = { name: "", phone: "", addresses: [] }

const text = (v: unknown) => (typeof v === "string" ? v : "")

export const loadProfile = (): HomeProfile => normalizeProfile(read<Partial<HomeProfile>>(profileKey, {}))

/** Cadastro vindo do celular ou da loja, sempre no mesmo formato. */
export function normalizeProfile(saved: Partial<HomeProfile> | null | undefined): HomeProfile {
  saved = saved ?? {}
  const addresses = Array.isArray(saved.addresses) ? saved.addresses : []
  return {
    ...(text(saved.email) ? { email: text(saved.email) } : {}),
    name: text(saved.name),
    phone: text(saved.phone),
    addresses: addresses
      .filter((a) => a && typeof a === "object" && a.address && typeof a.address === "object")
      .slice(0, 5)
      .map((a, i) => ({ id: text(a.id) || `end-${i}`, label: text(a.label) || "Endereço", address: { ...EMPTY_DETAILS, ...a.address } })),
  }
}

export const saveProfile = (profile: HomeProfile) => write(profileKey, profile)

/** "Lembrar neste celular" do cadastro confirmado por e-mail: um token por loja. */
const sessionKey = (orgId: string) => `unyx.menu.session:${orgId}`
export const loadMenuSession = (orgId: string) => text(read<unknown>(sessionKey(orgId), "")) || null
export function saveMenuSession(orgId: string, token: string | null) {
  if (token) return write(sessionKey(orgId), token)
  try {
    window.localStorage.removeItem(sessionKey(orgId))
  } catch {
    // sem armazenamento
  }
}
export const hasProfile = (profile: HomeProfile) => profile.name.trim().length >= 2 && profile.phone.replace(/\D/g, "").length >= 10

const sameAddress = (a: DeliveryDetails, b: DeliveryDetails) =>
  fold(a.street) === fold(b.street) && fold(a.number) === fold(b.number) && fold(a.complement) === fold(b.complement)

/** Guarda o endereço usado (o mais recente fica primeiro; no máximo 5). Devolve o cadastro novo e o id do endereço. */
export function upsertAddress(profile: HomeProfile, address: DeliveryDetails, label?: string) {
  const existing = profile.addresses.find((a) => sameAddress(a.address, address))
  const id = existing?.id ?? `end-${Date.now().toString(36)}`
  const entry: SavedAddress = { id, label: label?.trim() || existing?.label || (profile.addresses.length === 0 ? "Casa" : "Endereço"), address: { ...address } }
  return { profile: { ...profile, addresses: [entry, ...profile.addresses.filter((a) => a.id !== id)].slice(0, 5) }, id }
}

export function removeAddress(profile: HomeProfile, id: string): HomeProfile {
  return { ...profile, addresses: profile.addresses.filter((a) => a.id !== id) }
}

/** "Rua A, 10 - Apto 2 - Centro" para mostrar no cartão do endereço. */
export function addressSummary(d: DeliveryDetails) {
  const street = [d.street.trim(), d.number.trim()].filter(Boolean).join(", ")
  return [street, d.complement.trim(), d.district.trim()].filter(Boolean).join(" - ")
}

/** Pedidos de casa feitos deste celular nesta loja, dos últimos 2 dias (o banco só mostra 2 dias). */
export function loadHomeOrders(orgId: string, now = Date.now()) {
  const list = read<Array<{ id: string; at: number }>>(ordersKey(orgId), [])
  return (Array.isArray(list) ? list : []).filter((o) => o && typeof o.id === "string" && now - o.at < 2 * 86_400_000).slice(-10)
}

export function rememberHomeOrder(orgId: string, id: string, now = Date.now()) {
  const list = [...loadHomeOrders(orgId, now).filter((o) => o.id !== id), { id, at: now }].slice(-10)
  write(ordersKey(orgId), list)
  return list
}

/** Identificação do Pix (aparece no extrato da loja). */
export const pixTxid = (code: number) => `PEDIDO${code}`
