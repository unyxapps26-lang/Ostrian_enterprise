import { describe, expect, it } from "vitest"

import type { Reservation } from "@/services/tablesApi"

import { orderTitle } from "./tableMath"
import { holdStartsAt, isHoldingTable, upcomingByTable } from "./reservations"

const now = new Date("2026-12-15T22:00:00Z").getTime()
const r = (id: string, table: string | null, minutes: number, status: Reservation["status"] = "booked"): Reservation => ({
  id,
  branch_id: "b",
  table_id: table,
  customer_name: id,
  customer_phone: null,
  party_size: 2,
  reserved_for: new Date(now + minutes * 60000).toISOString(),
  notes: null,
  status,
  order_id: null,
})

describe("reservas no mapa de mesas", () => {
  it("mostra a próxima reserva de cada mesa, inclusive quem está atrasado até 1 h", () => {
    const map = upcomingByTable([r("depois", "t1", 120), r("logo", "t1", 30), r("atrasado", "t2", -40), r("velho", "t3", -90)], now)
    expect(map.get("t1")?.id).toBe("logo")
    expect(map.get("t2")?.id).toBe("atrasado")
    expect(map.has("t3")).toBe(false)
  })

  it("ignora reservas sem mesa, canceladas ou que já sentaram", () => {
    const map = upcomingByTable([r("sem", null, 10), r("cancelada", "t1", 10, "cancelled"), r("sentou", "t2", 10, "seated")], now)
    expect(map.size).toBe(0)
  })
})

describe("título do delivery", () => {
  it("usa o nome do cliente", () => {
    const base = { label: "Delivery", code: 9, pickup_at: null }
    expect(orderTitle({ ...base, service_type: "delivery", customer_name: "Carla" })).toBe("Delivery · Carla")
    expect(orderTitle({ ...base, service_type: "delivery", customer_name: null })).toBe("Delivery 9")
  })
})

describe("isHoldingTable", () => {
  const at = new Date("2026-12-16T20:00:00").getTime()
  const r = { reserved_for: new Date(at).toISOString(), status: "booked" as const }

  it("guarda a mesa de 2 h antes até 1 h depois do horário", () => {
    expect(isHoldingTable(r, at - 121 * 60000)).toBe(false)
    expect(isHoldingTable(r, at - 120 * 60000)).toBe(true)
    expect(isHoldingTable(r, at)).toBe(true)
    expect(isHoldingTable(r, at + 60 * 60000)).toBe(true)
    expect(isHoldingTable(r, at + 61 * 60000)).toBe(false)
  })

  it("libera quando a reserva chegou, não veio ou foi cancelada", () => {
    for (const status of ["seated", "no_show", "cancelled"] as const) {
      expect(isHoldingTable({ ...r, status }, at)).toBe(false)
    }
  })

  it("mostra até quando a mesa fica livre para outros", () => {
    expect(holdStartsAt(r).getTime()).toBe(at - 120 * 60000)
  })
})
