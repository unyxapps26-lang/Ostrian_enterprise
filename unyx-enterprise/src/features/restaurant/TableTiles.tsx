import type { ReactNode } from "react"
import { BellRing, CalendarClock, Clock, ListChecks, Plus, UtensilsCrossed, Users } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { formatBRL } from "../erp/helpers"
import type { Reservation, RestaurantTable, TableOrder } from "@/services/tablesApi"

import { holdStartsAt, timeOf } from "./reservations"
import { elapsedLabel, minutesSince, orderSubtotal } from "./tableMath"
import { tileState, type TileState } from "./tableTileState"
import { draftCount } from "./tableDraft"


const TILE: Record<TileState, { label: string; dot: string; strip: string; card: string; pill: string }> = {
  free: {
    label: "Livre",
    dot: "bg-slate-300 dark:bg-slate-600",
    strip: "",
    card: "bg-[color:var(--bg-surface)]",
    pill: "bg-muted text-muted-foreground",
  },
  occupied: {
    label: "Ocupada",
    dot: "bg-sky-500",
    strip: "bg-sky-500",
    card: "bg-sky-50/70 dark:bg-sky-500/10",
    pill: "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200",
  },
  ready: {
    label: "Pronto",
    dot: "bg-emerald-500",
    strip: "bg-emerald-500",
    card: "bg-emerald-50/80 dark:bg-emerald-500/10",
    pill: "bg-emerald-600 text-white",
  },
  bill: {
    label: "Conta pedida",
    dot: "bg-amber-500",
    strip: "bg-amber-500",
    card: "bg-amber-50/80 dark:bg-amber-500/10",
    pill: "bg-amber-500 text-white dark:text-amber-950",
  },
  held: {
    label: "Reservada",
    dot: "bg-violet-500",
    strip: "bg-violet-500",
    card: "bg-violet-50/80 dark:bg-violet-500/10",
    pill: "bg-violet-600 text-white",
  },
}

/** Legenda com a contagem de cada situação (ajuda a bater o olho no salão). */
const LEGEND: Record<TileState, [string, string]> = {
  free: ["livre", "livres"],
  occupied: ["ocupada", "ocupadas"],
  ready: ["com prato pronto", "com prato pronto"],
  bill: ["pediu a conta", "pediram a conta"],
  held: ["reservada", "reservadas"],
}

export function TableLegend({ counts }: { counts: Record<TileState, number> }) {
  const order: TileState[] = ["free", "occupied", "ready", "bill", "held"]
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      {order
        .filter((s) => s === "free" || counts[s] > 0)
        .map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span className={cn("size-2 rounded-full", TILE[s].dot)} />
            <b className="tabular-nums text-foreground">{counts[s]}</b>
            {LEGEND[s][counts[s] === 1 ? 0 : 1]}
          </span>
        ))}
    </div>
  )
}

/** Barra de ocupação do salão. */
export function OccupancyBar({ occupied, total }: { occupied: number; total: number }) {
  const pct = total > 0 ? Math.round((occupied / total) * 100) : 0
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-28 overflow-hidden rounded-full bg-muted sm:w-40" aria-hidden>
        <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs tabular-nums text-muted-foreground">
        <b className="text-foreground">{occupied}</b> de {total} ocupadas
      </span>
    </div>
  )
}

export const TILE_GRID = "grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2.5"

export function TableTile({
  table,
  order,
  reservation,
  now,
  showValues,
  seating,
  seatDisabled,
  onOpen,
  onOrder,
  onDetails,
  onSeat,
}: {
  table: RestaurantTable
  order: TableOrder | undefined
  reservation: Reservation | undefined
  now: number
  showValues: boolean
  seating: boolean
  seatDisabled: boolean
  onOpen: () => void
  onOrder: () => void
  onDetails: () => void
  onSeat: () => void
}) {
  const state = tileState(order, reservation, now)
  const style = TILE[state]

  // Livre: o cartão inteiro abre a mesa.
  if (state === "free") {
    return (
      <button
        type="button"
        aria-label={`Abrir mesa ${table.label}`}
        onClick={onOpen}
        className="group relative flex min-h-28 flex-col rounded-2xl border bg-[color:var(--bg-surface)] p-3 text-left transition hover:-translate-y-0.5 hover:border-primary hover:shadow-md focus-visible:outline-2 focus-visible:outline-primary"
      >
        <TileHead label={table.label} state={state} />
        <span className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
          <Users className="size-3" />
          {table.seats} lugares
        </span>
        {reservation ? (
          <span
            className="mt-2 inline-flex w-fit max-w-full items-center gap-1 truncate rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-medium text-violet-800 dark:bg-violet-500/15 dark:text-violet-200"
            title={`Reserva de ${reservation.customer_name} às ${timeOf(reservation.reserved_for)}. A mesa fica livre para outros até ${timeOf(holdStartsAt(reservation).toISOString())}.`}
          >
            <CalendarClock className="size-3 shrink-0" />
            <span className="truncate">
              {reservation.customer_name.split(" ")[0]} às {timeOf(reservation.reserved_for)}
            </span>
          </span>
        ) : null}
        <span className="mt-auto inline-flex items-center justify-center gap-1 rounded-xl border border-dashed py-1.5 text-xs font-medium text-muted-foreground transition group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground">
          <Plus className="size-3.5" />
          Abrir mesa
        </span>
      </button>
    )
  }

  // Reservada agora: só a própria reserva senta.
  if (state === "held" && reservation) {
    return (
      <div
        className={cn("relative flex min-h-32 flex-col overflow-hidden rounded-2xl border border-violet-300 p-3 dark:border-violet-500/40", style.card)}
        style={{
          backgroundImage:
            "repeating-linear-gradient(135deg, transparent 0 10px, color-mix(in srgb, #8b5cf6 7%, transparent) 10px 20px)",
        }}
      >
        <Strip className={style.strip} />
        <TileHead label={table.label} state={state} />
        <p className="mt-1 truncate text-sm font-semibold">{reservation.customer_name}</p>
        <p className="inline-flex items-center gap-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <CalendarClock className="size-3" />
            {timeOf(reservation.reserved_for)}
          </span>
          <span className="inline-flex items-center gap-1">
            <Users className="size-3" />
            {reservation.party_size}
          </span>
        </p>
        <Button
          type="button"
          size="sm"
          className="mt-auto h-8 w-full bg-violet-600 text-white hover:bg-violet-500"
          aria-label={`Chegou ${reservation.customer_name} na mesa ${table.label}`}
          title="Mesa guardada para a reserva: não aceita outros pedidos"
          disabled={seatDisabled}
          onClick={onSeat}
        >
          {seating ? "Abrindo..." : `Chegou ${reservation.customer_name.split(" ")[0]}`}
        </Button>
      </div>
    )
  }

  if (!order) return null
  const minutes = minutesSince(order.opened_at, now)
  const readyCount = order.table_order_items.filter((i) => i.status === "ready").length
  const unsent = draftCount(order.id)
  return (
    <div className={cn("relative flex min-h-32 flex-col overflow-hidden rounded-2xl border p-3 shadow-sm", style.card)}>
      <Strip className={style.strip} />
      <TileHead label={table.label} state={state} />
      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <Users className="size-3" />
          {order.guests}
        </span>
        <span className={cn("inline-flex items-center gap-1", minutes >= 90 && "font-semibold text-red-600 dark:text-red-400")}>
          <Clock className="size-3" />
          {elapsedLabel(minutes)}
        </span>
        {showValues ? <span className="ml-auto font-semibold tabular-nums text-foreground">{formatBRL(orderSubtotal(order))}</span> : null}
      </div>
      <div className="mt-1 flex flex-wrap gap-1">
        {readyCount > 0 ? (
          <Badge className="bg-emerald-600 text-white">
            <UtensilsCrossed className="size-3" />
            {readyCount} pronto{readyCount > 1 ? "s" : ""}
          </Badge>
        ) : null}
        {state === "bill" ? (
          <Badge className="bg-amber-500 text-white dark:text-amber-950">
            <BellRing className="size-3" />
            Conta
          </Badge>
        ) : null}
        {unsent > 0 ? (
          <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">
            {unsent} não enviado{unsent > 1 ? "s" : ""}
          </Badge>
        ) : null}
      </div>
      <div className="mt-auto flex gap-1.5 pt-2">
        <Button type="button" size="sm" className="h-8 flex-1" aria-label={`Novo pedido Mesa ${table.label}`} onClick={onOrder}>
          <Plus className="size-4" />
          Pedido
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 bg-[color:var(--bg-surface)] px-2.5"
          aria-label={`Detalhes Mesa ${table.label}`}
          title="Ver a conta e o que já foi pedido"
          onClick={onDetails}
        >
          <ListChecks className="size-4" />
        </Button>
      </div>
    </div>
  )
}

function TileHead({ label, state }: { label: string; state: TileState }) {
  const style = TILE[state]
  return (
    <div className="flex items-start justify-between gap-2">
      <span className="text-2xl font-bold leading-none tracking-tight tabular-nums">{label}</span>
      <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide", style.pill)}>
        {state === "free" ? <span className={cn("size-1.5 rounded-full", style.dot)} /> : null}
        {style.label}
      </span>
    </div>
  )
}

function Strip({ className }: { className: string }) {
  return <span aria-hidden className={cn("absolute inset-x-0 top-0 h-1", className)} />
}

function Badge({ className, children }: { className: string; children: ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", className)}>{children}</span>
}
