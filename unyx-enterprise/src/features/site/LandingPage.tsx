import { useEffect } from "react"
import type { ComponentType, ReactNode } from "react"
import {
  Activity,
  ArrowRight,
  Boxes,
  Building2,
  ChartColumn,
  Check,
  ChefHat,
  ChevronDown,
  ClipboardCheck,
  Download,
  Globe,
  Monitor,
  Pill,
  Power,
  Printer,
  QrCode,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Users,
  UtensilsCrossed,
  Wallet,
  Warehouse,
  WifiOff,
} from "lucide-react"
import { Link } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { LEGAL_CONTACT_EMAIL } from "@/features/legal/legalVersion"
import { PRODUCT_NAME } from "@/lib/brand"

import { useLatestDesktopRelease, type DesktopRelease } from "./useLatestDesktopRelease"

type Icon = ComponentType<{ className?: string }>

// Link de cadastro: o login abre direto na aba "Criar conta".
const SIGN_UP_PATH = "/login?modo=cadastro"
const TRIAL_DAYS = 14
// Os botões do app são compactos; na página de apresentação as chamadas ficam maiores.
const CTA = "h-11 gap-2 px-5 text-sm"

const features: { icon: Icon; title: string; text: string }[] = [
  {
    icon: ShoppingCart,
    title: "PDV e frente de caixa",
    text: "Vendas, sangria, troca de caixa, descontos autorizados e cupom na impressora térmica.",
  },
  {
    icon: Boxes,
    title: "Estoque e compras",
    text: "Entradas, saídas, reposição, fornecedores com ficha completa e pedidos de compra.",
  },
  {
    icon: Wallet,
    title: "Financeiro",
    text: "Contas a pagar e a receber, lançamentos e o resultado de cada filial.",
  },
  {
    icon: Users,
    title: "Equipe e escalas",
    text: "Escalas, intervalos, mapa de postos e acesso da equipe por código, sem e-mail.",
  },
  {
    icon: ClipboardCheck,
    title: "Checklists e rotinas",
    text: "Formulários, anotações e checklists de abertura e fechamento, com histórico.",
  },
  {
    icon: ChartColumn,
    title: "Relatórios e auditoria",
    text: "Indicadores do dia, relatórios por período e o registro de quem fez o quê.",
  },
  {
    icon: Building2,
    title: "Várias filiais",
    text: "Cada filial com seus dados separados. O dono vê o todo; a equipe vê só a sua loja.",
  },
  {
    icon: Sparkles,
    title: "Ostrian AI",
    text: "Pergunte sobre a operação em português e receba respostas a partir dos seus dados.",
  },
]

const segments: { icon: Icon; label: string; ready: boolean; modules: string[] }[] = [
  {
    icon: ShoppingCart,
    label: "Supermercado",
    ready: true,
    modules: [
      "Frente de caixa e PDV",
      "Sangria e troca de caixa",
      "Escala e intervalos",
      "Padaria, açougue e hortifrúti",
      "Cartazes de preço",
    ],
  },
  {
    icon: UtensilsCrossed,
    label: "Restaurante",
    ready: true,
    modules: [
      "Mesas, comandas e conta",
      "Fila da cozinha e do bar",
      "Cardápio digital com QR Code",
      "Delivery, balcão e retirada",
      "Fichas técnicas e CMV",
    ],
  },
  {
    icon: Warehouse,
    label: "Atacado e varejo",
    ready: false,
    modules: ["Caixa e PDV", "Estoque e reposição", "Equipe e escalas", "Financeiro e relatórios"],
  },
  {
    icon: Pill,
    label: "Farmácia",
    ready: false,
    modules: ["Caixa e PDV", "Estoque", "Equipe e escalas", "Auditoria e rastreabilidade"],
  },
]

const desktopPerks: { icon: Icon; title: string; text: string }[] = [
  {
    icon: Printer,
    title: "Impressão direta na térmica",
    text: "Cupom, pedido da cozinha e conta saem na hora, sem a janela de impressão.",
  },
  {
    icon: Power,
    title: "Abre junto com o Windows",
    text: "E já na tela certa: o caixa no PDV, a cozinha na fila de pedidos.",
  },
  {
    icon: WifiOff,
    title: "Aviso de sem conexão",
    text: "Se a internet cair, o app avisa e volta sozinho quando ela retornar.",
  },
  {
    icon: Activity,
    title: "Sempre atualizado",
    text: "Toda novidade do sistema chega ao app sem reinstalar nada.",
  },
]

const steps = [
  { title: "Crie a conta", text: "Com e-mail e senha. Confirme o e-mail pelo link que enviamos." },
  { title: "Cadastre a empresa", text: "Informe o segmento e a primeira filial. O app se ajusta ao seu ramo." },
  { title: "Chame a equipe", text: "Cada pessoa entra com o código da loja e o seu código de acesso." },
]

const faq: { q: string; a: ReactNode }[] = [
  {
    q: "Preciso instalar alguma coisa?",
    a: "Não. O sistema funciona no navegador, no computador, tablet ou celular. O app para Windows é opcional e serve principalmente para imprimir direto na impressora térmica.",
  },
  {
    q: "Como funciona o teste grátis?",
    a: `Ao criar a conta, a empresa tem ${TRIAL_DAYS} dias para usar o sistema. Depois disso, escolha um plano dentro do próprio app, em Plano.`,
  },
  {
    q: "Posso ter mais de uma loja?",
    a: "Sim. Cada filial tem seus dados separados, e o acesso da equipe fica restrito à filial de cada pessoa.",
  },
  {
    q: "O Windows avisou “Editor desconhecido” ao instalar. É normal?",
    a: "Sim. O instalador ainda não tem assinatura digital. Clique em “Mais informações” e depois em “Executar assim mesmo”.",
  },
  {
    q: "Meus dados ficam seguros?",
    a: (
      <>
        Os dados ficam em servidor na nuvem, com acesso por login e separação por empresa e filial. Veja os detalhes
        na{" "}
        <Link className="font-medium text-[color:var(--primary)] underline" to="/privacidade">
          Política de Privacidade
        </Link>
        .
      </>
    ),
  },
]

export function LandingPage() {
  const release = useLatestDesktopRelease()

  useEffect(() => {
    const previous = document.title
    document.title = `${PRODUCT_NAME} · Gestão e operação para o seu negócio`
    return () => {
      document.title = previous
    }
  }, [])

  return (
    <div id="top" className="min-h-screen scroll-smooth bg-[color:var(--bg-app)] text-[color:var(--text-primary)]">
      <SiteHeader />

      <main>
        {/* Abertura */}
        <section className="relative overflow-hidden bg-[color:var(--nav-bg)] text-[color:var(--nav-text)]">
          <GridBackdrop />
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-6 py-16 lg:grid-cols-[1.1fr_0.9fr] lg:py-24">
            <div>
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-sm text-[color:var(--nav-text-muted)]">
                <ShieldCheck className="size-4 text-indigo-300" />
                {TRIAL_DAYS} dias grátis para testar
              </div>
              <h1 className="text-4xl font-semibold tracking-tight text-white sm:text-5xl">
                A gestão e a operação da sua empresa num lugar só.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-7 text-[color:var(--nav-text-muted)] sm:text-lg">
                O {PRODUCT_NAME} reúne caixa, estoque, financeiro, equipe e rotinas da loja, ajustado ao seu ramo:
                supermercado, restaurante, varejo ou farmácia.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Button asChild size="lg" className={CTA}>
                  <Link to={SIGN_UP_PATH}>
                    Criar conta grátis
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className={`${CTA} border-white/20 bg-white/5 text-white hover:bg-white/10 hover:text-white`}
                >
                  <a href="#app-windows">
                    <Download className="size-4" />
                    App para Windows
                  </a>
                </Button>
              </div>
              <p className="mt-4 text-sm text-[color:var(--nav-text-muted)]">
                Já tem conta?{" "}
                <Link to="/login" className="font-medium text-white underline-offset-4 hover:underline">
                  Entrar
                </Link>
              </p>
            </div>
            <HeroPreview />
          </div>
        </section>

        {/* Recursos */}
        <Section
          id="recursos"
          eyebrow="Recursos"
          title="Tudo o que a loja usa no dia a dia"
          subtitle="Do escritório à frente de caixa, cada área conversa com as outras: a venda baixa o estoque, o caixa alimenta o financeiro."
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map(({ icon: FeatureIcon, title, text }) => (
              <div
                key={title}
                className="rounded-2xl border border-[color:var(--border-soft)] bg-[color:var(--bg-surface)] p-5"
              >
                <span className="flex size-10 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-300">
                  <FeatureIcon className="size-5" />
                </span>
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm leading-6 text-[color:var(--text-muted)]">{text}</p>
              </div>
            ))}
          </div>
        </Section>

        {/* Segmentos */}
        <Section
          id="segmentos"
          eyebrow="Segmentos"
          title="Feito para o seu tipo de negócio"
          subtitle="Na criação da conta você escolhe o segmento. O app mostra as telas que fazem sentido para o seu ramo."
          tinted
        >
          <div className="grid gap-4 md:grid-cols-2">
            {segments.map(({ icon: SegmentIcon, label, ready, modules }) => (
              <div
                key={label}
                className="rounded-2xl border border-[color:var(--border-soft)] bg-[color:var(--bg-surface)] p-5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-xl bg-[color:var(--nav-bg)] text-indigo-300">
                      <SegmentIcon className="size-5" />
                    </span>
                    <h3 className="font-semibold">{label}</h3>
                  </div>
                  <span
                    className={
                      ready
                        ? "rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                        : "rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300"
                    }
                  >
                    {ready ? "Telas próprias" : "Telas próprias em breve"}
                  </span>
                </div>
                <ul className="mt-4 grid gap-x-4 gap-y-2 sm:grid-cols-2">
                  {modules.map((module) => (
                    <li key={module} className="flex items-start gap-2 text-sm text-[color:var(--text-muted)]">
                      <Check className="mt-0.5 size-4 shrink-0 text-indigo-500" />
                      {module}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm text-[color:var(--text-muted)]">
            Atacado, varejo e farmácia já usam a base de gestão completa; as telas específicas de cada ramo são
            liberadas conforme ficam prontas.
          </p>
        </Section>

        {/* Restaurante em destaque */}
        <Section
          id="restaurante"
          eyebrow="Restaurante"
          title="Do pedido na mesa à conta fechada"
          subtitle="O garçom lança, a cozinha prepara, o caixa fecha. E o cliente pode pedir pelo celular."
        >
          <div className="grid gap-4 md:grid-cols-3">
            <Highlight
              icon={QrCode}
              title="Cardápio digital"
              text="QR Code na mesa: o cliente vê o cardápio com fotos e faz o pedido pelo celular."
            />
            <Highlight
              icon={ChefHat}
              title="Cozinha e bar"
              text="Cada pedido vai para a fila certa, com impressão do pedido e aviso quando fica pronto."
            />
            <Highlight
              icon={Wallet}
              title="Conta e caixa"
              text="Dividir, transferir e juntar comandas, taxa de serviço e couvert, tudo no caixa."
            />
          </div>
        </Section>

        {/* App para Windows */}
        <section id="app-windows" className="scroll-mt-20 bg-[color:var(--nav-bg)] text-[color:var(--nav-text)]">
          <div className="mx-auto grid max-w-6xl gap-10 px-6 py-16 lg:grid-cols-[0.9fr_1.1fr] lg:py-20">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-indigo-300">App para Windows</div>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white">
                O mesmo sistema, numa janela própria no computador da loja
              </h2>
              <p className="mt-4 leading-7 text-[color:var(--nav-text-muted)]">
                Ideal para o caixa e a cozinha. Você continua podendo usar pelo navegador quando quiser.
              </p>
              <DownloadBox release={release} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {desktopPerks.map(({ icon: PerkIcon, title, text }) => (
                <div key={title} className="rounded-2xl border border-white/10 bg-white/5 p-5">
                  <PerkIcon className="size-5 text-indigo-300" />
                  <h3 className="mt-3 font-semibold text-white">{title}</h3>
                  <p className="mt-1.5 text-sm leading-6 text-[color:var(--nav-text-muted)]">{text}</p>
                </div>
              ))}
              <div className="rounded-2xl border border-white/10 bg-white/5 p-5 sm:col-span-2">
                <div className="flex items-center gap-3 text-sm text-[color:var(--nav-text-muted)]">
                  <Globe className="size-5 shrink-0 text-indigo-300" />
                  <span>
                    Sem Windows? Use pelo navegador no Mac, no tablet ou no celular.
                    <Smartphone className="ml-1.5 inline size-4 align-[-3px] text-indigo-300" />
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Como começar */}
        <Section id="comecar" eyebrow="Como começar" title="Em poucos minutos a loja está no ar">
          <ol className="grid gap-4 md:grid-cols-3">
            {steps.map((step, index) => (
              <li
                key={step.title}
                className="rounded-2xl border border-[color:var(--border-soft)] bg-[color:var(--bg-surface)] p-5"
              >
                <span className="flex size-8 items-center justify-center rounded-full bg-[color:var(--primary)] text-sm font-semibold text-[color:var(--primary-foreground)]">
                  {index + 1}
                </span>
                <h3 className="mt-4 font-semibold">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-6 text-[color:var(--text-muted)]">{step.text}</p>
              </li>
            ))}
          </ol>
        </Section>

        {/* Perguntas */}
        <Section id="perguntas" eyebrow="Dúvidas" title="Perguntas frequentes" tinted>
          <div className="mx-auto max-w-3xl divide-y divide-[color:var(--border-soft)] rounded-2xl border border-[color:var(--border-soft)] bg-[color:var(--bg-surface)]">
            {faq.map(({ q, a }) => (
              <details key={q} className="group px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {q}
                  <ChevronDown className="size-4 shrink-0 text-[color:var(--text-muted)] transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-2 text-sm leading-6 text-[color:var(--text-muted)]">{a}</p>
              </details>
            ))}
          </div>
        </Section>

        {/* Chamada final */}
        <section className="px-6 pb-20">
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-[color:var(--nav-bg)] px-6 py-12 text-center sm:px-12">
            <GridBackdrop />
            <h2 className="relative text-3xl font-semibold tracking-tight text-white">
              Teste o {PRODUCT_NAME} por {TRIAL_DAYS} dias
            </h2>
            <p className="relative mx-auto mt-3 max-w-xl text-[color:var(--nav-text-muted)]">
              Crie a conta, cadastre a empresa e comece a usar hoje mesmo.
            </p>
            <div className="relative mt-7 flex flex-wrap justify-center gap-3">
              <Button asChild size="lg" className={CTA}>
                <Link to={SIGN_UP_PATH}>
                  Criar conta grátis
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className={`${CTA} border-white/20 bg-white/5 text-white hover:bg-white/10 hover:text-white`}
              >
                <a href={`mailto:${LEGAL_CONTACT_EMAIL}`}>Falar com a gente</a>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[color:var(--border-soft)]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-8 text-sm text-[color:var(--text-muted)] sm:flex-row">
          <span>
            © {new Date().getFullYear()} {PRODUCT_NAME}
          </span>
          <nav aria-label="Rodapé" className="flex flex-wrap justify-center gap-x-5 gap-y-2">
            <Link to="/termos" className="hover:text-[color:var(--text-primary)] hover:underline">
              Termos de Uso
            </Link>
            <Link to="/privacidade" className="hover:text-[color:var(--text-primary)] hover:underline">
              Política de Privacidade
            </Link>
            <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="hover:text-[color:var(--text-primary)] hover:underline">
              Contato
            </a>
          </nav>
        </div>
      </footer>
    </div>
  )
}

function SiteHeader() {
  const links = [
    { href: "#recursos", label: "Recursos" },
    { href: "#segmentos", label: "Segmentos" },
    { href: "#app-windows", label: "App Windows" },
    { href: "#perguntas", label: "Dúvidas" },
  ]
  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[color:var(--nav-bg)]/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6">
        <a href="#top" className="flex items-center gap-2.5" aria-label={PRODUCT_NAME}>
          <span className="flex size-9 items-center justify-center rounded-xl bg-[color:var(--primary)] text-[color:var(--primary-foreground)]">
            <Activity className="size-5" />
          </span>
          <span className="font-semibold text-white">{PRODUCT_NAME}</span>
        </a>
        <nav aria-label="Seções" className="hidden items-center gap-6 text-sm md:flex">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-[color:var(--nav-text-muted)] transition-colors hover:text-white"
            >
              {link.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm" className="text-white hover:bg-white/10 hover:text-white">
            <Link to="/login">Entrar</Link>
          </Button>
          <Button asChild size="sm">
            <Link to={SIGN_UP_PATH}>Criar conta</Link>
          </Button>
        </div>
      </div>
    </header>
  )
}

function DownloadBox({ release }: { release: DesktopRelease }) {
  if (release.status === "missing") {
    return (
      <div className="mt-8 rounded-2xl border border-white/10 bg-white/5 p-5 text-sm text-[color:var(--nav-text-muted)]">
        <div className="flex items-center gap-2 font-medium text-white">
          <Monitor className="size-4 text-indigo-300" />
          Instalador em publicação
        </div>
        <p className="mt-1.5">
          O instalador para Windows ainda não foi publicado. Enquanto isso, use o sistema pelo navegador: é só{" "}
          <Link to={SIGN_UP_PATH} className="font-medium text-white underline-offset-4 hover:underline">
            criar a conta
          </Link>
          .
        </p>
      </div>
    )
  }

  const details =
    release.status === "ready"
      ? [`Versão ${release.version}`, release.sizeMb ? `${release.sizeMb} MB` : null, "Windows 10 e 11 (64 bits)"]
          .filter(Boolean)
          .join(" · ")
      : "Windows 10 e 11 (64 bits)"

  return (
    <div className="mt-8">
      <Button asChild size="lg" className={CTA}>
        <a href={release.url} rel="noopener">
          <Download className="size-4" />
          Baixar para Windows
        </a>
      </Button>
      <p className="mt-3 text-sm text-[color:var(--nav-text-muted)]">{details}</p>
      <p className="mt-2 max-w-md text-xs leading-5 text-[color:var(--nav-text-muted)]">
        Se o Windows mostrar “Editor desconhecido”, clique em “Mais informações” e depois em “Executar assim
        mesmo”. Depois de instalar, entre com a mesma conta do navegador.
      </p>
    </div>
  )
}

function Section({
  id,
  eyebrow,
  title,
  subtitle,
  tinted = false,
  children,
}: {
  id: string
  eyebrow: string
  title: string
  subtitle?: string
  tinted?: boolean
  children: ReactNode
}) {
  return (
    <section id={id} className={tinted ? "scroll-mt-16 bg-[color:var(--bg-surface-soft)]" : "scroll-mt-16"}>
      <div className="mx-auto max-w-6xl px-6 py-16 lg:py-20">
        <div className="mb-10 max-w-2xl">
          <div className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
            {eyebrow}
          </div>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight">{title}</h2>
          {subtitle ? <p className="mt-3 leading-7 text-[color:var(--text-muted)]">{subtitle}</p> : null}
        </div>
        {children}
      </div>
    </section>
  )
}

function Highlight({ icon: HighlightIcon, title, text }: { icon: Icon; title: string; text: string }) {
  return (
    <div className="rounded-2xl border border-[color:var(--border-soft)] bg-[color:var(--bg-surface)] p-5">
      <HighlightIcon className="size-6 text-indigo-600 dark:text-indigo-300" />
      <h3 className="mt-3 font-semibold">{title}</h3>
      <p className="mt-1.5 text-sm leading-6 text-[color:var(--text-muted)]">{text}</p>
    </div>
  )
}

function GridBackdrop() {
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)",
          backgroundSize: "44px 44px",
          maskImage: "radial-gradient(ellipse at 30% 40%, black 20%, transparent 75%)",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -left-32 top-1/4 size-[28rem] rounded-full bg-indigo-500/25 blur-3xl"
      />
    </>
  )
}

/** Ilustração do painel (decorativa, sem dados reais). */
function HeroPreview() {
  const bars = [38, 52, 46, 70, 64, 88, 76]
  return (
    <div aria-hidden className="relative hidden lg:block">
      <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-5 shadow-2xl backdrop-blur">
        <div className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-white/20" />
          <span className="size-2.5 rounded-full bg-white/20" />
          <span className="size-2.5 rounded-full bg-white/20" />
        </div>
        <div className="mt-5 grid grid-cols-3 gap-3">
          {[
            ["Vendas hoje", "R$ 8.420"],
            ["Ticket médio", "R$ 46,80"],
            ["Mesas abertas", "12"],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-white/10 bg-white/5 p-3">
              <div className="text-[11px] text-[color:var(--nav-text-muted)]">{label}</div>
              <div className="mt-1 text-lg font-semibold text-white">{value}</div>
            </div>
          ))}
        </div>
        <div className="mt-3 rounded-xl border border-white/10 bg-white/5 p-4">
          <div className="text-[11px] text-[color:var(--nav-text-muted)]">Vendas da semana</div>
          <div className="mt-3 flex h-28 items-end gap-2">
            {bars.map((height, index) => (
              <div
                key={index}
                className="flex-1 rounded-t-md bg-gradient-to-t from-indigo-500/60 to-indigo-300/80"
                style={{ height: `${height}%` }}
              />
            ))}
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {[
            ["Caixa 1", "Aberto"],
            ["Cozinha", "4 pedidos na fila"],
          ].map(([label, value]) => (
            <div key={label} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-xs">
              <span className="text-white">{label}</span>
              <span className="text-emerald-300">{value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
