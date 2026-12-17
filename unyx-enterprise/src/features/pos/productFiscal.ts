// Dados fiscais do produto (NFC-e): formulário <-> cadastro. Valem para qualquer provedor de emissão.
import type { ProductInput } from "@/services/unyxApi"
import type { Product } from "@/types/domain"

export type ProductFiscalForm = {
  ncm: string
  cest: string
  cfop: string
  tax_origin: string
  icms_code: string
  icms_rate: string
  pis_cofins_cst: string
}

export function emptyFiscalForm(): ProductFiscalForm {
  return { ncm: "", cest: "", cfop: "", tax_origin: "", icms_code: "", icms_rate: "", pis_cofins_cst: "" }
}

export function fiscalFormFrom(product: Product): ProductFiscalForm {
  return {
    ncm: product.ncm ?? "",
    cest: product.cest ?? "",
    cfop: product.cfop ?? "",
    tax_origin: product.tax_origin != null ? String(product.tax_origin) : "",
    icms_code: product.icms_code ?? "",
    icms_rate: product.icms_rate != null ? String(product.icms_rate).replace(".", ",") : "",
    pis_cofins_cst: product.pis_cofins_cst ?? "",
  }
}

function hasAny(form: ProductFiscalForm) {
  return Object.values(form).some((value) => value.trim() !== "")
}

/**
 * Campos para o envio. Só vão quando há algo preenchido (ou o produto já tinha), assim o
 * cadastro continua funcionando antes de rodar supabase/fiscal_emission_setup.sql.
 */
export function fiscalFormToInput(form: ProductFiscalForm, previous?: Product | null): Partial<ProductInput> {
  const hadAny = previous ? hasAny(fiscalFormFrom(previous)) : false
  if (!hasAny(form) && !hadAny) return {}
  const rate = form.icms_rate.trim().replace(",", ".")
  if (rate && (!Number.isFinite(Number(rate)) || Number(rate) < 0 || Number(rate) > 100)) {
    throw new Error("A alíquota de ICMS deve ficar entre 0 e 100%.")
  }
  return {
    ncm: form.ncm || null,
    cest: form.cest || null,
    cfop: form.cfop || null,
    tax_origin: form.tax_origin === "" ? null : Number(form.tax_origin),
    icms_code: form.icms_code || null,
    icms_rate: rate ? Number(rate) : null,
    pis_cofins_cst: form.pis_cofins_cst || null,
  }
}

/** Faltam dados para sair na NFC-e (NCM e tributação do ICMS são obrigatórios). */
export function fiscalGaps(product: Pick<Product, "ncm" | "icms_code" | "tax_origin">) {
  const gaps: string[] = []
  if (!product.ncm) gaps.push("NCM")
  if (product.tax_origin == null) gaps.push("origem")
  if (!product.icms_code) gaps.push("CSOSN/CST")
  return gaps
}
