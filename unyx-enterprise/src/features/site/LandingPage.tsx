import { useEffect, useRef, useState } from "react"
import type { ReactNode } from "react"
import {
  Activity,
  ArrowRight,
  Check,
  ChevronDown,
  Download,
  Globe,
  Mail,
  Menu,
  Minus,
  Monitor,
  PlayCircle,
  ShieldCheck,
  X,
} from "lucide-react"
import { Link } from "react-router-dom"

import { LEGAL_CONTACT_EMAIL } from "@/features/legal/legalVersion"
import { PRODUCT_NAME } from "@/lib/brand"

import "./site.css"
import {
  comparison,
  modules,
  segments,
  SIGN_UP_PATH,
  steps,
  tour,
  TRIAL_DAYS,
  trust,
} from "./siteContent"
import { HeroScreen, TourScreen } from "./SiteMocks"
import { useLatestDesktopRelease, type DesktopRelease } from "./useLatestDesktopRelease"

const navLinks = [
  { href: "#tour", label: "Conheça por dentro" },
  { href: "#segmentos", label: "Segmentos" },
  { href: "#app-windows", label: "App Windows" },
  { href: "#perguntas", label: "Dúvidas" },
]

const faq: { q: string; a: ReactNode }[] = [
  {
    q: "Preciso instalar alguma coisa?",
    a: "Não. O sistema funciona no navegador do computador, tablet ou celular. O app para Windows é opcional e serve principalmente para imprimir direto na impressora térmica.",
  },
  {
    q: "Como funciona o teste grátis?",
    a: `Ao criar a conta, a empresa usa o sistema por ${TRIAL_DAYS} dias, sem cartão. Depois, escolhe um plano dentro do próprio app, na tela Plano.`,
  },
  {
    q: "Serve para o meu tipo de negócio?",
    a: "Supermercado e restaurante já têm telas próprias. Atacado, varejo e farmácia usam a base de gestão completa (caixa, estoque, financeiro, equipe), e as telas específicas são liberadas conforme ficam prontas.",
  },
  {
    q: "Posso ter mais de uma loja?",
    a: "Sim. Cada filial tem seus dados separados. O dono vê todas; a equipe acessa só a própria filial.",
  },
  {
    q: "Meus funcionários precisam de e-mail?",
    a: "Não. Cada pessoa da equipe entra com o código da loja e o seu código de acesso, criados pelo gerente.",
  },
  {
    q: "Funciona com a minha impressora térmica?",
    a: "Sim, com impressoras térmicas de 80 mm instaladas no Windows. No app para Windows, o cupom sai direto, sem a janela de impressão.",
  },
  {
    q: "O Windows avisou “Editor desconhecido” ao instalar. É normal?",
    a: "Sim. O instalador ainda não tem assinatura digital. Clique em “Mais informações” e depois em “Executar assim mesmo”.",
  },
  {
    q: "Meus dados ficam seguros?",
    a: (
      <>
        Os dados ficam na nuvem, com acesso por login e separação por empresa e filial. Veja os detalhes na{" "}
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
    <div id="top" className="site-root min-h-screen scroll-smooth">
      <SiteHeader />
      <main>
        <Hero />
        <Tour />
        <Modules />
        <Segments />
        <HowItWorks />
        <WindowsApp release={release} />
        <Trust />
        <Faq />
        <FinalCta />
      </main>
      <SiteFooter />
    </div>
  )
}

/* ------------------------------------------------------------------ peças */

function PrimaryLink({ to, children, className = "" }: { to: string; children: ReactNode; className?: string }) {
  return (
    <Link
      to={to}
      className={`inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[color:var(--primary)] px-5 text-sm font-semibold text-white shadow-[0_8px_24px_-8px_rgb(79_70_229/0.7)] transition hover:-translate-y-0.5 hover:bg-indigo-500 ${className}`}
    >
      {children}
    </Link>
  )
}

function GhostLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-white/20 bg-white/5 px-5 text-sm font-semibold text-white transition hover:bg-white/10"
    >
      {children}
    </a>
  )
}

/** Aparece ao entrar na tela, uma vez. */
function Reveal({ children, className = "", delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === "undefined")
  useEffect(() => {
    const node = ref.current
    if (!node || typeof IntersectionObserver === "undefined") return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { rootMargin: "0px 0px -8% 0px" }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return (
    <div
      ref={ref}
      className={`site-reveal ${visible ? "is-visible" : ""} ${className}`}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  )
}

function SectionTitle({ eyebrow, title, text, center = false }: { eyebrow: string; title: string; text?: string; center?: boolean }) {
  return (
    <Reveal className={center ? "mx-auto mb-12 max-w-2xl text-center" : "mb-12 max-w-2xl"}>
      <div className="text-xs font-bold uppercase tracking-[0.18em] text-[color:var(--primary)]">{eyebrow}</div>
      <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h2>
      {text ? <p className="mt-4 text-lg leading-8 text-[color:var(--text-muted)]">{text}</p> : null}
    </Reveal>
  )
}

function Brand() {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex size-9 items-center justify-center rounded-xl bg-[color:var(--primary)] text-white shadow-[0_6px_18px_-6px_rgb(79_70_229/0.9)]">
        <Activity className="size-5" />
      </span>
      <span className="font-semibold text-white">{PRODUCT_NAME}</span>
    </span>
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
          maskImage: "radial-gradient(ellipse at 40% 30%, black 20%, transparent 75%)",
        }}
      />
      <div aria-hidden className="pointer-events-none absolute -left-40 top-10 size-[34rem] rounded-full bg-indigo-600/30 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -right-40 bottom-0 size-[28rem] rounded-full bg-violet-600/20 blur-3xl" />
    </>
  )
}

/* ------------------------------------------------------------------ seções */

function SiteHeader() {
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  return (
    <header
      className={`sticky top-0 z-40 transition-colors ${
        scrolled || open ? "border-b border-white/10 bg-[#0b1020]/90 backdrop-blur-lg" : "bg-[#0b1020]"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6">
        <a href="#top" aria-label={`${PRODUCT_NAME}, início da página`}>
          <Brand />
        </a>
        <nav aria-label="Seções" className="hidden items-center gap-7 text-sm lg:flex">
          {navLinks.map((link) => (
            <a key={link.href} href={link.href} className="text-slate-400 transition-colors hover:text-white">
              {link.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Link
            to="/login"
            className="hidden h-9 items-center rounded-full px-4 text-sm font-medium text-white transition hover:bg-white/10 sm:inline-flex"
          >
            Entrar
          </Link>
          <Link
            to={SIGN_UP_PATH}
            className="inline-flex h-9 items-center rounded-full bg-[color:var(--primary)] px-4 text-sm font-semibold text-white transition hover:bg-indigo-500"
          >
            Teste grátis
          </Link>
          <button
            type="button"
            className="inline-flex size-9 items-center justify-center rounded-full text-white hover:bg-white/10 lg:hidden"
            aria-expanded={open}
            aria-controls="site-mobile-menu"
            aria-label={open ? "Fechar menu" : "Abrir menu"}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>
      {open ? (
        <nav id="site-mobile-menu" aria-label="Menu" className="site-pop border-t border-white/10 px-6 pb-5 pt-2 lg:hidden">
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={() => setOpen(false)}
              className="block rounded-lg px-2 py-3 text-base text-slate-200 hover:bg-white/5"
            >
              {link.label}
            </a>
          ))}
          <Link to="/login" className="mt-2 block rounded-lg px-2 py-3 text-base font-medium text-white hover:bg-white/5">
            Entrar na minha conta
          </Link>
        </nav>
      ) : null}
    </header>
  )
}

function Hero() {
  return (
    <section className="relative overflow-hidden bg-[#0b1020] text-white">
      <GridBackdrop />
      <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-6 pb-20 pt-14 lg:grid-cols-[1fr_1.05fr] lg:pb-28 lg:pt-20">
        <div className="site-pop">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-slate-300">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
            </span>
            {TRIAL_DAYS} dias grátis, sem cartão
          </div>
          <h1 className="text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.6rem]">
            A sua loja inteira, <span className="site-gradient-text">numa tela só.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-slate-300">
            Caixa, estoque, financeiro, equipe e rotinas conectados. O {PRODUCT_NAME} se ajusta ao seu ramo:
            supermercado, restaurante, varejo ou farmácia.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <PrimaryLink to={SIGN_UP_PATH}>
              Começar teste grátis
              <ArrowRight className="size-4" />
            </PrimaryLink>
            <GhostLink href="#tour">
              <PlayCircle className="size-4" />
              Ver como funciona
            </GhostLink>
          </div>
          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-400">
            {["Funciona no navegador", "App para Windows", "Várias filiais"].map((item) => (
              <li key={item} className="flex items-center gap-1.5">
                <Check className="size-4 text-emerald-400" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <div className="site-pop lg:pl-6" style={{ animationDelay: "120ms" }}>
          <HeroScreen />
        </div>
      </div>
      <div className="relative border-t border-white/10 bg-white/[0.03]">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-6 py-7 text-center sm:grid-cols-4">
          {[
            ["4", "segmentos atendidos"],
            ["+15", "módulos integrados"],
            [`${TRIAL_DAYS} dias`, "de teste grátis"],
            ["1 conta", "para todas as filiais"],
          ].map(([value, label]) => (
            <div key={label}>
              <div className="text-2xl font-semibold text-white">{value}</div>
              <div className="mt-1 text-sm text-slate-400">{label}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function Tour() {
  const [active, setActive] = useState(tour[0].id)
  const current = tour.find((item) => item.id === active) ?? tour[0]

  return (
    <section id="tour" className="scroll-mt-16">
      <div className="mx-auto max-w-6xl px-6 py-20 lg:py-28">
        <SectionTitle
          center
          eyebrow="Conheça por dentro"
          title="Cada área da loja, conectada às outras"
          text="A venda baixa o estoque, o caixa alimenta o financeiro e tudo aparece nos relatórios. Escolha uma área para ver."
        />
        <Reveal>
          <div role="tablist" aria-label="Áreas do sistema" className="mx-auto mb-10 flex max-w-3xl flex-wrap justify-center gap-2">
            {tour.map(({ id, icon: TabIcon, tab }) => {
              const selected = id === active
              return (
                <button
                  key={id}
                  id={`tour-tab-${id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls="tour-panel"
                  onClick={() => setActive(id)}
                  className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition ${
                    selected
                      ? "border-transparent bg-[#0b1020] text-white shadow-lg"
                      : "border-[color:var(--border-soft)] bg-white text-[color:var(--text-muted)] hover:border-slate-300 hover:text-[color:var(--text-primary)]"
                  }`}
                >
                  <TabIcon className="size-4" />
                  {tab}
                </button>
              )
            })}
          </div>
        </Reveal>
        <div
          id="tour-panel"
          role="tabpanel"
          aria-labelledby={`tour-tab-${current.id}`}
          className="grid items-center gap-10 lg:grid-cols-[0.9fr_1.1fr]"
        >
          <div key={current.id} className="site-pop">
            <h3 className="text-2xl font-semibold tracking-tight">{current.title}</h3>
            <p className="mt-3 text-[color:var(--text-muted)]">{current.text}</p>
            <ul className="mt-6 space-y-3">
              {current.points.map((point) => (
                <li key={point} className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-700">
                    <Check className="size-3.5" />
                  </span>
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
          <TourScreen mock={current.id} />
        </div>
      </div>
    </section>
  )
}

function Modules() {
  return (
    <section id="modulos" className="scroll-mt-16 bg-[color:var(--bg-surface-soft)]">
      <div className="mx-auto max-w-6xl px-6 py-20 lg:py-24">
        <SectionTitle
          eyebrow="Tudo incluso"
          title="Os módulos que a sua operação precisa"
          text="Todos conversam entre si. O plano escolhido define quais ficam ativos para a empresa."
        />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {modules.map(({ icon: ModuleIcon, title, text }, index) => (
            <Reveal key={title} delay={(index % 4) * 60}>
              <div className="group h-full rounded-2xl border border-[color:var(--border-soft)] bg-white p-4 transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-lg">
                <span className="flex size-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 transition group-hover:bg-indigo-600 group-hover:text-white">
                  <ModuleIcon className="size-[18px]" />
                </span>
                <div className="mt-3 text-sm font-semibold">{title}</div>
                <div className="mt-0.5 text-xs leading-5 text-[color:var(--text-muted)]">{text}</div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

function Segments() {
  const [active, setActive] = useState(segments[0].id)
  const current = segments.find((segment) => segment.id === active) ?? segments[0]
  const CurrentIcon = current.icon

  return (
    <section id="segmentos" className="scroll-mt-16">
      <div className="mx-auto max-w-6xl px-6 py-20 lg:py-28">
        <SectionTitle
          eyebrow="Segmentos"
          title="Feito para o seu tipo de negócio"
          text="Na criação da conta você escolhe o segmento, e o app mostra as telas que fazem sentido para o seu ramo."
        />
        <div className="grid gap-6 lg:grid-cols-[0.8fr_1.2fr]">
          <div role="tablist" aria-label="Segmentos" aria-orientation="vertical" className="grid gap-2">
            {segments.map(({ id, icon: SegmentIcon, label, ready }) => {
              const selected = id === active
              return (
                <button
                  key={id}
                  id={`segment-tab-${id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls="segment-panel"
                  onClick={() => setActive(id)}
                  className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition ${
                    selected
                      ? "border-indigo-300 bg-white shadow-lg ring-1 ring-indigo-200"
                      : "border-[color:var(--border-soft)] bg-white/60 hover:bg-white"
                  }`}
                >
                  <span
                    className={`flex size-10 items-center justify-center rounded-xl ${
                      selected ? "bg-[color:var(--primary)] text-white" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    <SegmentIcon className="size-5" />
                  </span>
                  <span className="flex-1 font-semibold">{label}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      ready ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {ready ? "Completo" : "Em expansão"}
                  </span>
                </button>
              )
            })}
          </div>

          <div
            id="segment-panel"
            role="tabpanel"
            aria-labelledby={`segment-tab-${current.id}`}
            className="relative overflow-hidden rounded-3xl bg-[#0b1020] p-8 text-white"
          >
            <div aria-hidden className="pointer-events-none absolute -right-20 -top-20 size-72 rounded-full bg-indigo-600/30 blur-3xl" />
            <div key={current.id} className="site-pop relative">
              <div className="flex items-center gap-3">
                <span className="flex size-12 items-center justify-center rounded-2xl bg-white/10">
                  <CurrentIcon className="size-6 text-indigo-300" />
                </span>
                <div>
                  <div className="text-sm text-slate-400">{current.label}</div>
                  <h3 className="text-xl font-semibold">{current.headline}</h3>
                </div>
              </div>
              <p className="mt-5 leading-7 text-slate-300">{current.text}</p>
              <ul className="mt-6 grid gap-3 sm:grid-cols-2">
                {current.modules.map((module) => (
                  <li key={module} className="flex items-start gap-2.5 text-sm text-slate-200">
                    <Check className="mt-0.5 size-4 shrink-0 text-emerald-400" />
                    {module}
                  </li>
                ))}
              </ul>
              <div className="mt-8">
                <PrimaryLink to={SIGN_UP_PATH}>
                  Testar no meu {current.label.toLowerCase()}
                  <ArrowRight className="size-4" />
                </PrimaryLink>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

function HowItWorks() {
  return (
    <section id="comecar" className="scroll-mt-16 bg-[color:var(--bg-surface-soft)]">
      <div className="mx-auto max-w-6xl px-6 py-20 lg:py-24">
        <SectionTitle center eyebrow="Como começar" title="Sua loja funcionando no mesmo dia" />
        <ol className="relative grid gap-6 md:grid-cols-4">
          <div aria-hidden className="absolute left-0 right-0 top-6 hidden h-px bg-gradient-to-r from-transparent via-indigo-200 to-transparent md:block" />
          {steps.map((step, index) => (
            <Reveal key={step.title} delay={index * 90}>
              <li className="relative text-center">
                <span className="relative mx-auto flex size-12 items-center justify-center rounded-full bg-white text-lg font-semibold text-[color:var(--primary)] shadow-md ring-4 ring-[color:var(--bg-surface-soft)]">
                  {index + 1}
                </span>
                <h3 className="mt-5 font-semibold">{step.title}</h3>
                <p className="mx-auto mt-2 max-w-[15rem] text-sm leading-6 text-[color:var(--text-muted)]">{step.text}</p>
              </li>
            </Reveal>
          ))}
        </ol>
        <Reveal className="mt-12 text-center">
          <PrimaryLink to={SIGN_UP_PATH}>
            Criar minha conta
            <ArrowRight className="size-4" />
          </PrimaryLink>
        </Reveal>
      </div>
    </section>
  )
}

function WindowsApp({ release }: { release: DesktopRelease }) {
  return (
    <section id="app-windows" className="relative scroll-mt-16 overflow-hidden bg-[#0b1020] text-white">
      <GridBackdrop />
      <div className="relative mx-auto grid max-w-6xl gap-12 px-6 py-20 lg:grid-cols-[0.95fr_1.05fr] lg:py-28">
        <Reveal>
          <div className="text-xs font-bold uppercase tracking-[0.18em] text-indigo-300">App para Windows</div>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            No caixa e na cozinha, o app que imprime sozinho
          </h2>
          <p className="mt-4 text-lg leading-8 text-slate-300">
            O mesmo sistema numa janela própria, com impressão direta na térmica e abertura automática junto com o
            Windows. Use os dois: o app na loja, o navegador em qualquer outro lugar.
          </p>
          <DownloadBox release={release} />
        </Reveal>

        <Reveal delay={120}>
          <div className="overflow-hidden rounded-3xl border border-white/10 bg-white/[0.04]">
            <table className="w-full text-sm">
              <caption className="sr-only">Comparação entre o navegador e o app para Windows</caption>
              <thead>
                <tr className="border-b border-white/10 text-left">
                  <th scope="col" className="p-4 font-medium text-slate-400">
                    Recurso
                  </th>
                  <th scope="col" className="w-28 p-4 text-center font-semibold">
                    <Globe className="mx-auto mb-1 size-5 text-slate-300" />
                    Navegador
                  </th>
                  <th scope="col" className="w-28 bg-indigo-500/10 p-4 text-center font-semibold">
                    <Monitor className="mx-auto mb-1 size-5 text-indigo-300" />
                    Windows
                  </th>
                </tr>
              </thead>
              <tbody>
                {comparison.map((row) => (
                  <tr key={row.label} className="border-b border-white/5 last:border-0">
                    <th scope="row" className="p-4 text-left font-normal text-slate-300">
                      {row.label}
                    </th>
                    <td className="p-4 text-center">
                      <ComparisonCell value={row.web} />
                    </td>
                    <td className="bg-indigo-500/10 p-4 text-center">
                      <ComparisonCell value={row.desktop} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Reveal>
      </div>
    </section>
  )
}

function ComparisonCell({ value }: { value: boolean | string }) {
  if (typeof value === "string") return <span className="text-xs text-slate-300">{value}</span>
  return value ? (
    <Check aria-label="Sim" className="mx-auto size-5 text-emerald-400" />
  ) : (
    <Minus aria-label="Não" className="mx-auto size-5 text-slate-600" />
  )
}

function DownloadBox({ release }: { release: DesktopRelease }) {
  if (release.status === "missing") {
    return (
      <div className="mt-8 rounded-2xl border border-white/10 bg-white/5 p-5 text-sm text-slate-300">
        <div className="flex items-center gap-2 font-medium text-white">
          <Monitor className="size-4 text-indigo-300" />
          Instalador em publicação
        </div>
        <p className="mt-1.5">
          O instalador para Windows ainda não foi publicado. Enquanto isso, use o sistema pelo navegador: é só{" "}
          <Link to={SIGN_UP_PATH} className="font-medium text-white underline underline-offset-4">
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
    <div className="mt-8 rounded-2xl border border-white/10 bg-white/5 p-5">
      <div className="flex flex-wrap items-center gap-4">
        <a
          href={release.url}
          rel="noopener"
          className="inline-flex h-12 items-center gap-2.5 rounded-full bg-white px-6 text-sm font-semibold text-[#0b1020] shadow-lg transition hover:-translate-y-0.5 hover:bg-indigo-50"
        >
          <Download className="size-4" />
          Baixar para Windows
        </a>
        <span className="text-sm text-slate-400">{details}</span>
      </div>
      <ol className="mt-5 grid gap-2 text-sm text-slate-300 sm:grid-cols-3">
        {["Baixe e abra o instalador", "Entre com a sua conta", "Escolha a impressora (Ctrl+,)"].map((text, index) => (
          <li key={text} className="flex items-center gap-2">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold">
              {index + 1}
            </span>
            {text}
          </li>
        ))}
      </ol>
      <p className="mt-4 text-xs leading-5 text-slate-500">
        Se o Windows mostrar “Editor desconhecido”, clique em “Mais informações” e depois em “Executar assim mesmo”.
      </p>
    </div>
  )
}

function Trust() {
  return (
    <section>
      <div className="mx-auto max-w-6xl px-6 py-20 lg:py-24">
        <SectionTitle
          center
          eyebrow="Controle e segurança"
          title="Cada um vê o que precisa. Você vê tudo."
        />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {trust.map(({ icon: TrustIcon, title, text }, index) => (
            <Reveal key={title} delay={index * 70}>
              <div className="h-full rounded-2xl border border-[color:var(--border-soft)] bg-white p-6">
                <TrustIcon className="size-6 text-indigo-600" />
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-[color:var(--text-muted)]">{text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

function Faq() {
  return (
    <section id="perguntas" className="scroll-mt-16 bg-[color:var(--bg-surface-soft)]">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-20 lg:grid-cols-[0.8fr_1.2fr] lg:py-24">
        <div>
          <SectionTitle eyebrow="Dúvidas" title="Perguntas frequentes" />
          <Reveal>
            <p className="-mt-6 text-[color:var(--text-muted)]">
              Não achou a resposta?{" "}
              <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="font-medium text-[color:var(--primary)] underline underline-offset-4">
                Fale com a gente
              </a>
              .
            </p>
          </Reveal>
        </div>
        <Reveal>
          <div className="divide-y divide-[color:var(--border-soft)] overflow-hidden rounded-2xl border border-[color:var(--border-soft)] bg-white">
            {faq.map(({ q, a }) => (
              <details key={q} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-medium transition hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
                  {q}
                  <ChevronDown className="size-4 shrink-0 text-[color:var(--text-muted)] transition-transform group-open:rotate-180" />
                </summary>
                <p className="px-5 pb-5 text-sm leading-6 text-[color:var(--text-muted)]">{a}</p>
              </details>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  )
}

function FinalCta() {
  return (
    <section className="px-6 py-20">
      <Reveal>
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[2rem] bg-[#0b1020] px-6 py-16 text-center text-white sm:px-12">
          <GridBackdrop />
          <div className="relative">
            <ShieldCheck className="mx-auto size-10 text-indigo-300" />
            <h2 className="mt-5 text-3xl font-semibold tracking-tight sm:text-4xl">
              Teste o {PRODUCT_NAME} por {TRIAL_DAYS} dias
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-lg text-slate-300">
              Crie a conta em um minuto, cadastre a empresa e comece a usar hoje mesmo. Sem cartão.
            </p>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <PrimaryLink to={SIGN_UP_PATH}>
                Começar teste grátis
                <ArrowRight className="size-4" />
              </PrimaryLink>
              <GhostLink href={`mailto:${LEGAL_CONTACT_EMAIL}`}>
                <Mail className="size-4" />
                Falar com a gente
              </GhostLink>
            </div>
          </div>
        </div>
      </Reveal>
    </section>
  )
}

function SiteFooter() {
  const columns: { title: string; links: { label: string; to?: string; href?: string }[] }[] = [
    {
      title: "Produto",
      links: [
        { label: "Conheça por dentro", href: "#tour" },
        { label: "Módulos", href: "#modulos" },
        { label: "App para Windows", href: "#app-windows" },
        { label: "Perguntas frequentes", href: "#perguntas" },
      ],
    },
    {
      title: "Segmentos",
      links: segments.map((segment) => ({ label: segment.label, href: "#segmentos" })),
    },
    {
      title: "Conta",
      links: [
        { label: "Criar conta", to: SIGN_UP_PATH },
        { label: "Entrar", to: "/login" },
        { label: "Termos de Uso", to: "/termos" },
        { label: "Política de Privacidade", to: "/privacidade" },
      ],
    },
  ]

  return (
    <footer className="bg-[#0b1020] text-slate-400">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 md:grid-cols-[1.3fr_1fr_1fr_1fr]">
        <div>
          <Brand />
          <p className="mt-4 max-w-xs text-sm leading-6">
            Gestão e operação para supermercados, restaurantes, varejo e farmácias.
          </p>
          <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="mt-4 inline-flex items-center gap-2 text-sm hover:text-white">
            <Mail className="size-4" />
            {LEGAL_CONTACT_EMAIL}
          </a>
        </div>
        {columns.map((column) => (
          <nav key={column.title} aria-label={column.title}>
            <div className="text-sm font-semibold text-white">{column.title}</div>
            <ul className="mt-4 space-y-2.5 text-sm">
              {column.links.map((link) => (
                <li key={link.label}>
                  {link.to ? (
                    <Link to={link.to} className="transition hover:text-white">
                      {link.label}
                    </Link>
                  ) : (
                    <a href={link.href} className="transition hover:text-white">
                      {link.label}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto max-w-6xl px-6 py-6 text-xs">
          © {new Date().getFullYear()} {PRODUCT_NAME}. Todos os direitos reservados.
        </div>
      </div>
    </footer>
  )
}
