import { lazy, Suspense, useState } from "react"
import {
  Banknote,
  Boxes,
  ClipboardList,
  FileText,
  GraduationCap,
  Landmark,
  ShoppingCart,
  Truck,
  UserRound,
  Users,
  UtensilsCrossed,
  Wallet,
} from "lucide-react"

import { PageHeader } from "@/components/shared/PageHeader"
import { StateBlock } from "@/components/shared/StateBlock"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ViewTabs } from "@/features/erp/ui"
import { localDateKey } from "@/features/operational/utils"
import { useOrganization } from "@/hooks/useUnyxData"
import { PeopleReport } from "@/features/reports/PeopleReport"

const SalesReport = lazy(() => import("@/features/reports/tabs/SalesReport"))
const CashReport = lazy(() => import("@/features/reports/tabs/CashReport"))
const FiscalReport = lazy(() => import("@/features/reports/tabs/FiscalReport"))
const StockReport = lazy(() => import("@/features/reports/tabs/StockReport"))
const CustomersReport = lazy(() => import("@/features/reports/tabs/CustomersReport"))
const FinanceReport = lazy(() => import("@/features/reports/tabs/FinanceReport"))
const PurchasesReport = lazy(() => import("@/features/reports/tabs/PurchasesReport"))
const DeliveriesReport = lazy(() => import("@/features/reports/tabs/DeliveriesReport"))
const OperationsReport = lazy(() => import("@/features/reports/tabs/OperationsReport"))
const TeamReport = lazy(() => import("@/features/reports/tabs/TeamReport"))
const SalonReport = lazy(() => import("@/features/reports/tabs/SalonReport"))

type Tab =
  | "pessoas"
  | "vendas"
  | "caixa"
  | "fiscal"
  | "estoque"
  | "clientes"
  | "financeiro"
  | "compras"
  | "entregas"
  | "operacao"
  | "equipe"
  | "salao"

const tabs: Array<{ key: Tab; label: string; icon: typeof Users }> = [
  { key: "pessoas", label: "Frequência", icon: Users },
  { key: "vendas", label: "Vendas", icon: ShoppingCart },
  { key: "salao", label: "Salão", icon: UtensilsCrossed },
  { key: "caixa", label: "Caixa", icon: Wallet },
  { key: "fiscal", label: "Fiscal", icon: FileText },
  { key: "estoque", label: "Estoque", icon: Boxes },
  { key: "clientes", label: "Clientes", icon: UserRound },
  { key: "financeiro", label: "Financeiro", icon: Landmark },
  { key: "compras", label: "Compras", icon: Banknote },
  { key: "entregas", label: "Entregas", icon: Truck },
  { key: "operacao", label: "Operação", icon: ClipboardList },
  { key: "equipe", label: "Equipe", icon: GraduationCap },
]

const TAB_STORAGE_KEY = "unyx.reports.tab"

function readTab(): Tab {
  try {
    const saved = window.localStorage.getItem(TAB_STORAGE_KEY)
    if (saved && tabs.some((tab) => tab.key === saved)) return saved as Tab
  } catch {
    // Sem acesso ao armazenamento: abre na primeira aba.
  }
  return "pessoas"
}

function shiftDays(days: number) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return localDateKey(date)
}

function monthBounds(offset: number) {
  const now = new Date()
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1)
  const last = offset === 0 ? now : new Date(now.getFullYear(), now.getMonth() + offset + 1, 0)
  return { from: localDateKey(first), to: localDateKey(last) }
}

const presets = [
  { label: "Hoje", range: () => ({ from: shiftDays(0), to: shiftDays(0) }) },
  { label: "7 dias", range: () => ({ from: shiftDays(-6), to: shiftDays(0) }) },
  { label: "30 dias", range: () => ({ from: shiftDays(-29), to: shiftDays(0) }) },
  { label: "Este mês", range: () => monthBounds(0) },
  { label: "Mês passado", range: () => monthBounds(-1) },
]

export function ReportsPage() {
  const [savedTab, setTab] = useState<Tab>(readTab)
  // Aba do salão (mesas e cozinha) só existe para restaurante.
  const isRestaurant = useOrganization().data?.segment === "restaurant"
  const visibleTabs = tabs.filter((item) => item.key !== "salao" || isRestaurant)
  const tab: Tab = visibleTabs.some((item) => item.key === savedTab) ? savedTab : "pessoas"
  const [startDate, setStartDate] = useState(() => shiftDays(-29))
  const [endDate, setEndDate] = useState(() => shiftDays(0))
  const validPeriod = Boolean(startDate && endDate && startDate <= endDate)
  const period = validPeriod ? { from: startDate, to: endDate } : null

  function changeTab(next: Tab) {
    setTab(next)
    try {
      window.localStorage.setItem(TAB_STORAGE_KEY, next)
    } catch {
      // Lembrar a aba é só conveniência.
    }
  }

  return (
    <>
      <PageHeader
        large
        title="Relatórios"
        description="Vendas, caixa, estoque, clientes, financeiro e operação no período escolhido. A filial é a selecionada no topo do app."
      />

      <div className="space-y-4 p-6">
        <ViewTabs tabs={visibleTabs} value={tab} onChange={changeTab} />

        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-[color:var(--bg-surface)] p-3 shadow-sm">
          <span className="text-sm font-medium">Período</span>
          <Input className="w-36" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
          <span className="text-sm text-muted-foreground">até</span>
          <Input className="w-36" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
          <div className="flex flex-wrap gap-1">
            {presets.map((preset) => {
              const range = preset.range()
              const active = range.from === startDate && range.to === endDate
              return (
                <Button
                  key={preset.label}
                  type="button"
                  size="sm"
                  variant={active ? "default" : "ghost"}
                  className="h-8 px-2.5 text-xs"
                  onClick={() => {
                    setStartDate(range.from)
                    setEndDate(range.to)
                  }}
                >
                  {preset.label}
                </Button>
              )
            })}
          </div>
          {!validPeriod ? (
            <span className="text-sm text-red-600 dark:text-red-400">A data inicial precisa ser antes da final.</span>
          ) : null}
        </div>

        {!period ? null : tab === "pessoas" ? (
          <PeopleReport startDate={period.from} endDate={period.to} />
        ) : (
          <Suspense fallback={<StateBlock type="loading" title="Abrindo relatório" />}>
            {tab === "vendas" ? <SalesReport period={period} /> : null}
            {tab === "caixa" ? <CashReport period={period} /> : null}
            {tab === "fiscal" ? <FiscalReport period={period} /> : null}
            {tab === "estoque" ? <StockReport period={period} /> : null}
            {tab === "clientes" ? <CustomersReport period={period} /> : null}
            {tab === "financeiro" ? <FinanceReport period={period} /> : null}
            {tab === "compras" ? <PurchasesReport period={period} /> : null}
            {tab === "entregas" ? <DeliveriesReport period={period} /> : null}
            {tab === "operacao" ? <OperationsReport period={period} /> : null}
            {tab === "equipe" ? <TeamReport period={period} /> : null}
            {tab === "salao" ? <SalonReport period={period} /> : null}
          </Suspense>
        )}
      </div>
    </>
  )
}
