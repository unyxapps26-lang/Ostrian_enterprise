// Atacado/Varejo: como a loja vende. Escolhido no primeiro acesso e editável em Configurações
// (supabase/retail_setup.sql). Decide se o PDV mostra o canal Atacado e o que o Início sugere.

import type { BusinessSegment, SalesMode } from "@/types/domain"

export const SALES_MODE_OPTIONS: Array<{ value: SalesMode; label: string; description: string }> = [
  { value: "retail", label: "Varejo", description: "Venda ao consumidor final, no caixa, pelo preço do produto." },
  {
    value: "wholesale",
    label: "Atacado",
    description: "Venda por volume para empresas e revendas, com tabela de preço, caixa/fardo e venda a prazo.",
  },
  {
    value: "both",
    label: "Varejo e atacado (atacarejo)",
    description: "Os dois na mesma loja: preço de varejo no balcão e preço de atacado por quantidade ou cliente.",
  },
]

export const SALES_MODE_LABEL: Record<SalesMode, string> = {
  retail: "Varejo",
  wholesale: "Atacado",
  both: "Varejo e atacado",
}

/** A loja vende no atacado (só atacado ou atacarejo)? Fora do Atacado/Varejo, o supermercado mantém o canal. */
export function sellsWholesale(segment: BusinessSegment | null | undefined, mode: SalesMode | null | undefined) {
  if (segment === "supermarket") return true
  if (segment !== "retail_store") return false
  return mode === "wholesale" || mode === "both"
}

/** Mostra a escolha Varejo/Atacado no PDV só quando a loja vende dos dois jeitos. */
export function showsChannelChoice(segment: BusinessSegment | null | undefined, mode: SalesMode | null | undefined) {
  if (segment === "supermarket") return true
  return segment === "retail_store" && mode === "both"
}

/** Canal com que a venda começa no PDV. */
export function defaultSaleChannel(segment: BusinessSegment | null | undefined, mode: SalesMode | null | undefined) {
  return segment === "retail_store" && mode === "wholesale" ? "wholesale" : "retail"
}
