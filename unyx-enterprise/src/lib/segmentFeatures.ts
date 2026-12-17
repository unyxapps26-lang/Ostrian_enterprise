// Quais telas cada segmento usa. O segmento é escolhido uma vez no cadastro e travado no banco
// (supabase/segment_lock.sql); aqui ele decide menu, busca, atalhos e acesso às rotas.
//
// Regra: tudo o que foi construído até 2026-12 nasceu para supermercado e fica ligado a ele.
// Uma tela só passa a valer para outro segmento quando for adaptada: acrescente o segmento
// na linha dela em ROUTE_SEGMENTS. Rota que não está na lista é só do supermercado.
// Vale o prefixo mais longo: "/app/pos" libera o PDV, "/app/pos/coins" pode restringir de novo.

import type { BusinessSegment } from "@/types/domain"

export const ALL_SEGMENTS: BusinessSegment[] = ["supermarket", "retail_store", "restaurant", "pharmacy", "other"]

/** Base comum: conta, empresa, equipe e configurações. Vale para todos os segmentos. */
const SHARED = ALL_SEGMENTS

/** Telas já adaptadas ao restaurante (2026-12-12): operação, PDV com cozinha, gestão e relatórios. */
const FOOD: BusinessSegment[] = ["supermarket", "restaurant"]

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
  ["/app/dashboard", FOOD],
  ["/app/allocation", FOOD],
  ["/app/operations", FOOD],
  ["/app/break-room", FOOD],
  ["/app/alerts", FOOD],
  ["/app/schedules", FOOD],
  ["/app/checklists", FOOD],
  ["/app/notes", FOOD],
  ["/app/forms", FOOD],
  ["/app/customers", FOOD],
  ["/app/staff", FOOD],

  // Vendas: PDV (com mesas, meio a meio e produção da cozinha), caixa, cardápio e pedidos
  ["/app/pos", FOOD],
  ["/app/pos/coins", SUPERMARKET_ONLY],
  ["/app/pos/posters", SUPERMARKET_ONLY],
  ["/app/pos/tables", RESTAURANT_ONLY],
  ["/app/pos/kitchen", RESTAURANT_ONLY],
  ["/app/deliveries", FOOD],

  // Gestão e relatórios
  ["/app/finance", FOOD],
  ["/app/stock", FOOD],
  ["/app/recipes", FOOD],
  ["/app/purchases", FOOD],
  ["/app/suppliers", FOOD],
  ["/app/commercial", FOOD],
  ["/app/reports", FOOD],
  ["/app/imo", FOOD],
  ["/app/audit", FOOD],
  ["/app/comms", FOOD],
  ["/app/game", FOOD],
  ["/app/academy", FOOD],
  ["/app/ai", FOOD],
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
