import {
  AlertTriangle,
  Armchair,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  CookingPot,
  ReceiptText,
  type LucideIcon,
} from "lucide-react"
import { Link } from "react-router-dom"

import { formatCurrency } from "@/lib/format"
import type { PermissionKey } from "@/lib/permissions"
import { cn } from "@/lib/utils"

import type { RestaurantAlert, RestaurantDay } from "./restaurantDay"

type Tone = "neutral" | "good" | "warn" | "danger"

const TONE: Record<Tone, { icon: string; hint: string }> = {
  neutral: {
    icon: "bg-slate-100 text-slate-600 dark:bg-slate-700/60 dark:text-slate-200",
    hint: "text-[color:var(--text-muted)]",
  },
  good: {
    icon: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
    hint: "text-emerald-700 dark:text-emerald-300",
  },
  warn: {
    icon: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
    hint: "text-amber-700 dark:text-amber-300",
  },
  danger: {
    icon: "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
    hint: "text-rose-700 dark:text-rose-300",
  },
}

function DayCard(props: {
  to: string
  icon: LucideIcon
  label: string
  value: string
  hint: string
  tone: Tone
  loading: boolean
}) {
  const { to, icon: Icon, label, value, hint, tone, loading } = props
  return (
    <Link
      to={to}
      className="group flex flex-col gap-3 rounded-2xl border border-[color:var(--border-soft)] bg-[color:var(--bg-surface)] p-4 shadow-sm transition hover:border-[color:var(--primary)]/40 hover:shadow-md"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[color:var(--text-muted)]">{label}</span>
        <span className={cn("flex size-8 items-center justify-center rounded-xl", TONE[tone].icon)}>
          <Icon className="size-4" />
        </span>
      </div>
      <div className="text-3xl font-semibold tracking-tight tabular-nums text-[color:var(--text-primary)]">
        {loading ? <span className="inline-block h-8 w-16 animate-pulse rounded-md bg-[color:var(--border-soft)]" /> : value}
      </div>
      <p className={cn("text-xs leading-4", TONE[tone].hint)}>{loading ? "Carregando..." : hint}</p>
    </Link>
  )
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })

/** Cartões do dia: vendas, salão, cozinha e reservas. Cada um só aparece para quem usa a tela. */
export function RestaurantDayCards({
  day,
  loading,
  can,
}: {
  day: RestaurantDay
  loading: boolean
  can: (perm: PermissionKey) => boolean
}) {
  const seeMoney = can("pos_sales") || can("pos_cash")
  const { tables, kitchen, sales, reservations, orders } = day
  const cards = [
    seeMoney ? (
      <DayCard
        key="sales"
        to="/app/pos/sales"
        icon={ReceiptText}
        label="Vendido hoje"
        value={formatCurrency(sales.revenue)}
        hint={
          sales.count === 0
            ? "Nenhuma venda fechada ainda hoje"
            : `${plural(sales.count, "venda", "vendas")} · ticket médio ${formatCurrency(sales.ticket)}`
        }
        tone={sales.count === 0 ? "neutral" : "good"}
        loading={loading}
      />
    ) : null,
    can("pos_tables") ? (
      <DayCard
        key="tables"
        to="/app/pos/tables"
        icon={Armchair}
        label="Mesas ocupadas"
        value={tables.total === 0 ? String(tables.occupied) : `${tables.occupied}/${tables.total}`}
        hint={
          tables.total === 0
            ? "Nenhuma mesa cadastrada. Toque para montar o salão."
            : tables.occupied === 0
              ? "Salão vazio agora"
              : `${plural(tables.guestsNow, "pessoa", "pessoas")} no salão${
                  seeMoney && orders.openValue > 0 ? ` · ${formatCurrency(orders.openValue)} em aberto` : ""
                }`
        }
        tone={tables.total === 0 ? "warn" : tables.occupied > 0 ? "good" : "neutral"}
        loading={loading}
      />
    ) : null,
    can("production_orders") ? (
      <DayCard
        key="kitchen"
        to="/app/pos/kitchen"
        icon={CookingPot}
        label="Na cozinha agora"
        value={String(kitchen.queue)}
        hint={
          kitchen.late > 0
            ? `${plural(kitchen.late, "atrasado", "atrasados")} · mais antigo há ${kitchen.oldestWait} min`
            : kitchen.ready > 0
              ? `${plural(kitchen.ready, "item pronto", "itens prontos")} para levar`
              : kitchen.queue > 0
                ? `Fila em dia · mais antigo há ${kitchen.oldestWait} min`
                : "Nenhum pedido em preparo"
        }
        tone={kitchen.late > 0 ? "danger" : kitchen.ready > 0 ? "warn" : kitchen.queue > 0 ? "neutral" : "good"}
        loading={loading}
      />
    ) : null,
    can("pos_tables") ? (
      <DayCard
        key="reservations"
        to="/app/pos/tables"
        icon={CalendarClock}
        label="Reservas por chegar"
        value={String(reservations.remaining)}
        hint={
          reservations.late > 0
            ? `${plural(reservations.late, "reserva atrasada", "reservas atrasadas")}`
            : reservations.next
              ? `Próxima: ${reservations.next.customer_name} às ${hhmm(reservations.next.reserved_for)} (${plural(
                  reservations.next.party_size,
                  "pessoa",
                  "pessoas"
                )})`
              : "Nenhuma reserva pendente hoje"
        }
        tone={reservations.late > 0 ? "warn" : "neutral"}
        loading={loading}
      />
    ) : null,
  ].filter(Boolean)

  if (cards.length === 0) return null
  return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards}</div>
}

/** Linha de apoio: comandas por tipo e o que já foi atendido hoje. */
export function RestaurantDayStrip({ day }: { day: RestaurantDay }) {
  const { orders, sales } = day
  const parts = [
    `${plural(orders.open, "comanda aberta", "comandas abertas")}`,
    orders.counter ? `${orders.counter} no balcão` : null,
    orders.pickup ? `${orders.pickup} para retirada` : null,
    orders.delivery ? `${orders.delivery} em delivery` : null,
    orders.billRequested ? `${plural(orders.billRequested, "pediu a conta", "pediram a conta")}` : null,
    `${plural(sales.closedTables, "conta fechada", "contas fechadas")} hoje`,
    sales.guestsServed ? `${plural(sales.guestsServed, "pessoa atendida", "pessoas atendidas")}` : null,
  ].filter(Boolean)
  return <p className="text-xs text-[color:var(--text-muted)]">{parts.join(" · ")}</p>
}

/** "Precisa de atenção agora": os avisos do salão, mais graves e mais antigos primeiro. */
export function RestaurantAlertList({
  alerts,
  limit,
  dense = false,
  emptyText = "Nada pedindo atenção no salão e na cozinha agora.",
}: {
  alerts: RestaurantAlert[]
  limit?: number
  /** Linhas mais baixas, para painéis lado a lado. */
  dense?: boolean
  emptyText?: string
}) {
  if (alerts.length === 0) {
    return (
      <p
        className={cn(
          "flex items-center gap-2 border border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200",
          dense ? "rounded-lg px-3 py-2 text-xs" : "rounded-2xl px-4 py-3 text-sm"
        )}
      >
        <CheckCircle2 className="size-4 shrink-0" />
        {emptyText}
      </p>
    )
  }
  const shown = limit ? alerts.slice(0, limit) : alerts
  return (
    <ul className={dense ? "space-y-1.5" : "space-y-2"}>
      {shown.map((alert) => (
        <li key={alert.key}>
          <Link
            to={alert.to}
            className={cn(
              "group flex items-start gap-3 border transition hover:shadow-sm",
              dense ? "rounded-lg px-3 py-2" : "rounded-2xl px-4 py-3",
              alert.severity === "danger"
                ? "border-rose-200 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/10"
                : "border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10"
            )}
          >
            <AlertTriangle
              className={cn(
                "mt-0.5 size-4 shrink-0",
                alert.severity === "danger" ? "text-rose-600 dark:text-rose-300" : "text-amber-600 dark:text-amber-300"
              )}
            />
            <span className="min-w-0 flex-1">
              <span className={cn("block font-semibold text-[color:var(--text-primary)]", dense ? "text-xs" : "text-sm")}>
                {alert.title}
              </span>
              <span className="block text-xs text-[color:var(--text-muted)]">{alert.detail}</span>
            </span>
            <ArrowRight className="mt-0.5 size-4 shrink-0 text-[color:var(--text-muted)] transition group-hover:translate-x-0.5" />
          </Link>
        </li>
      ))}
      {limit && alerts.length > limit ? (
        <li>
          <Link to="/app/alerts" className="text-xs font-medium text-[color:var(--primary)] hover:underline">
            Ver todos os {alerts.length} avisos
          </Link>
        </li>
      ) : null}
    </ul>
  )
}
