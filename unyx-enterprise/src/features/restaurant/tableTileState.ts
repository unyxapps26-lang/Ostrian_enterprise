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
