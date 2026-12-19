// Fornecedor: formulário, validação, rótulos e indicadores (compras, preços e avaliações).

import { documentError, onlyDigits } from "@/lib/document"
import type { PurchaseOrder, Supplier, SupplierQuote } from "@/services/erpApi"
import type {
  PersonType,
  SupplierEvaluation,
  SupplierFinance,
  SupplierInput,
  SupplierRecord,
  SupplierStatus,
} from "@/services/suppliersApi"

/** Bloqueado, inativo, em análise ou sem permissão de compras não aparece para novos pedidos. */
export function canBuyFrom(s: Supplier) {
  return s.active && (s.status ?? "active") === "active" && s.allow_purchases !== false
}

// ---------------------------------------------------------------- rótulos

export const STATUS_LABEL: Record<SupplierStatus, string> = {
  active: "Ativo",
  inactive: "Inativo",
  blocked: "Bloqueado",
  review: "Em análise",
}

export const STATUS_TONE: Record<SupplierStatus, string> = {
  active: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200",
  inactive: "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200",
  blocked: "bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-200",
  review: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200",
}

export const SUPPLY_TYPES = [
  ["fabricante", "Fabricante"],
  ["distribuidor", "Distribuidor"],
  ["atacadista", "Atacadista"],
  ["varejista", "Varejista"],
  ["servicos", "Prestador de serviços"],
  ["importador", "Importador"],
] as const

export const PAYMENT_METHODS = [
  ["boleto", "Boleto"],
  ["pix", "PIX"],
  ["transferencia", "Transferência"],
  ["cartao", "Cartão"],
  ["dinheiro", "Dinheiro"],
  ["cheque", "Cheque"],
] as const

export const WEEK_DAYS = [
  ["seg", "Seg"],
  ["ter", "Ter"],
  ["qua", "Qua"],
  ["qui", "Qui"],
  ["sex", "Sex"],
  ["sab", "Sáb"],
  ["dom", "Dom"],
] as const

export const TAX_REGIMES = [
  ["simples", "Simples Nacional"],
  ["mei", "MEI"],
  ["presumido", "Lucro Presumido"],
  ["real", "Lucro Real"],
  ["outro", "Outro"],
] as const

export const IE_INDICATORS = [
  ["contribuinte", "Contribuinte do ICMS"],
  ["isento", "Isento"],
  ["nao_contribuinte", "Não contribuinte"],
] as const

export const FIELD_LABEL: Record<string, string> = {
  name: "Nome", legal_name: "Razão social", document: "CPF/CNPJ", person_type: "Tipo de pessoa",
  state_registration: "Inscrição estadual", ie_indicator: "Indicador de IE", municipal_registration: "Inscrição municipal",
  founded_on: "Data de abertura", birth_date: "Data de nascimento", notes: "Observações",
  postal_code: "CEP", address_line: "Logradouro", address_number: "Número", complement: "Complemento",
  neighborhood: "Bairro", city: "Cidade", state: "UF", country: "País", ibge_code: "Código IBGE",
  contact_name: "Contato principal", contact_role: "Cargo do contato", sales_rep: "Representante comercial",
  phone: "Telefone", phone2: "Telefone 2", whatsapp: "WhatsApp", email: "E-mail comercial",
  email_financial: "E-mail financeiro", email_orders: "E-mail de pedidos", email_invoices: "E-mail de notas fiscais",
  website: "Site", category: "Categoria", supply_types: "Tipo de fornecimento", exclusive: "Exclusivo",
  international: "Internacional", service_region: "Região de atendimento", brands: "Marcas", tags: "Etiquetas",
  payment_terms: "Condições de pagamento", payment_methods: "Formas de pagamento", payment_days: "Prazo de pagamento",
  lead_time_days: "Prazo de entrega", min_order: "Pedido mínimo", free_freight_from: "Frete grátis a partir de",
  freight_policy: "Frete", delivery_days: "Dias de entrega", receiving_hours: "Horário de recebimento",
  discount_notes: "Descontos", return_policy: "Troca e devolução", commercial_notes: "Observações comerciais",
  tax_regime: "Regime tributário", crt: "CRT", cnae_main: "CNAE principal", cnaes_secondary: "CNAEs secundários",
  fiscal_notes: "Observações fiscais", status: "Situação", status_reason: "Motivo", preferred: "Preferencial",
  homologated: "Homologado", strategic: "Estratégico", temporary: "Temporário",
  requires_approval: "Compra precisa de aprovação", allow_purchases: "Permitir compras",
}

export const FINANCE_FIELD_LABEL: Record<string, string> = {
  bank_name: "Banco", bank_code: "Código do banco", agency: "Agência", agency_digit: "Dígito da agência",
  account: "Conta", account_digit: "Dígito da conta", account_type: "Tipo de conta", holder_name: "Titular",
  holder_document: "Documento do titular", pix_key: "Chave PIX", pix_key_type: "Tipo de chave PIX",
  payment_condition: "Condição padrão", credit_limit: "Limite de crédito", max_payment_days: "Prazo máximo",
  financial_notes: "Observações financeiras",
}

// ---------------------------------------------------------------- formulário

/** Tudo como texto/booleano/lista para os campos; vira SupplierInput ao salvar. */
export type SupplierForm = {
  [K in keyof SupplierInput]: SupplierInput[K] extends boolean
    ? boolean
    : SupplierInput[K] extends string[]
      ? string[]
      : K extends "person_type"
        ? PersonType
        : K extends "status"
          ? SupplierStatus
          : string
}

export type FinanceForm = { [K in keyof Omit<SupplierFinance, "supplier_id" | "updated_at">]: string }

const TEXT_KEYS: Array<keyof SupplierForm> = [
  "name", "legal_name", "document", "state_registration", "ie_indicator", "municipal_registration", "founded_on",
  "birth_date", "notes", "postal_code", "address_line", "address_number", "complement", "neighborhood", "city",
  "state", "country", "ibge_code", "contact_name", "contact_role", "sales_rep", "phone", "phone2", "whatsapp",
  "email", "email_financial", "email_orders", "email_invoices", "website", "category", "service_region", "brands",
  "payment_terms", "payment_days", "lead_time_days", "min_order", "free_freight_from", "freight_policy",
  "receiving_hours", "discount_notes", "return_policy", "commercial_notes", "tax_regime", "crt", "cnae_main",
  "cnaes_secondary", "fiscal_notes", "status_reason",
]

export function emptySupplierForm(): SupplierForm {
  const form = Object.fromEntries(TEXT_KEYS.map((key) => [key, ""])) as unknown as SupplierForm
  return {
    ...form,
    person_type: "pj",
    country: "Brasil",
    status: "active",
    supply_types: [],
    tags: [],
    payment_methods: [],
    delivery_days: [],
    exclusive: false,
    international: false,
    preferred: false,
    homologated: false,
    strategic: false,
    temporary: false,
    requires_approval: false,
    allow_purchases: true,
  }
}

export function recordToForm(record: SupplierRecord): SupplierForm {
  const base = emptySupplierForm()
  const form = { ...base } as Record<string, unknown>
  for (const key of Object.keys(base)) {
    const value = (record as unknown as Record<string, unknown>)[key]
    if (value === null || value === undefined) continue
    form[key] = typeof base[key as keyof SupplierForm] === "string" ? String(value) : value
  }
  return form as SupplierForm
}

const FINANCE_KEYS: Array<keyof FinanceForm> = [
  "bank_name", "bank_code", "agency", "agency_digit", "account", "account_digit", "account_type", "holder_name",
  "holder_document", "pix_key", "pix_key_type", "payment_condition", "credit_limit", "max_payment_days", "financial_notes",
]

export function financeToForm(finance: SupplierFinance | null): FinanceForm {
  return Object.fromEntries(
    FINANCE_KEYS.map((key) => [key, finance?.[key] === null || finance?.[key] === undefined ? "" : String(finance[key])])
  ) as FinanceForm
}

export function financeIsEmpty(form: FinanceForm) {
  return FINANCE_KEYS.every((key) => !form[key].trim())
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function toNumber(text: string) {
  const clean = text.trim().replace(/\./g, "").replace(",", ".")
  if (!clean) return null
  const value = Number(clean)
  return Number.isFinite(value) ? value : NaN
}

export interface FormResult {
  data: SupplierInput | null
  finance: SupplierFinance | null
  errors: Record<string, string>
}

/** Valida e converte. Erros por campo (a tela mostra ao lado e abre a aba do primeiro). */
export function formToInput(
  form: SupplierForm,
  finance: FinanceForm | null,
  others: Array<Pick<SupplierRecord, "id" | "name" | "document">>,
  selfId: string | null
): FormResult {
  const errors: Record<string, string> = {}
  const name = form.name.trim()
  if (!name) errors.name = form.person_type === "pj" ? "Informe o nome fantasia (ou a razão social)." : "Informe o nome completo."

  const doc = onlyDigits(form.document)
  if (doc) {
    if (form.person_type === "pj" && doc.length !== 14) errors.document = "CNPJ tem 14 dígitos."
    else if (form.person_type === "pf" && doc.length !== 11) errors.document = "CPF tem 11 dígitos."
    else {
      const problem = documentError(doc)
      if (problem) errors.document = problem
    }
    const twin = others.find((s) => s.id !== selfId && onlyDigits(s.document) === doc)
    if (!errors.document && twin) errors.document = `Já cadastrado: ${twin.name}.`
  }
  const sameName = others.find((s) => s.id !== selfId && s.name.trim().toLowerCase() === name.toLowerCase())
  if (!errors.name && sameName) errors.name = `Já existe um fornecedor chamado ${sameName.name}.`

  for (const key of ["email", "email_financial", "email_orders", "email_invoices"] as const) {
    if (form[key].trim() && !EMAIL.test(form[key].trim())) errors[key] = "E-mail inválido."
  }
  if (form.state.trim() && !/^[A-Za-z]{2}$/.test(form.state.trim())) errors.state = "Use a sigla (ex.: SP)."

  const numbers: Partial<Record<keyof SupplierForm, number | null>> = {}
  for (const key of ["payment_days", "lead_time_days", "min_order", "free_freight_from"] as const) {
    const value = toNumber(form[key])
    if (Number.isNaN(value) || (value !== null && value < 0)) errors[key] = "Número inválido."
    numbers[key] = value
  }
  if ((form.status === "inactive" || form.status === "blocked") && !form.status_reason.trim()) {
    errors.status_reason = "Informe o motivo."
  }

  let financeOut: SupplierFinance | null = null
  if (finance) {
    const limit = toNumber(finance.credit_limit)
    const days = toNumber(finance.max_payment_days)
    if (Number.isNaN(limit) || (limit !== null && limit < 0)) errors.credit_limit = "Número inválido."
    if (Number.isNaN(days) || (days !== null && days < 0)) errors.max_payment_days = "Número inválido."
    const holderDoc = onlyDigits(finance.holder_document)
    if (holderDoc && documentError(holderDoc)) errors.holder_document = documentError(holderDoc) as string
    if (finance.pix_key.trim() && !finance.pix_key_type) errors.pix_key_type = "Escolha o tipo da chave."
    const text = (value: string) => value.trim() || null
    financeOut = {
      supplier_id: selfId ?? "",
      bank_name: text(finance.bank_name),
      bank_code: text(finance.bank_code),
      agency: text(finance.agency),
      agency_digit: text(finance.agency_digit),
      account: text(finance.account),
      account_digit: text(finance.account_digit),
      account_type: (text(finance.account_type) as SupplierFinance["account_type"]) ?? null,
      holder_name: text(finance.holder_name),
      holder_document: holderDoc || null,
      pix_key: text(finance.pix_key),
      pix_key_type: (text(finance.pix_key_type) as SupplierFinance["pix_key_type"]) ?? null,
      payment_condition: text(finance.payment_condition),
      credit_limit: limit,
      max_payment_days: days === null ? null : Math.round(days),
      financial_notes: text(finance.financial_notes),
    }
  }

  if (Object.keys(errors).length) return { data: null, finance: null, errors }

  const out = { ...form } as Record<string, unknown>
  for (const key of TEXT_KEYS) out[key] = (form[key] as string).trim() || null
  out.name = name
  out.document = doc || null
  out.state = form.state.trim().toUpperCase() || null
  out.country = form.country.trim() || "Brasil"
  out.payment_days = numbers.payment_days === null || numbers.payment_days === undefined ? null : Math.round(numbers.payment_days)
  out.lead_time_days = numbers.lead_time_days === null || numbers.lead_time_days === undefined ? null : Math.round(numbers.lead_time_days)
  out.min_order = numbers.min_order ?? null
  out.free_freight_from = numbers.free_freight_from ?? null
  out.tags = form.tags.map((tag) => tag.trim()).filter(Boolean)
  if (form.status === "active" || form.status === "review") out.status_reason = null
  return { data: out as unknown as SupplierInput, finance: financeOut, errors }
}

/** Aba onde cada campo fica (para abrir a aba do primeiro erro). */
export const FIELD_TAB: Record<string, "cadastro" | "comercial" | "financeiro" | "fiscal"> = {
  payment_terms: "comercial", payment_days: "comercial", lead_time_days: "comercial", min_order: "comercial",
  free_freight_from: "comercial", credit_limit: "financeiro", max_payment_days: "financeiro",
  holder_document: "financeiro", pix_key_type: "financeiro", tax_regime: "fiscal",
}

// ---------------------------------------------------------------- indicadores

export interface EvaluationSummary {
  count: number
  occurrences: number
  quality: number | null
  punctuality: number | null
  price: number | null
  service: number | null
  overall: number | null
}

const avg = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null)

export function summarizeEvaluations(list: SupplierEvaluation[]): EvaluationSummary {
  const evals = list.filter((e) => e.kind === "evaluation")
  const pick = (key: "quality" | "punctuality" | "price" | "service") =>
    avg(evals.flatMap((e) => (e[key] ? [e[key] as number] : [])))
  const quality = pick("quality")
  const punctuality = pick("punctuality")
  const price = pick("price")
  const service = pick("service")
  const parts = [quality, punctuality, price, service].filter((v): v is number => v !== null)
  return {
    count: evals.length,
    occurrences: list.filter((e) => e.kind === "occurrence").length,
    quality,
    punctuality,
    price,
    service,
    overall: parts.length ? avg(parts) : null,
  }
}

export function ratingLabel(score: number | null) {
  if (score === null) return "Sem avaliação"
  if (score >= 4.5) return "Excelente"
  if (score >= 3.5) return "Bom"
  if (score >= 2.5) return "Regular"
  return "Ruim"
}

export interface PurchaseIndicators {
  orders: number
  cancelled: number
  partial: number
  total: number
  average: number
  lastOrder: string | null
  firstOrder: string | null
}

export function purchaseIndicators(orders: PurchaseOrder[]): PurchaseIndicators {
  const valid = orders.filter((o) => o.status !== "cancelled")
  const total = valid.reduce((sum, o) => sum + Number(o.total_amount ?? 0), 0)
  const dates = valid.map((o) => o.created_at).sort()
  return {
    orders: valid.length,
    cancelled: orders.length - valid.length,
    partial: orders.filter((o) => o.status === "partial").length,
    total,
    average: valid.length ? total / valid.length : 0,
    lastOrder: dates.at(-1) ?? null,
    firstOrder: dates[0] ?? null,
  }
}

export interface SuppliedProduct {
  productId: string
  name: string
  quantity: number
  orders: number
  lastPrice: number | null
  lastDate: string | null
  previousPrice: number | null
  averagePrice: number | null
  quote: { price: number; validUntil: string | null } | null
  /** Melhor preço de outro fornecedor (cotação válida ou última compra). */
  bestOther: { supplierName: string; price: number; source: "cotação" | "compra" } | null
}

/**
 * Catálogo do fornecedor: o que já foi comprado dele (pedidos não cancelados) e o que ele cotou,
 * com o último preço, a média e o melhor preço de outro fornecedor para comparar.
 */
export function suppliedProducts(
  supplierId: string,
  orders: PurchaseOrder[],
  quotes: SupplierQuote[],
  today: string
): SuppliedProduct[] {
  const map = new Map<string, SuppliedProduct & { prices: Array<{ price: number; date: string; qty: number }> }>()
  const ensure = (productId: string, name: string) => {
    let row = map.get(productId)
    if (!row) {
      row = {
        productId, name, quantity: 0, orders: 0, lastPrice: null, lastDate: null, previousPrice: null,
        averagePrice: null, quote: null, bestOther: null, prices: [],
      }
      map.set(productId, row)
    }
    return row
  }
  for (const order of orders) {
    if (order.supplier_id !== supplierId || order.status === "cancelled") continue
    for (const item of order.purchase_order_items ?? []) {
      const row = ensure(item.product_id, item.product_name)
      row.quantity += Number(item.quantity)
      row.orders += 1
      row.prices.push({ price: Number(item.unit_cost), date: order.created_at, qty: Number(item.quantity) })
    }
  }
  const validQuote = (q: SupplierQuote) => !q.valid_until || q.valid_until >= today
  for (const quote of quotes) {
    if (quote.supplier_id !== supplierId || !validQuote(quote)) continue
    const row = ensure(quote.product_id, quote.products?.name ?? "Produto")
    if (!row.quote || quote.unit_cost < row.quote.price) row.quote = { price: Number(quote.unit_cost), validUntil: quote.valid_until }
  }

  for (const row of map.values()) {
    const sorted = [...row.prices].sort((a, b) => a.date.localeCompare(b.date))
    row.lastPrice = sorted.at(-1)?.price ?? null
    row.lastDate = sorted.at(-1)?.date ?? null
    row.previousPrice = sorted.length > 1 ? sorted[sorted.length - 2].price : null
    const qty = sorted.reduce((sum, p) => sum + p.qty, 0)
    row.averagePrice = qty ? sorted.reduce((sum, p) => sum + p.price * p.qty, 0) / qty : null

    const candidates: Array<{ supplierName: string; price: number; source: "cotação" | "compra" }> = []
    for (const quote of quotes) {
      if (quote.product_id === row.productId && quote.supplier_id !== supplierId && validQuote(quote)) {
        candidates.push({ supplierName: quote.suppliers?.name ?? "Outro fornecedor", price: Number(quote.unit_cost), source: "cotação" })
      }
    }
    const lastByOther = new Map<string, { name: string; price: number; date: string }>()
    for (const order of orders) {
      if (order.supplier_id === supplierId || order.status === "cancelled") continue
      for (const item of order.purchase_order_items ?? []) {
        if (item.product_id !== row.productId) continue
        const prev = lastByOther.get(order.supplier_id)
        if (!prev || order.created_at > prev.date) {
          lastByOther.set(order.supplier_id, { name: order.suppliers?.name ?? "Outro fornecedor", price: Number(item.unit_cost), date: order.created_at })
        }
      }
    }
    for (const other of lastByOther.values()) candidates.push({ supplierName: other.name, price: other.price, source: "compra" })
    row.bestOther = candidates.sort((a, b) => a.price - b.price)[0] ?? null
  }
  return [...map.values()]
    .map((row) => {
      const out: Partial<typeof row> = { ...row }
      delete out.prices
      return out as SuppliedProduct
    })
    .sort((a, b) => (b.lastDate ?? "").localeCompare(a.lastDate ?? "") || a.name.localeCompare(b.name))
}

/** Avisos do cadastro (o que falta ou merece atenção), mostrados no topo da ficha. */
export function supplierWarnings(record: SupplierRecord, hasFinance: boolean | null): string[] {
  const out: string[] = []
  if (record.status === "blocked") out.push(`Bloqueado: ${record.status_reason ?? "sem motivo informado"}. Não aceita pedidos de compra.`)
  if (record.status === "review") out.push("Em análise: aprove para liberar as compras.")
  if (!record.allow_purchases && record.status === "active") out.push("O cadastro não permite compras.")
  if (!record.document) out.push("Sem CPF/CNPJ: necessário para lançar notas e pagar.")
  if (!record.phone && !record.whatsapp && !record.email) out.push("Sem telefone, WhatsApp ou e-mail.")
  if (hasFinance === false) out.push("Sem dados bancários ou chave PIX para pagamento.")
  return out
}
