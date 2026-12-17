// Emissão fiscal: emitente por filial (supabase/fiscal_emission_setup.sql). Independe do provedor.
import { supabase } from "@/lib/supabase"
import type { FiscalProvider, FiscalSettings } from "@/types/domain"

function raise(error: { message: string } | null) {
  if (error) throw new Error(error.message)
}

function isMissingFiscalEmission(error: { code?: string; message: string } | null) {
  if (!error) return false
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    error.code === "PGRST202" ||
    /fiscal_settings|fiscal_branch_status/.test(error.message)
  )
}

export const FISCAL_SETUP_MESSAGE =
  "A emissão fiscal ainda não foi instalada no banco. Rode supabase/fiscal_emission_setup.sql no SQL Editor do Supabase."

export type FiscalSettingsInput = Omit<
  FiscalSettings,
  "id" | "organization_id" | "created_at" | "updated_at"
>

export async function getFiscalSettings(branchId: string): Promise<FiscalSettings | null> {
  const { data, error } = await supabase.from("fiscal_settings").select("*").eq("branch_id", branchId).maybeSingle()
  if (isMissingFiscalEmission(error)) throw new Error(FISCAL_SETUP_MESSAGE)
  raise(error)
  return (data as FiscalSettings | null) ?? null
}

export async function saveFiscalSettings(organizationId: string, input: FiscalSettingsInput) {
  const { data, error } = await supabase
    .from("fiscal_settings")
    .upsert({ ...input, organization_id: organizationId }, { onConflict: "branch_id" })
    .select("*")
    .single()
  if (isMissingFiscalEmission(error)) throw new Error(FISCAL_SETUP_MESSAGE)
  if (error?.message.includes("fiscal_settings_cnpj_check")) throw new Error("O CNPJ do emitente tem 14 dígitos.")
  if (error?.message.includes("fiscal_settings_ibge_check")) throw new Error("O código IBGE da cidade tem 7 dígitos.")
  if (error?.message.includes("fiscal_settings_cfop_check")) throw new Error("O CFOP padrão da NFC-e começa com 5 (ex.: 5102).")
  raise(error)
  return data as FiscalSettings
}

export interface FiscalBranchStatus {
  configured: boolean
  environment: "homologacao" | "producao"
  provider: FiscalProvider
  missing: string[]
}

/** Situação da filial sem expor o CSC (para o caixa saber se dá para emitir). */
export async function getFiscalBranchStatus(branchId: string): Promise<FiscalBranchStatus | null> {
  const { data, error } = await supabase.rpc("fiscal_branch_status", { p_branch: branchId })
  if (isMissingFiscalEmission(error)) return null
  raise(error)
  const row = (Array.isArray(data) ? data[0] : data) as FiscalBranchStatus | undefined
  return row ?? null
}

export interface SaleProductGap {
  name: string
  missing: string[]
}

/**
 * Itens das vendas que sairiam com erro na NFC-e (sem NCM, origem ou CSOSN/CST).
 * Devolve só as vendas com problema: { id da venda: itens }.
 */
export async function listSaleFiscalGaps(saleIds: string[]): Promise<Record<string, SaleProductGap[]>> {
  if (saleIds.length === 0) return {}
  const { data, error } = await supabase
    .from("sale_items")
    .select("sale_id, product_id, product_name, products(ncm, icms_code, tax_origin)")
    .in("sale_id", saleIds)
  raise(error)
  type Row = {
    sale_id: string
    product_id: string | null
    product_name: string
    products: { ncm: string | null; icms_code: string | null; tax_origin: number | null } | null
  }
  const result: Record<string, SaleProductGap[]> = {}
  for (const row of (data ?? []) as unknown as Row[]) {
    const missing: string[] = []
    if (!row.product_id || !row.products) missing.push("cadastro do produto")
    else {
      if (!row.products.ncm) missing.push("NCM")
      if (row.products.tax_origin == null) missing.push("origem")
      if (!row.products.icms_code) missing.push("CSOSN/CST")
    }
    if (missing.length === 0) continue
    const list = (result[row.sale_id] ??= [])
    // O mesmo produto duas vezes na venda aparece uma vez só.
    if (!list.some((item) => item.name === row.product_name)) list.push({ name: row.product_name, missing })
  }
  return result
}
