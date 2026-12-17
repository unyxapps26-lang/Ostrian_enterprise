// Dashboard do restaurante: o salão agora, em blocos com um assunto cada.
// Números compactos no topo; salão e avisos lado a lado; cozinha, próximas horas e equipe;
// vendas por hora no fim. Bloco vazio vira uma linha, não um card grande.

import { useState, type ReactNode } from "react"
import {
  AlertTriangle,
  Armchair,
  ArrowRight,
  BarChart3,
  Bike,
  CalendarClock,
  ChefHat,
  Clock,
  CookingPot,
  HandPlatter,
  ReceiptText,
  RefreshCw,
  ShoppingBag,
  Users,
  UtensilsCrossed,
  Wallet,
  type LucideIcon,
} from "lucide-react"
import { Link } from "react-router-dom"

import { useAuth } from "@/app/providers/auth-context"
import { PageHeader } from "@/components/shared/PageHeader"
import { Button } from "@/components/ui/button"
import { MetricGrid, Notice, type Metric } from "@/features/erp/ui"
import { localDateKey } from "@/features/operational/utils/operationalCalculations"
import { RestaurantAlertList } from "@/features/restaurant/RestaurantTodayPanel"
import type { HourSales } from "@/features/restaurant/restaurantDay"
import { upcomingByTable } from "@/features/restaurant/reservations"
import { TableLegend } from "@/features/restaurant/TableTiles"
import { elapsedLabel, kitchenPending, minutesSince, orderTitle, waitTone } from "@/features/restaurant/tableMath"
import { TILE, groupByArea, tileState, type TileState } from "@/features/restaurant/tableTileState"
import { useRestaurantDay } from "@/features/restaurant/useRestaurantDay"
import { useDashboardRows } from "@/hooks/useUnyxData"
import { formatCurrency } from "@/lib/format"
import { canAccessUser, type PermissionKey } from "@/lib/permissions"
import { statusMeta } from "@/lib/status"
import { cn } from "@/lib/utils"
import type { DashboardRow, OperationalStatus } from "@/types/domain"

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function shiftLabel(date: Date) {
  const hour = date.getHours()
  if (hour < 11) return "Abertura"
  if (hour < 16) return "Almoço"
  if (hour < 18) return "Tarde"
  return "Jantar"
}

// ---------------------------------------------------------------- moldura dos blocos

function Panel({
  title,
  icon: Icon,
  hint,
  link,
  className,
  children,
}: {
  title: string
  icon: LucideIcon
  hint?: ReactNode
  link?: { to: string; label: string }
  className?: string
  children: ReactNode
}) {
  return (
    <section
      className={cn(
        "flex min-w-0 flex-col rounded-xl border bg-white shadow-sm dark:bg-[color:var(--bg-surface)]",
        className
      )}
    >
      <header className="flex items-center gap-2 border-b px-3 py-2">
        <Icon className="size-4 shrink-0 text-[color:var(--primary)]" />
        <h2 className="text-sm font-semibold text-[color:var(--text-primary)]">{title}</h2>
        {hint ? <span className="truncate text-xs text-muted-foreground">{hint}</span> : null}
        {link ? (
          <Link
            to={link.to}
            className="ml-auto inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[color:var(--primary)] hover:underline"
          >
            {link.label}
            <ArrowRight className="size-3" />
          </Link>
        ) : null}
      </header>
      <div className="flex-1 p-3">{children}</div>
    </section>
  )
}

function EmptyLine({ children }: { children: ReactNode }) {
  return <p className="text-xs text-muted-foreground">{children}</p>
}

// ---------------------------------------------------------------- salão

type Day = ReturnType<typeof useRestaurantDay>

function SalonMap({ data, seeMoney }: { data: Day; seeMoney: boolean }) {
  const { tables, openOrders, reservations, now } = data
  if (tables.length === 0) {
    return (
      <EmptyLine>
        Nenhuma mesa cadastrada.{" "}
        <Link to="/app/pos/tables" className="font-medium text-[color:var(--primary)] hover:underline">
          Montar o salão
        </Link>
      </EmptyLine>
    )
  }
  const byTable = new Map(openOrders.filter((o) => o.table_id).map((o) => [o.table_id as string, o]))
  const nextReservation = upcomingByTable(reservations, now)
  const counts: Record<TileState, number> = { free: 0, occupied: 0, ready: 0, bill: 0, held: 0 }
  const states = new Map(
    tables.map((table) => {
      const state = tileState(byTable.get(table.id), nextReservation.get(table.id), now)
      counts[state] += 1
      return [table.id, state]
    })
  )
  const takeaway = openOrders.filter((o) => !o.table_id || !states.has(o.table_id))

  return (
    <div className="space-y-3">
      <TableLegend counts={counts} />
      {groupByArea(tables).map(({ area, tables: list }) => (
        <div key={area || "-"} className="space-y-1.5">
          {area ? <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{area}</p> : null}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-1.5">
            {list.map((table) => {
              const state = states.get(table.id) ?? "free"
              const order = byTable.get(table.id)
              const reservation = nextReservation.get(table.id)
              const style = TILE[state]
              const detail = order
                ? elapsedLabel(minutesSince(order.opened_at, now))
                : state === "held" && reservation
                  ? hhmm(reservation.reserved_for)
                  : ""
              const tip = order
                ? `${table.label} · ${style.label} · ${plural(order.guests, "pessoa", "pessoas")} há ${detail}`
                : state === "held" && reservation
                  ? `${table.label} · reservada para ${reservation.customer_name} às ${detail}`
                  : `${table.label} · livre (${table.seats} lugares)`
              return (
                <Link
                  key={table.id}
                  to="/app/pos/tables"
                  title={tip}
                  className={cn(
                    "relative flex h-12 flex-col justify-center overflow-hidden rounded-lg border pl-2.5 pr-1.5 transition hover:border-[color:var(--primary)]/50",
                    style.card,
                    state === "free" && "border-dashed"
                  )}
                >
                  {style.strip ? <span className={cn("absolute inset-y-0 left-0 w-1", style.strip)} /> : null}
                  <span className="truncate text-xs font-semibold text-[color:var(--text-primary)]">{table.label}</span>
                  <span className="flex items-center gap-1 truncate text-[10px] text-muted-foreground">
                    {order ? (
                      <>
                        <Users className="size-2.5" />
                        {order.guests} · {detail}
                      </>
                    ) : (
                      detail || `${table.seats} lug.`
                    )}
                  </span>
                </Link>
              )
            })}
          </div>
        </div>
      ))}
      {takeaway.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Fora do salão</p>
          <div className="flex flex-wrap gap-1.5">
            {takeaway.map((order) => {
              const Icon = order.service_type === "delivery" ? Bike : order.service_type === "pickup" ? ShoppingBag : HandPlatter
              return (
                <Link
                  key={order.id}
                  to={order.service_type === "delivery" ? "/app/deliveries" : "/app/pos/tables"}
                  className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs hover:border-[color:var(--primary)]/50"
                >
                  <Icon className="size-3 text-muted-foreground" />
                  <span className="font-medium">{orderTitle(order)}</span>
                  <span className="text-muted-foreground">{elapsedLabel(minutesSince(order.opened_at, now))}</span>
                </Link>
              )
            })}
          </div>
        </div>
      ) : null}
      {seeMoney && data.day.orders.openValue > 0 ? (
        <p className="text-xs text-muted-foreground">
          Em aberto nas comandas: <b className="text-foreground">{formatCurrency(data.day.orders.openValue)}</b>
        </p>
      ) : null}
    </div>
  )
}

// ---------------------------------------------------------------- cozinha e bar

function KitchenQueue({ data }: { data: Day }) {
  const { openOrders, now } = data
  const rows = openOrders
    .flatMap((order) =>
      order.table_order_items
        .filter((item) => kitchenPending(item))
        .map((item) => ({ order, item, wait: minutesSince(item.status === "ready" ? item.ready_at ?? item.created_at : item.created_at, now) }))
    )
    .sort((a, b) => Number(b.item.status !== "ready") - Number(a.item.status !== "ready") || b.wait - a.wait)
  if (rows.length === 0) return <EmptyLine>Nenhum pedido na cozinha ou no bar.</EmptyLine>
  const shown = rows.slice(0, 8)
  return (
    <ul className="divide-y text-xs">
      {shown.map(({ order, item, wait }) => {
        const ready = item.status === "ready"
        const tone = ready ? "" : waitTone(wait)
        return (
          <li key={item.id} className="flex items-center gap-2 py-1.5">
            <span
              className={cn(
                "w-12 shrink-0 rounded px-1 py-0.5 text-center font-semibold tabular-nums",
                ready
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200"
                  : tone === "danger"
                    ? "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-200"
                    : tone === "warning"
                      ? "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200"
                      : "bg-slate-100 text-slate-700 dark:bg-slate-700/60 dark:text-slate-200"
              )}
              title={ready ? `Pronto há ${wait} min` : `Pedido há ${wait} min`}
            >
              {elapsedLabel(wait)}
            </span>
            <span className="min-w-0 flex-1 truncate">
              <b className="font-medium">{item.quantity}× {item.product_name}</b>
              <span className="text-muted-foreground"> · {orderTitle(order)}</span>
            </span>
            <span className="shrink-0 text-[10px] text-muted-foreground">
              {ready ? "pronto" : item.status === "preparing" ? "preparando" : item.station === "bar" ? "bar" : "na fila"}
            </span>
          </li>
        )
      })}
      {rows.length > shown.length ? (
        <li className="pt-1.5 text-muted-foreground">e mais {rows.length - shown.length}…</li>
      ) : null}
    </ul>
  )
}

// ---------------------------------------------------------------- próximas horas

function Upcoming({ data }: { data: Day }) {
  const { reservations, openOrders, now } = data
  const items = [
    ...reservations
      .filter((r) => r.status === "booked")
      .map((r) => ({
        key: r.id,
        at: r.reserved_for,
        icon: CalendarClock,
        title: `${r.customer_name} · ${plural(r.party_size, "pessoa", "pessoas")}`,
        detail: "Reserva",
        to: "/app/pos/tables",
      })),
    ...openOrders
      .filter((o) => (o.service_type === "pickup" || o.service_type === "delivery") && o.pickup_at && !o.dispatched_at)
      .map((o) => ({
        key: o.id,
        at: o.pickup_at as string,
        icon: o.service_type === "delivery" ? Bike : ShoppingBag,
        title: orderTitle(o),
        detail: o.service_type === "delivery" ? "Entrega" : "Retirada",
        to: o.service_type === "delivery" ? "/app/deliveries" : "/app/pos/tables",
      })),
  ].sort((a, b) => a.at.localeCompare(b.at))
  if (items.length === 0) return <EmptyLine>Sem reservas, retiradas ou entregas marcadas para hoje.</EmptyLine>
  return (
    <ul className="divide-y text-xs">
      {items.slice(0, 8).map((item) => {
        const late = new Date(item.at).getTime() < now
        const Icon = item.icon
        return (
          <li key={item.key}>
            <Link to={item.to} className="flex items-center gap-2 py-1.5 hover:text-[color:var(--primary)]">
              <span
                className={cn(
                  "w-12 shrink-0 font-semibold tabular-nums",
                  late ? "text-rose-600 dark:text-rose-300" : "text-[color:var(--text-primary)]"
                )}
                title={late ? "Já passou do horário" : undefined}
              >
                {hhmm(item.at)}
              </span>
              <Icon className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
              <span className="shrink-0 text-[10px] text-muted-foreground">{late ? "atrasado" : item.detail}</span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

// ---------------------------------------------------------------- equipe

const WORKING = new Set<OperationalStatus>([
  "trabalhando",
  "voltou",
  "aguardando_sangria",
  "troca_de_caixa",
  "deve_sair",
  "pico",
  "apoio_operacional",
  "fechamento",
])

const TEAM_ORDER: OperationalStatus[] = [
  "alerta_critico",
  "aguardando_evento",
  "em_intervalo",
  "deve_sair",
  "pico",
  "apoio_operacional",
  "fechamento",
  "aguardando_sangria",
  "troca_de_caixa",
  "voltou",
  "trabalhando",
]

function TeamNow({ rows, loading }: { rows: DashboardRow[]; loading: boolean }) {
  if (loading) return <EmptyLine>Carregando…</EmptyLine>
  const scheduled = rows.filter((row) => row.current_status !== "folga")
  if (scheduled.length === 0) {
    return (
      <EmptyLine>
        Ninguém escalado hoje.{" "}
        <Link to="/app/schedules" className="font-medium text-[color:var(--primary)] hover:underline">
          Montar escala
        </Link>
      </EmptyLine>
    )
  }
  const active = scheduled
    .filter((row) => row.current_status !== "finalizado")
    .sort((a, b) => TEAM_ORDER.indexOf(a.current_status) - TEAM_ORDER.indexOf(b.current_status))
  const working = scheduled.filter((row) => WORKING.has(row.current_status)).length
  const onBreak = scheduled.filter((row) => row.current_status === "em_intervalo").length
  const waiting = scheduled.filter((row) => row.current_status === "aguardando_evento").length
  const done = scheduled.length - active.length
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        <b className="text-foreground">{working}</b> trabalhando · <b className="text-foreground">{onBreak}</b> em intervalo
        {waiting ? (
          <>
            {" "}
            · <b className="text-foreground">{waiting}</b> a chegar
          </>
        ) : null}
        {done ? <> · {done} já saíram</> : null}
      </p>
      {active.length === 0 ? (
        <EmptyLine>Todo mundo da escala de hoje já encerrou.</EmptyLine>
      ) : (
        <ul className="divide-y text-xs">
          {active.slice(0, 8).map((row) => {
            const meta = statusMeta[row.current_status]
            return (
              <li key={row.id} className="flex items-center gap-2 py-1.5">
                <span className={cn("size-2 shrink-0 rounded-full", meta.dotClassName)} />
                <span className="min-w-0 flex-1 truncate">
                  <b className="font-medium">{row.employee_name}</b>
                  {row.sector_name ? <span className="text-muted-foreground"> · {row.sector_name}</span> : null}
                </span>
                <span className="shrink-0 text-[10px] text-muted-foreground">
                  {meta.label}
                  {row.end_time ? ` · sai ${row.end_time.slice(0, 5)}` : ""}
                </span>
              </li>
            )
          })}
          {active.length > 8 ? <li className="pt-1.5 text-muted-foreground">e mais {active.length - 8}…</li> : null}
        </ul>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- vendas por hora

function HourlySales({ hours, nowHour }: { hours: HourSales[]; nowHour: number }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(...hours.map((h) => h.revenue), 0)
  if (max === 0) return <EmptyLine>Nenhuma venda fechada ainda hoje.</EmptyLine>
  const peak = hours.reduce((best, h) => (h.revenue > best.revenue ? h : best), hours[0])
  const labelEvery = hours.length > 14 ? 2 : 1
  const shown = hover !== null ? hours.find((h) => h.hour === hover) : null
  return (
    <div className="space-y-1">
      <p className="h-4 text-xs text-muted-foreground" aria-live="polite">
        {shown ? (
          <>
            <b className="text-foreground">{shown.hour}h</b> · {formatCurrency(shown.revenue)} ·{" "}
            {plural(shown.count, "venda", "vendas")}
          </>
        ) : (
          <>
            Pico às <b className="text-foreground">{peak.hour}h</b> · {formatCurrency(peak.revenue)}
          </>
        )}
      </p>
      <div
        className="flex h-28 items-end gap-0.5 border-b border-slate-200 dark:border-slate-700"
        role="img"
        aria-label={`Vendas por hora. Pico às ${peak.hour}h com ${formatCurrency(peak.revenue)}.`}
        onMouseLeave={() => setHover(null)}
      >
        {hours.map((h) => (
          <button
            key={h.hour}
            type="button"
            className="group flex h-full min-w-0 flex-1 items-end focus:outline-none"
            onMouseEnter={() => setHover(h.hour)}
            onFocus={() => setHover(h.hour)}
            onBlur={() => setHover(null)}
            aria-label={`${h.hour}h: ${formatCurrency(h.revenue)}, ${plural(h.count, "venda", "vendas")}`}
          >
            <span
              className={cn(
                "block w-full rounded-t-[4px] bg-[color:var(--primary)] transition-opacity",
                hover !== null && hover !== h.hour ? "opacity-40" : "opacity-90",
                h.hour > nowHour && "opacity-20"
              )}
              style={{ height: h.revenue > 0 ? `${Math.max(3, (h.revenue / max) * 100)}%` : 0 }}
            />
          </button>
        ))}
      </div>
      <div className="flex gap-0.5 text-[10px] text-muted-foreground">
        {hours.map((h, i) => (
          <span
            key={h.hour}
            className={cn("min-w-0 flex-1 text-center tabular-nums", h.hour === nowHour && "font-semibold text-foreground")}
          >
            {i % labelEvery === 0 ? `${h.hour}h` : ""}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>Vendas por hora</caption>
        <tbody>
          {hours.map((h) => (
            <tr key={h.hour}>
              <th>{h.hour}h</th>
              <td>{formatCurrency(h.revenue)}</td>
              <td>{h.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ---------------------------------------------------------------- tela

export function RestaurantDashboard() {
  const { profile } = useAuth()
  const data = useRestaurantDay()
  const team = useDashboardRows(localDateKey(new Date(data.now)))
  if (!profile) return null

  const can = (perm: PermissionKey) => canAccessUser(profile, perm)
  const seeMoney = can("pos_sales") || can("pos_cash")
  const seeSalon = can("pos_tables") || can("production_orders")
  const { day, loading } = data
  const nowDate = new Date(data.now)
  const teamRows = team.data ?? []
  const teamWorking = teamRows.filter((row) => WORKING.has(row.current_status)).length
  const teamScheduled = teamRows.filter((row) => row.current_status !== "folga").length

  const dash = (value: ReactNode) => (loading ? "…" : value)
  const metrics: Metric[] = [
    ...(seeMoney
      ? [
          {
            title: "Vendido hoje",
            value: dash(formatCurrency(day.sales.revenue)),
            detail: `${plural(day.sales.count, "venda fechada", "vendas fechadas")} hoje (PDV, mesas, balcão e entregas)`,
            icon: <Wallet />,
          },
          {
            title: "Ticket médio",
            value: dash(day.sales.count ? formatCurrency(day.sales.ticket) : "—"),
            detail: `${plural(day.sales.closedTables, "conta fechada", "contas fechadas")} · ${plural(day.sales.guestsServed, "pessoa atendida", "pessoas atendidas")}`,
            icon: <ReceiptText />,
          },
        ]
      : []),
    {
      title: "Mesas ocupadas",
      value: dash(day.tables.total ? `${day.tables.occupied} de ${day.tables.total}` : "—"),
      detail: `${plural(day.tables.guestsNow, "pessoa", "pessoas")} no salão agora`,
      icon: <Armchair />,
    },
    {
      title: "Comandas abertas",
      value: dash(day.orders.open),
      detail: `Balcão ${day.orders.counter} · retirada ${day.orders.pickup} · delivery ${day.orders.delivery}`,
      icon: <UtensilsCrossed />,
      tone: day.orders.billRequested ? "warning" : "",
    },
    {
      title: "Na cozinha",
      value: dash(day.kitchen.late ? `${day.kitchen.queue} · ${day.kitchen.late} atrasado${day.kitchen.late === 1 ? "" : "s"}` : day.kitchen.queue),
      detail: day.kitchen.queue ? `Mais antigo há ${day.kitchen.oldestWait} min` : "Nenhum pedido em preparo",
      icon: <CookingPot />,
      tone: day.kitchen.late ? "danger" : "",
    },
    {
      title: "Prontos para levar",
      value: dash(day.kitchen.ready),
      detail: "Pratos prontos esperando o garçom",
      icon: <ChefHat />,
      tone: day.kitchen.ready ? "warning" : "",
    },
    {
      title: "Reservas por chegar",
      value: dash(day.reservations.remaining),
      detail: day.reservations.next
        ? `Próxima: ${day.reservations.next.customer_name} às ${hhmm(day.reservations.next.reserved_for)}`
        : "Nenhuma reserva pendente hoje",
      icon: <CalendarClock />,
      tone: day.reservations.late ? "warning" : "",
    },
    {
      title: "Equipe em turno",
      value: team.isLoading ? "…" : teamScheduled ? `${teamWorking} de ${teamScheduled}` : "—",
      detail: "Trabalhando agora / escalados hoje",
      icon: <Users />,
    },
  ]

  const dangerCount = day.alerts.filter((a) => a.severity === "danger").length

  return (
    <>
      <PageHeader
        large
        title="Salão ao vivo"
        description="Mesas, cozinha, vendas e equipe de hoje. Atualiza sozinho."
        action={
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium">
              <Clock className="size-3.5 text-muted-foreground" />
              {shiftLabel(nowDate)} · {nowDate.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
            </span>
            <Button type="button" variant="outline" size="sm" onClick={() => { data.refetch(); void team.refetch() }}>
              <RefreshCw className="size-3.5" />
              Atualizar
            </Button>
          </div>
        }
      />

      <div className="space-y-3 p-4 sm:p-6">
        {!data.branchId && !loading ? (
          <Notice>Escolha a filial no topo da tela para ver o salão dela.</Notice>
        ) : null}
        {data.error ? <Notice tone="danger">Não foi possível carregar o salão: {data.error.message}</Notice> : null}

        <MetricGrid metrics={metrics} />

        {seeSalon ? (
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Panel title="Salão" icon={Armchair} link={{ to: "/app/pos/tables", label: "Abrir mesas" }}>
              {loading ? <EmptyLine>Carregando…</EmptyLine> : <SalonMap data={data} seeMoney={seeMoney} />}
            </Panel>
            <Panel
              title="Precisa de atenção"
              icon={AlertTriangle}
              hint={day.alerts.length ? `${day.alerts.length}${dangerCount ? ` · ${dangerCount} urgente${dangerCount === 1 ? "" : "s"}` : ""}` : undefined}
              link={day.alerts.length > 6 ? { to: "/app/alerts", label: "Ver todos" } : undefined}
            >
              {loading ? <EmptyLine>Carregando…</EmptyLine> : <RestaurantAlertList alerts={day.alerts} limit={6} dense />}
            </Panel>
          </div>
        ) : null}

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {can("production_orders") ? (
            <Panel
              title="Cozinha e bar"
              icon={CookingPot}
              hint={day.kitchen.queue + day.kitchen.ready ? `${day.kitchen.queue} em preparo · ${day.kitchen.ready} prontos` : undefined}
              link={{ to: "/app/pos/kitchen", label: "Abrir cozinha" }}
            >
              {loading ? <EmptyLine>Carregando…</EmptyLine> : <KitchenQueue data={data} />}
            </Panel>
          ) : null}
          {can("pos_tables") ? (
            <Panel title="Próximas horas" icon={CalendarClock} hint="reservas, retiradas e entregas">
              {loading ? <EmptyLine>Carregando…</EmptyLine> : <Upcoming data={data} />}
            </Panel>
          ) : null}
          <Panel title="Equipe agora" icon={Users} link={{ to: "/app/schedules", label: "Escala" }}>
            <TeamNow rows={teamRows} loading={team.isLoading} />
          </Panel>
        </div>

        {seeMoney ? (
          <Panel
            title="Vendas por hora"
            icon={BarChart3}
            hint={day.sales.count ? `${formatCurrency(day.sales.revenue)} em ${plural(day.sales.count, "venda", "vendas")}` : undefined}
            link={{ to: "/app/pos/sales", label: "Histórico" }}
          >
            {loading ? <EmptyLine>Carregando…</EmptyLine> : <HourlySales hours={day.sales.byHour} nowHour={nowDate.getHours()} />}
          </Panel>
        ) : null}
      </div>
    </>
  )
}
