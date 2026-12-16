import type { UserRole } from "@/types/domain"

export type PermissionKey =
  | "dashboard"
  | "operations"
  | "alerts"
  | "schedules"
  | "checklists"
  | "front_notes"
  | "front_forms"
  | "branches"
  | "employees"
  | "customers"
  | "users"
  | "settings"
  | "pos_sell"
  | "pos_tables"
  | "pos_cash"
  | "pos_products"
  | "pos_posters"
  | "pos_sales"
  | "production_orders"
  | "fiscal_documents"
  | "deliveries"
  | "reports"
  | "audit"
  | "imo"
  | "comms"
  | "game"
  | "academy"
  | "ai"

export const PERMISSION_LABEL: Record<PermissionKey, string> = {
  dashboard: "Dashboard",
  operations: "Operação",
  alerts: "Alertas",
  schedules: "Escalas",
  checklists: "Checklists e Procedimentos",
  front_notes: "Anotações",
  front_forms: "Formulários",
  branches: "Filiais",
  employees: "Colaboradores",
  customers: "Clientes",
  users: "Usuários",
  settings: "Configurações",
  pos_sell: "PDV - Venda",
  pos_tables: "Mesas (garçom)",
  pos_cash: "Caixa",
  pos_products: "Produtos",
  pos_posters: "Cartazes",
  pos_sales: "Histórico POS",
  production_orders: "Pedidos de produção",
  fiscal_documents: "Cupons / NFC-e",
  deliveries: "Entregas",
  reports: "Relatórios",
  audit: "Auditoria",
  imo: "Maturidade operacional (IMO)",
  comms: "Comms",
  game: "Game",
  academy: "Academy",
  ai: "AI",
}

export const PERMISSION_GROUP: Record<string, PermissionKey[]> = {
  "Ostrian Ops": ["dashboard", "operations", "alerts", "schedules", "checklists", "front_notes", "front_forms"],
  "Ostrian Control": ["branches", "employees", "customers", "users", "settings"],
  "Ostrian POS": ["pos_sell", "pos_tables", "pos_cash", "pos_products", "pos_posters", "pos_sales", "production_orders", "fiscal_documents", "deliveries"],
  "Ostrian Insight": ["reports", "audit", "imo"],
  Expansao: ["comms", "game", "academy", "ai"],
}

export const PERMISSIONS: Record<PermissionKey, UserRole[]> = {
  dashboard: ["owner", "admin", "branch_manager", "supervisor", "operator", "employee"],
  operations: ["owner", "admin", "branch_manager", "supervisor", "operator"],
  alerts: ["owner", "admin", "branch_manager", "supervisor"],
  schedules: ["owner", "admin", "branch_manager", "supervisor"],
  checklists: ["owner", "admin", "branch_manager", "supervisor", "operator", "employee"],
  front_notes: ["owner", "admin", "branch_manager", "supervisor", "operator"],
  front_forms: ["owner", "admin", "branch_manager", "supervisor", "operator"],
  branches: ["owner", "admin", "branch_manager"],
  employees: ["owner", "admin", "branch_manager", "supervisor"],
  customers: ["owner", "admin", "branch_manager", "supervisor", "operator"],
  users: ["owner", "admin"],
  settings: ["owner"],
  pos_sell: ["owner", "admin", "branch_manager", "supervisor", "operator", "employee"],
  pos_tables: ["owner", "admin", "branch_manager", "supervisor", "operator", "employee"],
  pos_cash: ["owner", "admin", "branch_manager", "supervisor", "operator"],
  pos_products: ["owner", "admin", "branch_manager"],
  pos_posters: ["owner", "admin", "branch_manager", "supervisor", "operator"],
  pos_sales: ["owner", "admin", "branch_manager", "supervisor"],
  production_orders: ["owner", "admin", "branch_manager", "supervisor", "operator", "employee"],
  fiscal_documents: ["owner", "admin", "branch_manager", "supervisor"],
  deliveries: ["owner", "admin", "branch_manager", "supervisor", "operator", "employee"],
  reports: ["owner", "admin", "branch_manager"],
  audit: ["owner", "admin"],
  imo: ["owner", "admin", "branch_manager", "supervisor"],
  comms: ["owner", "admin", "branch_manager"],
  game: ["owner", "admin", "branch_manager", "supervisor", "operator", "employee"],
  academy: ["owner", "admin", "branch_manager", "supervisor", "operator", "employee"],
  ai: ["owner", "admin", "branch_manager"],
}

export function canAccess(role: UserRole, key: PermissionKey): boolean {
  return PERMISSIONS[key].includes(role)
}

export function getPermissionsForRole(role: UserRole): PermissionKey[] {
  return (Object.keys(PERMISSIONS) as PermissionKey[]).filter((key) =>
    PERMISSIONS[key].includes(role)
  )
}

export function canAccessUser(
  profile: { role: UserRole; custom_permissions: string[] | null },
  key: PermissionKey
): boolean {
  if (key === "fiscal_documents" && !canAccess(profile.role, key)) {
    return false
  }
  if (profile.custom_permissions && profile.custom_permissions.length > 0) {
    // Quem vende no PDV também usa as Mesas (o banco aceita do mesmo jeito).
    if (key === "pos_tables" && profile.custom_permissions.includes("pos_sell")) return true
    return profile.custom_permissions.includes(key)
  }
  return canAccess(profile.role, key)
}
