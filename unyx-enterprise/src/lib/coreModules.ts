import type { SubscriptionPlan } from "@/types/domain"

export type CoreModuleKey =
  | "unyx_ops"
  | "unyx_control"
  | "unyx_insight"
export type ExpansionModuleKey =
  | "unyx_comms"
  | "unyx_game"
  | "unyx_deliveries"
  | "unyx_checklists"
  | "unyx_academy"
  | "unyx_ai"
export type ProductModuleKey = CoreModuleKey | ExpansionModuleKey

export const coreModules = [
  {
    key: "unyx_ops",
    name: "Ostrian Ops",
    tagline: "Mostra o agora",
    description:
      "Operação em tempo real com dashboard vivo, operação do dia, status e alertas.",
    planAccess: {
      starter: "Basico",
      growth: "Completo",
      enterprise: "Completo",
    },
  },
  {
    key: "unyx_control",
    name: "Ostrian Control",
    tagline: "Organiza a empresa",
    description:
      "Estrutura, cadastros, filiais, setores, colaboradores, usuários e regras.",
    planAccess: {
      starter: "Basico",
      growth: "Completo",
      enterprise: "Completo",
    },
  },
  {
    key: "unyx_insight",
    name: "Ostrian Insight",
    tagline: "Explica o que aconteceu",
    description:
      "Relatórios, faltas, atrasos, histórico, auditoria e visão gerencial.",
    planAccess: {
      starter: "Indisponivel",
      growth: "Basico",
      enterprise: "Completo",
    },
  },
] as const

export const expansionModules = [
  {
    key: "unyx_comms",
    name: "Ostrian Comms",
    tagline: "Centraliza a comunicação",
    description:
      "Feed interno, avisos por filial ou setor, comunicados fixados e leitura confirmada.",
    planAccess: {
      starter: "Indisponivel",
      growth: "Opcional",
      enterprise: "Completo",
    },
  },
  {
    key: "unyx_game",
    name: "Ostrian Game",
    tagline: "Engaja a operação",
    description:
      "Ranking por comportamento operacional, pontos, niveis e metas de engajamento.",
    planAccess: {
      starter: "Indisponivel",
      growth: "Opcional",
      enterprise: "Completo",
    },
  },
  {
    key: "unyx_deliveries",
    name: "Ostrian Deliveries",
    tagline: "Controla entregas",
    description:
      "Entregas integradas ao PDV, pedidos manuais, rotas, status, taxas e histórico operacional.",
    planAccess: {
      starter: "Indisponivel",
      growth: "Opcional",
      enterprise: "Completo",
    },
  },
  {
    key: "unyx_checklists",
    name: "Ostrian Checklists",
    tagline: "Padroniza procedimentos",
    description:
      "Procedimentos operacionais, checklists executáveis, evidências e histórico de conclusão.",
    planAccess: {
      starter: "Indisponivel",
      growth: "Opcional",
      enterprise: "Completo",
    },
  },
  {
    key: "unyx_academy",
    name: "Ostrian Academy",
    tagline: "Padroniza treinamento",
    description:
      "Conteudos, progresso por usuario, onboarding e trilhas de capacitacao.",
    planAccess: {
      starter: "Indisponivel",
      growth: "Opcional",
      enterprise: "Completo",
    },
  },
  {
    key: "unyx_ai",
    name: "Ostrian AI",
    tagline: "Antecipa riscos",
    description:
      "Insights automaticos, previsao de atrasos, risco operacional e sugestoes de acao.",
    planAccess: {
      starter: "Indisponivel",
      growth: "Indisponivel",
      enterprise: "Completo",
    },
  },
] as const

export const productModuleGroups = [
  {
    label: "Core",
    modules: coreModules,
  },
  {
    label: "Expansao",
    modules: expansionModules,
  },
] as const

export function getCoreModulePlanAccess(
  moduleKey: CoreModuleKey,
  plan: SubscriptionPlan
) {
  return coreModules.find((module) => module.key === moduleKey)?.planAccess[plan]
}

export function getProductModulePlanAccess(
  moduleKey: ProductModuleKey,
  plan: SubscriptionPlan
) {
  return [...coreModules, ...expansionModules].find(
    (module) => module.key === moduleKey
  )?.planAccess[plan]
}
