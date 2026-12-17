// Situação de cada mesa no salão (comanda + reserva) e agrupamento por área.

import type { Reservation, RestaurantTable, TableOrder } from "@/services/tablesApi"

import { isHoldingTable } from "./reservations"
import { tableState, type TableState } from "./tableMath"

/** Situação visual da mesa (inclui "reservada agora", que não é estado da comanda). */
export type TileState = TableState | "held"

export function tileState(order: TableOrder | undefined, reservation: Reservation | undefined, now: number): TileState {
  if (order) return tableState(order)
  if (reservation && isHoldingTable(reservation, now)) return "held"
  return "free"
}

/** Mesas agrupadas pela área (Salão, Varanda...), na ordem em que aparecem. */
export function groupByArea(tables: RestaurantTable[]) {
  const map = new Map<string, RestaurantTable[]>()
  for (const t of tables) {
    const key = t.area?.trim() || ""
    map.set(key, [...(map.get(key) ?? []), t])
  }
  return [...map.entries()].map(([area, list]) => ({ area, tables: list }))
}

/** Cores de cada situação (Mesas e Dashboard usam as mesmas). */
export const TILE: Record<TileState, { label: string; dot: string; strip: string; card: string; pill: string }> = {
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
