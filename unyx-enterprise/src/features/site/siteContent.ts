// Textos da página de apresentação. Tudo aqui descreve o que o app já faz:
// ao prometer algo novo, confira antes se a tela existe.
import type { ComponentType } from "react"
import {
  Bell,
  Boxes,
  Building2,
  ChartColumn,
  ClipboardCheck,
  FileText,
  GraduationCap,
  Megaphone,
  Pill,
  QrCode,
  Receipt,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Store,
  Trophy,
  Truck,
  Users,
  UserSquare,
  UtensilsCrossed,
  Wallet,
  Warehouse,
} from "lucide-react"

export type Icon = ComponentType<{ className?: string }>

export const TRIAL_DAYS = 14
// O site manda para o login já na aba "Criar conta".
export const SIGN_UP_PATH = "/login?modo=cadastro"

export type TourMock = "pos" | "stock" | "finance" | "team" | "kitchen" | "insights"

export const tour: { id: TourMock; icon: Icon; tab: string; title: string; text: string; points: string[] }[] = [
  {
    id: "pos",
    icon: ShoppingCart,
    tab: "Caixa",
    title: "Frente de caixa rápida e sob controle",
    text: "O operador vende, o gerente acompanha. Cada movimento do caixa fica registrado.",
    points: [
      "Abertura e fechamento de caixa com conferência",
      "Dinheiro, Pix e cartão na mesma venda",
      "Sangria, suprimento e troca de dinheiro",
      "Desconto só com autorização do gerente",
      "Cupom direto na impressora térmica",
    ],
  },
  {
    id: "stock",
    icon: Boxes,
    tab: "Estoque",
    title: "Estoque que se atualiza sozinho",
    text: "A venda baixa o estoque na hora. Você vê o que está acabando antes de faltar.",
    points: [
      "Estoque mínimo com aviso de reposição",
      "Lote e validade dos produtos",
      "Inventário, perdas e transferências entre filiais",
      "Cadastro de produtos pelo XML da nota fiscal",
      "Fornecedores e pedidos de compra",
    ],
  },
  {
    id: "finance",
    icon: Wallet,
    tab: "Financeiro",
    title: "O dinheiro da empresa num só lugar",
    text: "Contas a pagar e a receber organizadas por vencimento, com o que entrou pelo caixa.",
    points: [
      "Contas a pagar e a receber por categoria",
      "Alerta de contas vencidas",
      "Conciliação dos lançamentos",
      "Resultado por filial e por período",
    ],
  },
  {
    id: "team",
    icon: Users,
    tab: "Equipe",
    title: "A equipe certa, no lugar certo",
    text: "Escalas, postos e rotinas organizados. Cada pessoa entra com um código, sem precisar de e-mail.",
    points: [
      "Escalas, intervalos e mapa de postos",
      "Checklists de abertura e fechamento",
      "Comunicados com confirmação de leitura",
      "Treinamentos e ranking de engajamento",
      "Acesso de cada pessoa só ao que ela precisa",
    ],
  },
  {
    id: "kitchen",
    icon: UtensilsCrossed,
    tab: "Restaurante",
    title: "Do pedido na mesa à conta fechada",
    text: "O garçom lança, a cozinha prepara, o caixa fecha. E o cliente pode pedir pelo celular.",
    points: [
      "Mesas e comandas: dividir, transferir e juntar",
      "Fila da cozinha e do bar, com impressão do pedido",
      "Cardápio digital com QR Code na mesa",
      "Delivery, balcão com senha e retirada",
      "Fichas técnicas com custo e CMV",
    ],
  },
  {
    id: "insights",
    icon: ChartColumn,
    tab: "Gestão",
    title: "Decida com os números na mão",
    text: "Relatórios de tudo, alertas do que precisa de atenção e uma IA que responde em português.",
    points: [
      "Relatórios de vendas, caixa, estoque e financeiro",
      "Auditoria: quem fez o quê, e quando",
      "Índice de maturidade operacional da loja",
      "Ostrian AI: pergunte sobre a operação",
    ],
  },
]

export const modules: { icon: Icon; title: string; text: string }[] = [
  { icon: ShoppingCart, title: "PDV e caixa", text: "Vendas, sangria, troca e cupom." },
  { icon: Boxes, title: "Estoque", text: "Mínimo, lote, validade e inventário." },
  { icon: Truck, title: "Compras", text: "Fornecedores e pedidos de compra." },
  { icon: Wallet, title: "Financeiro", text: "Pagar, receber e conciliar." },
  { icon: UserSquare, title: "Clientes", text: "Cadastro único e histórico." },
  { icon: Receipt, title: "Entregas", text: "Pedidos do PDV até a porta." },
  { icon: Users, title: "Equipe e escalas", text: "Escalas, intervalos e postos." },
  { icon: ClipboardCheck, title: "Checklists", text: "Rotinas de abertura e fechamento." },
  { icon: Megaphone, title: "Comunicados", text: "Avisos com confirmação de leitura." },
  { icon: GraduationCap, title: "Treinamentos", text: "Capacitação e progresso da equipe." },
  { icon: Trophy, title: "Ranking", text: "Engajamento da equipe." },
  { icon: Bell, title: "Alertas", text: "O que precisa de atenção agora." },
  { icon: ChartColumn, title: "Relatórios", text: "Tudo por período e filial." },
  { icon: FileText, title: "Auditoria", text: "Registro de cada ação." },
  { icon: Building2, title: "Filiais", text: "Dados separados por loja." },
  { icon: Sparkles, title: "Ostrian AI", text: "Respostas sobre a operação." },
]

export const segments: {
  id: string
  icon: Icon
  label: string
  ready: boolean
  headline: string
  text: string
  modules: string[]
}[] = [
  {
    id: "supermercado",
    icon: ShoppingCart,
    label: "Supermercado",
    ready: true,
    headline: "Caixas, setores e reposição sob controle",
    text: "Feito para a rotina de supermercado: muitos caixas, setores com equipe própria e preço que muda toda semana.",
    modules: [
      "Frente de caixa e PDV",
      "Sangria e troca de caixa",
      "Escala e intervalos dos operadores",
      "Padaria, açougue e hortifrúti",
      "Cartazes de preço prontos para imprimir",
      "Estoque com lote e validade",
    ],
  },
  {
    id: "restaurante",
    icon: UtensilsCrossed,
    label: "Restaurante",
    ready: true,
    headline: "Salão, cozinha e delivery conversando",
    text: "Garçom no celular, cozinha na tela, caixa fechando a conta. Sem papel e sem pedido perdido.",
    modules: [
      "Mesas, comandas e conta",
      "Fila da cozinha e do bar",
      "Cardápio digital com QR Code",
      "Delivery, balcão e retirada",
      "Fichas técnicas e CMV",
      "Reservas e couvert",
    ],
  },
  {
    id: "varejo",
    icon: Warehouse,
    label: "Atacado e varejo",
    ready: false,
    headline: "A base de gestão completa, desde já",
    text: "Caixa, estoque, financeiro e equipe já funcionam. As telas específicas do ramo estão em preparação.",
    modules: ["Caixa e PDV", "Estoque e reposição", "Compras e fornecedores", "Equipe e escalas", "Financeiro e relatórios"],
  },
  {
    id: "farmacia",
    icon: Pill,
    label: "Farmácia",
    ready: false,
    headline: "A base de gestão completa, desde já",
    text: "Caixa, estoque com lote e validade, equipe e auditoria já funcionam. As telas específicas do ramo estão em preparação.",
    modules: ["Caixa e PDV", "Estoque com lote e validade", "Equipe e escalas", "Auditoria e rastreabilidade", "Financeiro e relatórios"],
  },
]

export const steps = [
  { title: "Crie a conta", text: "Com e-mail e senha. Confirme o e-mail pelo link que enviamos." },
  { title: "Cadastre a empresa", text: "Escolha o segmento e a primeira filial. O app se ajusta ao seu ramo." },
  { title: "Cadastre os produtos", text: "Um a um ou pelo XML da nota fiscal do fornecedor." },
  { title: "Chame a equipe", text: "Cada pessoa entra com o código da loja e o seu código de acesso." },
]

export const comparison: { label: string; web: boolean | string; desktop: boolean | string }[] = [
  { label: "Todos os módulos do sistema", web: true, desktop: true },
  { label: "Atualizações automáticas", web: true, desktop: true },
  { label: "Funciona no celular, tablet e Mac", web: true, desktop: false },
  { label: "Cupom e pedido direto na térmica, sem janela", web: false, desktop: true },
  { label: "Abre com o Windows, já na tela do caixa ou da cozinha", web: false, desktop: true },
  { label: "Instalação", web: "Nenhuma", desktop: "1 instalador" },
]

export const trust: { icon: Icon; title: string; text: string }[] = [
  {
    icon: ShieldCheck,
    title: "Acesso por perfil",
    text: "Cada pessoa vê só o que o cargo permite. O garçom, por exemplo, não vê valores.",
  },
  {
    icon: Store,
    title: "Filiais separadas",
    text: "Os dados de cada loja ficam separados. A equipe acessa só a própria filial.",
  },
  {
    icon: FileText,
    title: "Tudo registrado",
    text: "A auditoria mostra quem abriu o caixa, deu desconto ou mudou um preço.",
  },
  {
    icon: QrCode,
    title: "Na nuvem",
    text: "Acesse de qualquer lugar. O dono acompanha a loja mesmo de longe.",
  },
]

