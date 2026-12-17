// Cadastro completo de fornecedores (supabase/suppliers_full.sql).

import { supabase } from "@/lib/supabase"

export type SupplierStatus = "active" | "inactive" | "blocked" | "review"
export type PersonType = "pj" | "pf"

export interface SupplierRecord {
  id: string
  code: number | null
  name: string
  person_type: PersonType
  legal_name: string | null
  document: string | null
  state_registration: string | null
  ie_indicator: "contribuinte" | "isento" | "nao_contribuinte" | null
  municipal_registration: string | null
  founded_on: string | null
  birth_date: string | null
  origin: string
  notes: string | null
  active: boolean
  created_at: string
  created_by: string | null
  updated_at: string | null
  updated_by: string | null
  // endereço
  postal_code: string | null
  address_line: string | null
  address_number: string | null
  complement: string | null
  neighborhood: string | null
  city: string | null
  state: string | null
  country: string | null
  ibge_code: string | null
  // contatos
  contact_name: string | null
  contact_role: string | null
  sales_rep: string | null
  phone: string | null
  phone2: string | null
  whatsapp: string | null
  email: string | null
  email_financial: string | null
  email_orders: string | null
  email_invoices: string | null
  website: string | null
  // classificação
  category: string | null
  supply_types: string[]
  exclusive: boolean
  international: boolean
  service_region: string | null
  brands: string | null
  tags: string[]
  // comercial
  payment_terms: string | null
  payment_methods: string[]
  payment_days: number | null
  lead_time_days: number | null
  min_order: number | null
  free_freight_from: number | null
  freight_policy: "cif" | "fob" | "outro" | null
  delivery_days: string[]
  receiving_hours: string | null
  discount_notes: string | null
  return_policy: string | null
  commercial_notes: string | null
  // fiscal
  tax_regime: "simples" | "mei" | "presumido" | "real" | "outro" | null
  crt: string | null
  cnae_main: string | null
  cnaes_secondary: string | null
  fiscal_notes: string | null
  // controle
  status: SupplierStatus
  status_reason: string | null
  status_changed_at: string | null
  approved_at: string | null
  preferred: boolean
  homologated: boolean
  strategic: boolean
  temporary: boolean
  requires_approval: boolean
  allow_purchases: boolean
}

/** Campos que a tela grava (o resto o banco preenche). */
export type SupplierInput = Omit<
  SupplierRecord,
  "id" | "code" | "created_at" | "created_by" | "updated_at" | "updated_by" | "active" | "status_changed_at" | "approved_at" | "origin"
>

export interface SupplierFinance {
  supplier_id: string
  bank_name: string | null
  bank_code: string | null
  agency: string | null
  agency_digit: string | null
  account: string | null
  account_digit: string | null
  account_type: "corrente" | "poupanca" | "pagamento" | null
  holder_name: string | null
  holder_document: string | null
  pix_key: string | null
  pix_key_type: "cnpj" | "cpf" | "email" | "telefone" | "aleatoria" | null
  payment_condition: string | null
  credit_limit: number | null
  max_payment_days: number | null
  financial_notes: string | null
  updated_at?: string | null
}

export interface SupplierEvaluation {
  id: string
  supplier_id: string
  purchase_order_id: string | null
  kind: "evaluation" | "occurrence"
  quality: number | null
  punctuality: number | null
  price: number | null
  service: number | null
  notes: string | null
  created_by_name: string | null
  created_at: string
}

export interface SupplierHistoryEntry {
  id: string
  action: string
  changes: Record<string, { old: unknown; new: unknown }> & { fields?: string[] }
  reason: string | null
  user_name: string | null
  created_at: string
}

function raise(error: { message: string } | null) {
  if (error) throw new Error(friendly(error.message))
}

/** Mensagens do banco que o usuário entende. */
function friendly(message: string) {
  if (/suppliers_org_document_key/.test(message)) return "Já existe um fornecedor com este CPF/CNPJ."
  if (/suppliers_status_reason_check/.test(message)) return "Informe o motivo para inativar ou bloquear."
  if (/column .* does not exist|schema cache/i.test(message)) {
    return "Cadastro completo de fornecedores ainda não liberado: rode o script suppliers_full.sql no Supabase."
  }
  return message
}

const table = (name: string) => supabase.from(name as never)

export async function getSupplier(id: string) {
  const { data, error } = await table("suppliers").select("*").eq("id", id).maybeSingle()
  raise(error)
  return data as unknown as SupplierRecord | null
}

export async function saveSupplierRecord(id: string | null, input: SupplierInput) {
  if (id) {
    const { error } = await table("suppliers").update(input as never).eq("id", id)
    raise(error)
    return id
  }
  const { data, error } = await table("suppliers").insert(input as never).select("id").single()
  raise(error)
  return (data as unknown as { id: string }).id
}

export async function setSupplierStatus(id: string, status: SupplierStatus, reason: string | null) {
  const { error } = await table("suppliers").update({ status, status_reason: reason } as never).eq("id", id)
  raise(error)
}

/** null = sem permissão de Financeiro (a política do banco esconde a linha) ou ainda sem dados. */
export async function getSupplierFinance(supplierId: string) {
  const { data, error } = await table("supplier_finance").select("*").eq("supplier_id", supplierId).maybeSingle()
  raise(error)
  return data as unknown as SupplierFinance | null
}

export async function saveSupplierFinance(input: SupplierFinance) {
  const { error } = await table("supplier_finance").upsert(input as never, { onConflict: "supplier_id" })
  raise(error)
}

export async function listSupplierEvaluations(supplierId: string | null) {
  let query = table("supplier_evaluations").select("*").order("created_at", { ascending: false }).limit(500)
  if (supplierId) query = query.eq("supplier_id", supplierId)
  const { data, error } = await query
  if (error && /supplier_evaluations|schema cache/.test(error.message)) return []
  raise(error)
  return (data ?? []) as unknown as SupplierEvaluation[]
}

export async function createSupplierEvaluation(
  input: Omit<SupplierEvaluation, "id" | "created_at" | "created_by_name">
) {
  const { error } = await table("supplier_evaluations").insert(input as never)
  raise(error)
}

export async function deleteSupplierEvaluation(id: string) {
  const { error } = await table("supplier_evaluations").delete().eq("id", id)
  raise(error)
}

export async function listSupplierHistory(supplierId: string) {
  const { data, error } = await table("supplier_history")
    .select("*")
    .eq("supplier_id", supplierId)
    .order("created_at", { ascending: false })
    .limit(200)
  if (error && /supplier_history|schema cache/.test(error.message)) return []
  raise(error)
  return (data ?? []) as unknown as SupplierHistoryEntry[]
}

// ---------------------------------------------------------------- consulta de CNPJ (dados públicos da Receita)

export interface CnpjData {
  legal_name: string
  trade_name: string
  founded_on: string | null
  postal_code: string
  address_line: string
  address_number: string
  complement: string
  neighborhood: string
  city: string
  state: string
  ibge_code: string
  phone: string
  email: string
  cnae_main: string
  tax_regime: SupplierRecord["tax_regime"]
  situation: string
}

/** BrasilAPI (espelho público da Receita Federal). */
export async function lookupCnpj(cnpj: string): Promise<CnpjData> {
  const digits = cnpj.replace(/\D/g, "")
  if (digits.length !== 14) throw new Error("Informe um CNPJ com 14 dígitos.")
  const response = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${digits}`)
  if (response.status === 404) throw new Error("CNPJ não encontrado na Receita.")
  if (!response.ok) throw new Error("Não foi possível consultar o CNPJ agora. Preencha à mão ou tente de novo.")
  const d = (await response.json()) as Record<string, unknown>
  const text = (key: string) => (typeof d[key] === "string" ? (d[key] as string).trim() : "")
  const phone = text("ddd_telefone_1")
  return {
    legal_name: text("razao_social"),
    trade_name: text("nome_fantasia"),
    founded_on: text("data_inicio_atividade") || null,
    postal_code: text("cep"),
    address_line: [text("descricao_tipo_de_logradouro"), text("logradouro")].filter(Boolean).join(" "),
    address_number: text("numero"),
    complement: text("complemento"),
    neighborhood: text("bairro"),
    city: text("municipio"),
    state: text("uf"),
    ibge_code: d.codigo_municipio_ibge ? String(d.codigo_municipio_ibge) : "",
    phone: phone ? phone.replace(/^(\d{2})(\d+)$/, "($1) $2") : "",
    email: text("email").toLowerCase(),
    cnae_main: d.cnae_fiscal ? `${d.cnae_fiscal} - ${text("cnae_fiscal_descricao")}` : "",
    tax_regime: d.opcao_pelo_mei ? "mei" : d.opcao_pelo_simples ? "simples" : null,
    situation: text("descricao_situacao_cadastral"),
  }
}
