import {
  Armchair,
  BadgePercent,
  BarChart2,
  BellRing,
  Boxes,
  ChefHat,
  CookingPot,
  Building2,
  CalendarDays,
  ClipboardList,
  CircleUser,
  Coins,
  CreditCard,
  Contact,
  FileText,
  Gauge,
  GraduationCap,
  Home,
  HandCoins,
  Handshake,
  Image as ImageIcon,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  MapPinned,
  MessageSquareText,
  Package,
  ReceiptText,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  StickyNote,
  Trophy,
  Truck,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react"

import { canAccessUser, type PermissionKey } from "@/lib/permissions"
import { isPathInSegment } from "@/lib/segmentFeatures"
import type { BusinessSegment, UserRole } from "@/types/domain"

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  perm: PermissionKey | null
  /** Restringe a estes papeis (alem de perm). */
  roles?: UserRole[]
  /** Visivel so para a equipe Ostrian (platform_admins). */
  platformOnly?: boolean
  /** Fica no menu do usuário (conta), não na barra; aparece na busca. */
  placement?: "account"
}

export function isNavItemVisible(
  item: NavItem,
  profile: { role: UserRole; custom_permissions: string[] | null },
  isPlatformAdmin: boolean,
  segment?: BusinessSegment | null
) {
  if (item.platformOnly) return isPlatformAdmin
  if (!isPathInSegment(segment, item.to)) return false
  if (item.roles && !item.roles.includes(profile.role)) return false
  return !item.perm || canAccessUser(profile, item.perm)
}

export const navGroups: Array<{
  label: string
  items: NavItem[]
}> = [
  {
    label: "Operação",
    items: [
      { to: "/app",            label: "Início",    icon: Home,            perm: null },
      { to: "/app/dashboard",  label: "Dashboard", icon: LayoutDashboard, perm: "dashboard" as PermissionKey },
      { to: "/app/allocation", label: "Mapa de postos", icon: MapPinned,  perm: "operations" as PermissionKey },
      { to: "/app/alerts",     label: "Alertas",   icon: BellRing,        perm: "alerts" as PermissionKey },
      { to: "/app/schedules",  label: "Escalas",   icon: CalendarDays,    perm: "schedules" as PermissionKey },
      { to: "/app/checklists", label: "Checklists", icon: ListChecks,      perm: "checklists" as PermissionKey },
      { to: "/app/notes",      label: "Anotações", icon: StickyNote,      perm: "front_notes" as PermissionKey },
      { to: "/app/forms",      label: "Formulários", icon: FileText,      perm: "front_forms" as PermissionKey },
    ],
  },
  {
    label: "Cadastros",
    items: [
      { to: "/app/branches",  label: "Filiais",       icon: Building2, perm: "branches" as PermissionKey },
      { to: "/app/employees", label: "Colaboradores", icon: Users,     perm: "employees" as PermissionKey },
      { to: "/app/customers", label: "Clientes",      icon: Contact,   perm: "customers" as PermissionKey },
      { to: "/app/suppliers", label: "Fornecedores",  icon: Truck,     perm: "pos_products" as PermissionKey },
      { to: "/app/users",     label: "Usuários",      icon: UserCog,   perm: "users" as PermissionKey },
      { to: "/app/staff",     label: "Acessos por código", icon: KeyRound, perm: "users" as PermissionKey },
      { to: "/app/settings",  label: "Configurações", icon: Settings,  perm: "settings" as PermissionKey, placement: "account" },
      { to: "/app/billing",   label: "Plano e cobrança", icon: CreditCard, perm: null, roles: ["owner", "admin"], placement: "account" },
    ],
  },
  {
    label: "Vendas",
    items: [
      { to: "/app/pos/sell",     label: "PDV — Venda", icon: ShoppingCart, perm: "pos_sell" as PermissionKey },
      { to: "/app/pos/tables",   label: "Mesas",       icon: Armchair,     perm: "pos_tables" as PermissionKey },
      { to: "/app/pos/kitchen",  label: "Cozinha",     icon: CookingPot,   perm: "production_orders" as PermissionKey },
      { to: "/app/pos/cash",     label: "Caixa",       icon: Wallet,       perm: "pos_cash" as PermissionKey },
      { to: "/app/pos/products", label: "Produtos",    icon: Package,      perm: "pos_products" as PermissionKey },
      { to: "/app/pos/coins",    label: "Troca de moedas", icon: Coins,    perm: "pos_cash" as PermissionKey },
      { to: "/app/pos/discounts", label: "Descontos",  icon: BadgePercent, perm: "pos_cash" as PermissionKey },
      { to: "/app/pos/orders",    label: "Encomendas", icon: ClipboardList, perm: "pos_cash" as PermissionKey },
      { to: "/app/pos/posters",  label: "Cartazes",    icon: ImageIcon,    perm: "pos_posters" as PermissionKey },
      { to: "/app/pos/sales",    label: "Histórico",   icon: ReceiptText,  perm: "pos_sales" as PermissionKey },
      { to: "/app/pos/fiscal",    label: "Cupons / NFC-e", icon: ReceiptText, perm: "fiscal_documents" as PermissionKey },
      { to: "/app/deliveries",    label: "Entregas",    icon: Truck,        perm: "deliveries" as PermissionKey },
    ],
  },
  {
    label: "Gestão",
    items: [
      { to: "/app/finance",    label: "Financeiro", icon: HandCoins,   perm: "pos_sales" as PermissionKey },
      { to: "/app/stock",      label: "Estoque",    icon: Boxes,       perm: "pos_products" as PermissionKey },
      { to: "/app/recipes",    label: "Fichas técnicas", icon: ChefHat, perm: "pos_products" as PermissionKey },
      { to: "/app/purchases",  label: "Compras",    icon: ShoppingBag, perm: "pos_products" as PermissionKey },
      { to: "/app/commercial", label: "Comercial",  icon: Handshake,   perm: "pos_sales" as PermissionKey },
    ],
  },
  {
    label: "Relatórios",
    items: [
      { to: "/app/reports", label: "Relatórios", icon: BarChart2,     perm: "reports" as PermissionKey },
      { to: "/app/imo",     label: "Maturidade", icon: Gauge,         perm: "imo" as PermissionKey },
      { to: "/app/audit",   label: "Auditoria",  icon: ClipboardList, perm: "audit" as PermissionKey },
    ],
  },
  {
    label: "Mais",
    items: [
      { to: "/app/comms",   label: "Comms",   icon: MessageSquareText, perm: "comms" as PermissionKey },
      { to: "/app/game",    label: "Game",    icon: Trophy,            perm: "game" as PermissionKey },
      { to: "/app/academy", label: "Academy", icon: GraduationCap,     perm: "academy" as PermissionKey },
      { to: "/app/ai",      label: "AI",      icon: Sparkles,          perm: "ai" as PermissionKey },
    ],
  },
  {
    label: "Conta",
    items: [
      { to: "/app/profile", label: "Meu perfil", icon: CircleUser, perm: null, placement: "account" },
      { to: "/app/platform", label: "Admin da plataforma", icon: ShieldCheck, perm: null, platformOnly: true, placement: "account" },
    ],
  },
]

export const navItemDescriptions: Record<string, string> = {
  "/app": "Resumo do dia, pendências e atalhos.",
  "/app/dashboard": "Operação em tempo real: cobertura, atrasos e intervalos.",
  "/app/allocation": "Mapa de postos para ocupados, livres e inativos.",
  "/app/alerts": "Riscos operacionais e pendências críticas.",
  "/app/schedules": "Monte, importe e confira a escala por filial.",
  "/app/checklists": "Rotinas de abertura, fechamento e verificações.",
  "/app/notes": "Registre comunicados e observações de frente.",
  "/app/forms": "Capturas operacionais padronizadas por setor.",
  "/app/branches": "Gerencie unidades, endereços e status ativos.",
  "/app/employees": "Cadastro da equipe, cargos e setores.",
  "/app/customers": "Base de clientes e dados comerciais.",
  "/app/suppliers": "Quem vende para a empresa: contatos e histórico de compras.",
  "/app/users": "Acessos, convites, papéis e permissões.",
  "/app/staff": "Equipe com acesso por código e senha e telas liberadas.",
  "/app/settings": "Regras operacionais e parâmetros da empresa.",
  "/app/finance": "Contas a receber e a pagar, lançamentos e conciliação bancária.",
  "/app/stock": "Saldos por depósito, movimentações, lotes, validade e inventário.",
  "/app/recipes": "Receita e custo de cada prato, baixa dos ingredientes na venda, consumo previsto x real e CMV.",
  "/app/purchases": "Pedidos de compra, solicitações e cotações.",
  "/app/commercial": "Orçamentos, tabelas de preço, devoluções, metas e comissões.",
  "/app/profile": "Seu nome, e-mail de login, filial padrão e senha.",
  "/app/billing": "Plano, pagamento por PIX, limites e histórico.",
  "/app/platform": "Visão geral, tempo real, empresas, testes, financeiro, relatórios, auditoria e comunicados.",
  "/app/pos/sell": "Venda rápida, carrinho e finalização.",
  "/app/pos/cash": "Abertura, fechamento e movimentos de caixa.",
  "/app/pos/products": "Catálogo, preços e disponibilidade.",
  "/app/pos/coins": "Troca de moedas com acréscimo por tipo.",
  "/app/pos/discounts": "Fichas de desconto no caixa, com cálculo e impressão.",
  "/app/pos/tables": "Mapa do salão: abra a comanda da mesa, lance os pedidos e feche a conta com taxa de serviço.",
  "/app/pos/kitchen": "Pedidos das mesas chegando na cozinha e no bar, com tempo de espera.",
  "/app/pos/orders": "Encomendas de clientes com retirada marcada e comprovante.",
  "/app/pos/posters": "Cartazes de oferta e avisos para loja.",
  "/app/pos/sales": "Consulta de vendas e comprovantes.",
  "/app/pos/production": "Pedidos de preparo e produção interna.",
  "/app/pos/fiscal": "Documentos fiscais e emissão vinculada.",
  "/app/deliveries": "Pedidos, despachos e acompanhamento.",
  "/app/reports": "Análises, exportações e leitura de desempenho.",
  "/app/imo": "Diagnóstico da operação, índice de maturidade, pendências críticas e plano de ação.",
  "/app/audit": "Eventos, rastreabilidade e histórico de ações.",
  "/app/comms": "Comunicação interna e alinhamento da equipe.",
  "/app/game": "Engajamento, metas e reconhecimento.",
  "/app/academy": "Treinamentos, trilhas e aprendizado.",
  "/app/ai": "Agente operacional, relatórios e sugestões.",
}

/** No restaurante as telas de operação falam do dia do salão, não de postos e intervalos. */
const restaurantDescriptions: Record<string, string> = {
  "/app": "Situação do salão em uma linha, pendências do dia e atalhos.",
  "/app/dashboard": "Acompanhamento ao vivo: mesas, cozinha, próximas horas, equipe e vendas por hora.",
  "/app/allocation": "Quem está em cada praça agora: salão, cozinha, bar e caixa.",
  "/app/alerts": "Pratos atrasados, chamados das mesas, pedidos pelo celular e equipe.",
  "/app/schedules": "Escala da equipe por turno, almoço e jantar.",
  "/app/checklists": "Abertura da cozinha, fechamento do salão e verificações.",
  "/app/pos/sell": "Venda rápida no balcão, carrinho e finalização.",
  "/app/pos/products": "Cardápio: pratos, preços, adicionais e disponibilidade.",
  "/app/stock": "Insumos por depósito, movimentações, validade e inventário.",
}

/** No Atacado/Varejo as telas falam de loja: venda, estoque, tabela de preço e cliente empresa. */
const retailDescriptions: Record<string, string> = {
  "/app": "Vendas do dia, estoque baixo, orçamentos e atalhos.",
  "/app/dashboard": "Vendas com comparação, atacado x varejo, margem, mais vendidos, estoque e grade, pedidos e contas.",
  "/app/pos/sell": "Venda no caixa: leitor de código de barras, cliente, desconto e venda a prazo.",
  "/app/pos/products": "Produtos com código de barras, preço, custo, estoque mínimo e embalagens (caixa, fardo).",
  "/app/pos/orders": "Encomendas e pedidos reservados para o cliente retirar.",
  "/app/customers": "Clientes pessoa física e empresa, limite de crédito e tabela de preço.",
  "/app/commercial": "Orçamentos, tabelas de preço de varejo e atacado, devoluções, metas e comissões.",
  "/app/stock": "Saldos por depósito, movimentações, lotes, validade, inventário e transferências.",
  "/app/checklists": "Abertura e fechamento da loja, recebimento de mercadoria e vitrine.",
}

export function navItemDescription(to: string, segment?: BusinessSegment | null) {
  const bySegment = segment === "restaurant" ? restaurantDescriptions : segment === "retail_store" ? retailDescriptions : undefined
  return bySegment?.[to] ?? navItemDescriptions[to]
}

export const roleLabel: Record<UserRole, string> = {
  owner: "Proprietário",
  admin: "Administrador",
  branch_manager: "Gerente de filial",
  supervisor: "Supervisor",
  operator: "Operador",
  employee: "Colaborador",
}

