// Ilustrações das telas do app na página de apresentação. São desenhos com dados de exemplo,
// escondidos dos leitores de tela (aria-hidden): o texto ao lado descreve o que importa.
import type { ReactNode } from "react"
import {
  Activity,
  Bell,
  Boxes,
  ChartColumn,
  Check,
  Home,
  Printer,
  ShoppingCart,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react"

import type { TourMock } from "./siteContent"

function Frame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_60px_-20px_rgb(15_23_42/0.35)]">
      <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5">
        <span className="size-2.5 rounded-full bg-rose-300" />
        <span className="size-2.5 rounded-full bg-amber-300" />
        <span className="size-2.5 rounded-full bg-emerald-300" />
        <span className="ml-3 text-xs font-medium text-slate-500">{title}</span>
      </div>
      <div className="p-4 text-slate-800">{children}</div>
    </div>
  )
}

function Pill({ tone, children }: { tone: "green" | "amber" | "red" | "indigo" | "slate"; children: ReactNode }) {
  const tones = {
    green: "bg-emerald-50 text-emerald-700",
    amber: "bg-amber-50 text-amber-700",
    red: "bg-rose-50 text-rose-700",
    indigo: "bg-indigo-50 text-indigo-700",
    slate: "bg-slate-100 text-slate-600",
  }
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${tones[tone]}`}>{children}</span>
}

function PosMock() {
  const items = [
    ["Arroz tipo 1 5kg", "1", "28,90"],
    ["Feijão carioca 1kg", "2", "17,98"],
    ["Café torrado 500g", "1", "19,49"],
    ["Leite integral 1L", "6", "29,94"],
  ]
  return (
    <Frame title="PDV · Caixa 2">
      <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr]">
        <div className="space-y-1.5">
          {items.map(([name, qty, total]) => (
            <div key={name} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
              <span className="truncate">
                <span className="mr-2 text-slate-400">{qty}×</span>
                {name}
              </span>
              <span className="font-semibold tabular-nums">R$ {total}</span>
            </div>
          ))}
        </div>
        <div className="flex flex-col justify-between rounded-xl bg-slate-900 p-3 text-white">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Total</div>
            <div className="text-2xl font-semibold tabular-nums">R$ 96,31</div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-1.5 text-center text-[10px] font-medium">
            <span className="rounded-md bg-white/10 py-1.5">Dinheiro</span>
            <span className="rounded-md bg-indigo-500 py-1.5">Pix</span>
            <span className="rounded-md bg-white/10 py-1.5">Cartão</span>
          </div>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
        <Printer className="size-3.5" /> Cupom enviado para a térmica
      </div>
    </Frame>
  )
}

function StockMock() {
  const rows: [string, string, string, "red" | "amber" | "green"][] = [
    ["Leite integral 1L", "18", "40", "red"],
    ["Iogurte natural", "32", "30", "amber"],
    ["Pão de forma", "64", "25", "green"],
    ["Queijo mussarela kg", "11", "8", "green"],
  ]
  const label = { red: "Repor", amber: "Atenção", green: "OK" }
  return (
    <Frame title="Estoque · Filial Centro">
      <div className="mb-3 grid grid-cols-3 gap-2 text-xs">
        {[
          ["Abaixo do mínimo", "6", "text-rose-600"],
          ["Vencem em 7 dias", "3", "text-amber-600"],
          ["Itens ativos", "1.284", "text-slate-900"],
        ].map(([k, v, c]) => (
          <div key={k} className="rounded-lg bg-slate-50 p-2.5">
            <div className="text-[10px] text-slate-500">{k}</div>
            <div className={`text-lg font-semibold ${c}`}>{v}</div>
          </div>
        ))}
      </div>
      <div className="overflow-hidden rounded-lg border border-slate-100 text-xs">
        <div className="grid grid-cols-[1.6fr_0.6fr_0.6fr_0.7fr] bg-slate-50 px-3 py-1.5 text-[10px] font-semibold uppercase text-slate-500">
          <span>Produto</span>
          <span>Atual</span>
          <span>Mínimo</span>
          <span />
        </div>
        {rows.map(([name, now, min, tone]) => (
          <div key={name} className="grid grid-cols-[1.6fr_0.6fr_0.6fr_0.7fr] items-center border-t border-slate-100 px-3 py-2">
            <span className="truncate">{name}</span>
            <span className="tabular-nums">{now}</span>
            <span className="tabular-nums text-slate-400">{min}</span>
            <span>
              <Pill tone={tone}>{label[tone]}</Pill>
            </span>
          </div>
        ))}
      </div>
    </Frame>
  )
}

function FinanceMock() {
  const rows: [string, string, string, "red" | "amber" | "green"][] = [
    ["Distribuidora Bom Preço", "Hoje", "R$ 4.380,00", "amber"],
    ["Energia elétrica", "Venceu ontem", "R$ 1.912,40", "red"],
    ["Aluguel da loja", "05/01", "R$ 6.500,00", "green"],
  ]
  return (
    <Frame title="Financeiro · Dezembro">
      <div className="grid grid-cols-3 gap-2 text-xs">
        {[
          ["A receber", "R$ 38.450", "text-emerald-600"],
          ["A pagar", "R$ 21.870", "text-slate-900"],
          ["Vencidas", "R$ 1.912", "text-rose-600"],
        ].map(([k, v, c]) => (
          <div key={k} className="rounded-lg bg-slate-50 p-2.5">
            <div className="text-[10px] text-slate-500">{k}</div>
            <div className={`text-sm font-semibold sm:text-base ${c}`}>{v}</div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex h-16 items-end gap-1">
        {[30, 45, 38, 52, 60, 48, 66, 58, 72, 64, 80, 76].map((h, i) => (
          <div key={i} className="flex flex-1 flex-col justify-end gap-0.5" style={{ height: "100%" }}>
            <div className="rounded-sm bg-emerald-400/80" style={{ height: `${h}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-3 space-y-1.5">
        {rows.map(([name, due, value, tone]) => (
          <div key={name} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
            <span className="truncate">{name}</span>
            <span className="flex items-center gap-2">
              <Pill tone={tone}>{due}</Pill>
              <span className="font-semibold tabular-nums">{value}</span>
            </span>
          </div>
        ))}
      </div>
    </Frame>
  )
}

function TeamMock() {
  const people: [string, number, number, number][] = [
    ["Ana · Caixa 1", 0, 55, 70],
    ["Bruno · Caixa 2", 15, 70, 85],
    ["Carla · Padaria", 5, 45, 60],
    ["Diego · Reposição", 30, 85, 100],
  ]
  return (
    <Frame title="Escala de hoje">
      <div className="mb-2 flex justify-between pl-[38%] text-[10px] text-slate-400">
        <span>07h</span>
        <span>11h</span>
        <span>15h</span>
        <span>19h</span>
      </div>
      <div className="space-y-2">
        {people.map(([name, start, pause, end]) => (
          <div key={name} className="flex items-center gap-2 text-xs">
            <span className="w-[36%] truncate">{name}</span>
            <div className="relative h-5 flex-1 rounded-md bg-slate-50">
              <div className="absolute inset-y-0 rounded-md bg-indigo-400/80" style={{ left: `${start}%`, right: `${100 - end}%` }} />
              <div className="absolute inset-y-0 w-[6%] bg-amber-300" style={{ left: `${pause}%` }} />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-3 text-[10px] text-slate-500">
        <span className="flex items-center gap-1">
          <span className="size-2 rounded-sm bg-indigo-400" /> Turno
        </span>
        <span className="flex items-center gap-1">
          <span className="size-2 rounded-sm bg-amber-300" /> Intervalo
        </span>
      </div>
      <div className="mt-3 rounded-lg border border-slate-100 p-3 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-semibold">Comunicado: inventário no domingo</span>
          <Pill tone="indigo">12 de 14 leram</Pill>
        </div>
        <div className="mt-2 h-1.5 rounded-full bg-slate-100">
          <div className="h-full w-[86%] rounded-full bg-indigo-500" />
        </div>
      </div>
    </Frame>
  )
}

function KitchenMock() {
  const columns: { title: string; tone: "slate" | "amber" | "green"; tickets: [string, string[]][] }[] = [
    { title: "Na fila", tone: "slate", tickets: [["Mesa 7", ["2× Parmegiana", "1× Suco de laranja"]], ["Delivery #128", ["1× Pizza grande"]]] },
    { title: "Preparando", tone: "amber", tickets: [["Mesa 3", ["1× Picanha", "2× Fritas"]]] },
    { title: "Pronto", tone: "green", tickets: [["Balcão · senha 42", ["1× X-salada"]]] },
  ]
  return (
    <Frame title="Cozinha">
      <div className="grid grid-cols-3 gap-2">
        {columns.map((col) => (
          <div key={col.title} className="space-y-2 rounded-xl bg-slate-50 p-2">
            <div className="flex items-center justify-between px-1 text-[10px] font-semibold uppercase text-slate-500">
              {col.title}
              <Pill tone={col.tone}>{col.tickets.length}</Pill>
            </div>
            {col.tickets.map(([title, lines]) => (
              <div key={title} className="rounded-lg border border-slate-100 bg-white p-2 text-[11px] shadow-sm">
                <div className="font-semibold">{title}</div>
                {lines.map((line) => (
                  <div key={line} className="text-slate-500">
                    {line}
                  </div>
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2 rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2 text-xs text-indigo-800">
        <Bell className="size-3.5" /> Mesa 12 fez um pedido pelo QR Code
      </div>
    </Frame>
  )
}

function InsightsMock() {
  return (
    <Frame title="Relatórios e maturidade">
      <div className="grid gap-3 sm:grid-cols-[1.3fr_1fr]">
        <div className="rounded-xl bg-slate-50 p-3">
          <div className="text-[10px] text-slate-500">Vendas por dia</div>
          <div className="mt-2 flex h-24 items-end gap-1.5">
            {[42, 58, 50, 66, 74, 92, 80].map((h, i) => (
              <div key={i} className="flex-1 rounded-t bg-gradient-to-t from-indigo-500 to-violet-400" style={{ height: `${h}%` }} />
            ))}
          </div>
        </div>
        <div className="flex flex-col items-center justify-center rounded-xl bg-slate-50 p-3">
          <div
            className="flex size-20 items-center justify-center rounded-full"
            style={{ background: "conic-gradient(#6366f1 0 78%, #e2e8f0 78% 100%)" }}
          >
            <div className="flex size-14 flex-col items-center justify-center rounded-full bg-white">
              <span className="text-lg font-semibold">78</span>
            </div>
          </div>
          <div className="mt-2 text-[10px] text-slate-500">Maturidade operacional</div>
        </div>
      </div>
      <div className="mt-3 space-y-2 text-xs">
        <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-slate-900 px-3 py-2 text-white">
          Qual filial vendeu mais nesta semana?
        </div>
        <div className="flex max-w-[90%] gap-2 rounded-2xl rounded-bl-sm bg-indigo-50 px-3 py-2 text-indigo-900">
          <Sparkles className="mt-0.5 size-3.5 shrink-0" />
          A Filial Centro, com R$ 48 mil, 12% acima da semana passada.
        </div>
      </div>
    </Frame>
  )
}

export function TourScreen({ mock }: { mock: TourMock }) {
  const screens: Record<TourMock, ReactNode> = {
    pos: <PosMock />,
    stock: <StockMock />,
    finance: <FinanceMock />,
    team: <TeamMock />,
    kitchen: <KitchenMock />,
    insights: <InsightsMock />,
  }
  return (
    <div aria-hidden className="site-pop" key={mock}>
      {screens[mock]}
    </div>
  )
}

/** O painel da abertura: o app com menu lateral, indicadores e avisos flutuando ao redor. */
export function HeroScreen() {
  const nav = [Home, ShoppingCart, Boxes, Wallet, Users, ChartColumn]
  return (
    <div aria-hidden className="relative">
      <div className="absolute -inset-6 rounded-[2rem] bg-indigo-500/20 blur-3xl" />
      <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-white shadow-2xl">
        <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5">
          <span className="size-2.5 rounded-full bg-rose-300" />
          <span className="size-2.5 rounded-full bg-amber-300" />
          <span className="size-2.5 rounded-full bg-emerald-300" />
          <span className="ml-3 rounded-md bg-white px-3 py-0.5 text-[10px] text-slate-400 ring-1 ring-slate-200">
            Ostrian Enterprise · Início
          </span>
        </div>
        <div className="flex">
          <div className="flex w-12 flex-col items-center gap-3 bg-[#0b1020] py-4">
            <span className="flex size-7 items-center justify-center rounded-lg bg-indigo-500 text-white">
              <Activity className="size-4" />
            </span>
            {nav.map((NavIcon, i) => (
              <span
                key={i}
                className={i === 0 ? "rounded-lg bg-white/10 p-1.5 text-white" : "p-1.5 text-slate-500"}
              >
                <NavIcon className="size-4" />
              </span>
            ))}
          </div>
          <div className="flex-1 space-y-3 p-4 text-slate-800">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[10px] text-slate-400">Bom dia, Marina</div>
                <div className="text-sm font-semibold">Visão geral · Hoje</div>
              </div>
              <Pill tone="green">3 caixas abertos</Pill>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                ["Vendas", "R$ 12.480", "+8%"],
                ["Ticket médio", "R$ 52,10", "+3%"],
                ["Atendimentos", "239", "+11%"],
              ].map(([k, v, d]) => (
                <div key={k} className="rounded-lg bg-slate-50 p-2.5">
                  <div className="text-[10px] text-slate-500">{k}</div>
                  <div className="text-sm font-semibold tabular-nums">{v}</div>
                  <div className="text-[10px] font-medium text-emerald-600">{d}</div>
                </div>
              ))}
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="flex items-center justify-between text-[10px] text-slate-500">
                <span>Vendas por hora</span>
                <span>Hoje × ontem</span>
              </div>
              <div className="mt-2 flex h-24 items-end gap-1">
                {[20, 28, 35, 52, 70, 64, 48, 40, 55, 78, 88, 62].map((h, i) => (
                  <div key={i} className="flex h-full flex-1 items-end gap-px">
                    <div className="flex-1 rounded-t-sm bg-slate-200" style={{ height: `${Math.max(12, h - 14)}%` }} />
                    <div className="flex-1 rounded-t-sm bg-indigo-500" style={{ height: `${h}%` }} />
                  </div>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2">
                <span>Checklist de abertura</span>
                <Pill tone="green">100%</Pill>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2">
                <span>Estoque baixo</span>
                <Pill tone="amber">6 itens</Pill>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="site-float absolute -left-12 top-[58%] hidden w-52 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-800 shadow-xl xl:block">
        <div className="flex items-center gap-2 font-semibold">
          <span className="flex size-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <Check className="size-3.5" />
          </span>
          Pedido pronto
        </div>
        <div className="mt-1 text-slate-500">Mesa 7 · 2× Parmegiana</div>
      </div>
      <div className="site-float-delayed absolute -bottom-16 right-8 hidden w-60 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-800 shadow-xl xl:block">
        <div className="flex items-center gap-2 font-semibold">
          <span className="flex size-6 items-center justify-center rounded-full bg-indigo-100 text-indigo-700">
            <Sparkles className="size-3.5" />
          </span>
          Ostrian AI
        </div>
        <div className="mt-1 text-slate-500">O leite integral está abaixo do mínimo em 2 filiais.</div>
      </div>
    </div>
  )
}
