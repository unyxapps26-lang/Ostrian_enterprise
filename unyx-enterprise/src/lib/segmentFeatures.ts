// Quais telas cada segmento usa. O segmento é escolhido uma vez no cadastro e travado no banco
// (supabase/segment_lock.sql); aqui ele decide menu, busca, atalhos e acesso às rotas.
//
// Regra: tudo o que foi construído até 2026-12 nasceu para supermercado e fica ligado a ele.
// Restaurante (2026-12-12) e Atacado/Varejo (2026-12-18) já foram adaptados.
// Uma tela só passa a valer para outro segmento quando for adaptada: acrescente o segmento
// na linha dela em ROUTE_SEGMENTS. Rota que não está na lista é só do supermercado.
// Vale o prefixo mais longo: "/app/pos" libera o PDV, "/app/pos/coins" pode restringir de novo.

import type { BusinessSegment } from "@/types/domain"

export const ALL_SEGMENTS: BusinessSegment[] = ["supermarket", "retail_store", "restaurant", "pharmacy", "other"]

/** Base comum: conta, empresa, equipe e configurações. Vale para todos os segmentos. */
const SHARED = ALL_SEGMENTS

/** Telas de loja usadas pelos três segmentos já adaptados: operação, PDV, gestão e relatórios. */
const STORES: BusinessSegment[] = ["supermarket", "retail_store", "restaurant"]

/** Só alimentação (supermercado e restaurante): fichas técnicas e produção. */
const FOOD: BusinessSegment[] = ["supermarket", "restaurant"]

/**
 * Operação de equipe grande (supermercado e restaurante): painel ao vivo, postos, escalas e intervalos,
 * e os módulos de equipe (Comms, Game, Academy, AI). O Atacado/Varejo não usa (decisão de 2026-12-19).
 */
const TEAM_OPS: BusinessSegment[] = ["supermarket", "restaurant"]

const SUPERMARKET_ONLY: BusinessSegment[] = ["supermarket"]

/** Salão do restaurante: mesas, comandas e cozinha. */
const RESTAURANT_ONLY: BusinessSegment[] = ["restaurant"]

const ROUTE_SEGMENTS: Array<[prefix: string, segments: BusinessSegment[]]> = [
  ["/app/profile", SHARED],
  ["/app/billing", SHARED],
  ["/app/platform", SHARED],
  ["/app/settings", SHARED],
  ["/app/branches", SHARED],
  ["/app/employees", SHARED],
  ["/app/users", SHARED],

  // Operação
  // Dashboard: cada segmento tem o seu (equipe no supermercado, salão no restaurante, loja no Atacado/Varejo).
  ["/app/dashboard", STORES],
  ["/app/allocation", TEAM_OPS],
  ["/app/operations", TEAM_OPS],
  ["/app/break-room", TEAM_OPS],
  ["/app/alerts", STORES],
  ["/app/schedules", TEAM_OPS],
  ["/app/checklists", STORES],
  ["/app/notes", STORES],
  ["/app/forms", STORES],
  ["/app/customers", STORES],
  ["/app/staff", STORES],

  // Vendas: PDV, caixa, produtos, encomendas, cartazes e vendas; mesas/cozinha só no restaurante
  ["/app/pos", STORES],
  ["/app/pos/coins", SUPERMARKET_ONLY],
  ["/app/pos/production", FOOD],
  ["/app/pos/posters", SUPERMARKET_ONLY],
  ["/app/pos/discounts", TEAM_OPS],
  ["/app/pos/tables", RESTAURANT_ONLY],
  ["/app/pos/kitchen", RESTAURANT_ONLY],
  ["/app/pos/delivery", RESTAURANT_ONLY],
  ["/app/deliveries", STORES],

  // Gestão e relatórios
  ["/app/finance", STORES],
  ["/app/stock", STORES],
  ["/app/recipes", FOOD],
  ["/app/purchases", STORES],
  ["/app/suppliers", STORES],
  ["/app/commercial", STORES],
  ["/app/reports", STORES],
  ["/app/imo", STORES],
  ["/app/audit", STORES],
  ["/app/comms", TEAM_OPS],
  ["/app/game", TEAM_OPS],
  ["/app/academy", TEAM_OPS],
  ["/app/ai", TEAM_OPS],
]

const DEFAULT_SEGMENTS: BusinessSegment[] = SUPERMARKET_ONLY

function segmentsForPath(pathname: string): BusinessSegment[] {
  // Início é de todos; o prefixo "/app" sozinho não libera as outras telas.
  if (pathname === "/app" || pathname === "/app/") return SHARED
  if (!pathname.startsWith("/app/")) return SHARED
  const match = ROUTE_SEGMENTS.filter(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`)).sort(
    (a, b) => b[0].length - a[0].length
  )[0]
  return match ? match[1] : DEFAULT_SEGMENTS
}

/** Sem segmento conhecido (ainda carregando) não bloqueia, para não piscar a tela de bloqueio. */
export function isPathInSegment(segment: BusinessSegment | null | undefined, pathname: string) {
  if (!segment) return true
  return segmentsForPath(pathname).includes(segment)
}

/** Vale para listas de modelos: sem segmentos definidos = todos. */
export function fitsSegment(segment: BusinessSegment | null | undefined, segments?: BusinessSegment[]) {
  if (!segment || !segments || segments.length === 0) return true
  return segments.includes(segment)
}
