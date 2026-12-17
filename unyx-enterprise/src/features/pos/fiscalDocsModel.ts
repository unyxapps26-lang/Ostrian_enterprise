// Cupons / NFC-e: estado de cada nota e conferência antes de emitir. Independe do provedor.
import type { FiscalDocument } from "@/types/domain"

export type NfceState = "authorized" | "pending" | "rejected" | "cancelled"

export const nfceStateLabel: Record<NfceState, string> = {
  authorized: "Autorizada",
  pending: "Processando",
  rejected: "Rejeitada",
  cancelled: "Cancelada",
}

/** Nota de verdade (NFC-e/NFS-e). Cupom interno e rascunho antigo são documentos locais. */
export function isRealInvoice(document: Pick<FiscalDocument, "doc_type">) {
  return document.doc_type === "nfce" || document.doc_type === "nfse"
}

export function nfceState(document: Pick<FiscalDocument, "status" | "operation_mode">): NfceState {
  if (document.status === "cancelled") return "cancelled"
  if (document.operation_mode === "sefaz_authorized") return "authorized"
  if (document.operation_mode === "sefaz_rejected") return "rejected"
  return "pending"
}

export interface ProductGap {
  name: string
  /** O que falta: NCM, origem, CSOSN/CST ou "cadastro" (item avulso, sem produto). */
  missing: string[]
}

export interface FiscalPreflight {
  /** Motivos que impedem emitir agora, em linguagem de quem opera o caixa. */
  blockers: string[]
  /** Itens da venda que a SEFAZ recusaria. */
  products: ProductGap[]
}

/**
 * Confere a venda antes de emitir: filial configurada, produtos com dados fiscais e provedor ligado.
 * `connectorReady` fica falso até o envio pelo provedor existir (a filial pode estar completa antes).
 */
export function fiscalPreflight({
  branchMissing,
  branchInstalled,
  products,
  hasInvoice,
  connectorReady,
}: {
  branchMissing: string[]
  branchInstalled: boolean
  products: ProductGap[]
  hasInvoice: boolean
  connectorReady: boolean
}): FiscalPreflight {
  const blockers: string[] = []
  if (hasInvoice) blockers.push("Esta venda já tem NFC-e.")
  if (!branchInstalled) blockers.push("A emissão fiscal não está instalada no banco (supabase/fiscal_emission_setup.sql).")
  else if (branchMissing.length > 0) blockers.push(`Configuração da filial incompleta: falta ${branchMissing.join(", ")}.`)
  if (products.length > 0) {
    blockers.push(
      products.length === 1
        ? "1 produto da venda está sem dados fiscais."
        : `${products.length} produtos da venda estão sem dados fiscais.`
    )
  }
  if (!connectorReady && blockers.length === 0) {
    blockers.push("Tudo certo com a venda e a filial. O envio pelo provedor ainda não foi ligado no Ostrian.")
  } else if (!connectorReady) {
    blockers.push("O envio pelo provedor ainda não foi ligado no Ostrian.")
  }
  return { blockers, products }
}
