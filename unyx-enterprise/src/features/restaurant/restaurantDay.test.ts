import { describe, expect, it } from "vitest"

import type { Reservation, TableOrder, TableOrderItem } from "@/services/tablesApi"

import { buildRestaurantDay, type RestaurantDayInput } from "./restaurantDay"

const NOW = Date.UTC(2026, 11, 17, 22, 0)
const ago = (min: number) => new Date(NOW - min * 60000).toISOString()

function item(partial: Partial<TableOrderItem>): TableOrderItem {
  return {
    id: Math.random().toString(36),
    order_id: "o1",
    product_id: "p",
    variant_id: null,
    product_name: "Burger",
    quantity: 1,
    unit_price: 30,
    notes: null,
    options: [],
    station: "kitchen",
    status: "pending",
    added_by_name: null,
    created_at: ago(5),
    started_at: null,
    ready_at: null,
    delivered_at: null,
    cancel_reason: null,
    ...partial,
  }
}

function order(partial: Partial<TableOrder>, items: TableOrderItem[] = []): TableOrder {
  return {
    id: Math.random().toString(36),
    branch_id: "b",
    table_id: "t1",
    service_type: "table",
    customer_phone: null,
    pickup_at: null,
    code: 1,
    label: "Mesa 1",
    status: "open",
    guests: 2,
    customer_name: null,
    opened_by_name: null,
    opened_at: ago(40),
    closed_at: null,
    sale_id: null,
    service_fee_pct: 10,
    table_order_items: items,
    ...partial,
  }
}

const tables = [1, 2, 3, 4].map((n) => ({ id: `t${n}`, branch_id: "b", label: `Mesa ${n}`, area: null, seats: 4, sort: n }))

function input(partial: Partial<RestaurantDayInput>): RestaurantDayInput {
  return {
    tables,
    openOrders: [],
    closedOrders: [],
    sales: [],
    reservations: [],
    onlineOrders: [],
    calls: [],
    cashOpen: true,
    now: NOW,
    ...partial,
  }
}

describe("buildRestaurantDay", () => {
  it("conta salão, cozinha e vendas do dia", () => {
    const day = buildRestaurantDay(
      input({
        openOrders: [
          order({ table_id: "t1", guests: 3 }, [item({ created_at: ago(30) }), item({ status: "ready", ready_at: ago(2) })]),
          order({ table_id: "t2", guests: 2 }, [item({ status: "preparing", created_at: ago(10) })]),
          order({ table_id: null, service_type: "counter", label: "Balcão" }),
        ],
        sales: [
          { total_amount: 100, status: "completed" },
          { total_amount: "50.5", status: "completed" },
          { total_amount: 80, status: "cancelled" },
        ],
      })
    )
    expect(day.tables).toEqual({ total: 4, occupied: 2, guestsNow: 5 })
    expect(day.orders.counter).toBe(1)
    expect(day.kitchen).toEqual({ queue: 2, ready: 1, late: 1, oldestWait: 30 })
    expect(day.sales.revenue).toBe(150.5)
    expect(day.sales.count).toBe(2)
    expect(day.sales.ticket).toBe(75.25)
  })

  it("avisa prato atrasado, item pronto parado, chamado e caixa fechado", () => {
    const day = buildRestaurantDay(
      input({
        cashOpen: false,
        openOrders: [
          order({ label: "Mesa 1" }, [item({ created_at: ago(40) }), item({ created_at: ago(28) })]),
          order({ label: "Mesa 2", table_id: "t2" }, [item({ status: "ready", ready_at: ago(8) })]),
        ],
        calls: [{ id: "c1", table_id: "t3", table_label: "Mesa 3", kind: "waiter", created_at: ago(2) }],
      })
    )
    const keys = day.alerts.map((alert) => alert.key.split("-")[0])
    expect(keys).toEqual(["late", "cash", "ready", "call"])
    expect(day.alerts[0].title).toContain("2 itens atrasados")
  })

  it("reserva atrasada e próxima reserva", () => {
    const reservation = (id: string, minutesAgo: number): Reservation => ({
      id,
      branch_id: "b",
      table_id: "t1",
      customer_name: id,
      customer_phone: null,
      party_size: 4,
      reserved_for: ago(minutesAgo),
      notes: null,
      status: "booked",
      order_id: null,
    })
    const day = buildRestaurantDay(input({ reservations: [reservation("Ana", 30), reservation("Bia", -60)] }))
    expect(day.reservations.remaining).toBe(2)
    expect(day.reservations.late).toBe(1)
    expect(day.reservations.next?.customer_name).toBe("Bia")
    expect(day.alerts.map((alert) => alert.key)).toEqual(["res-Ana"])
  })

  it("não duplica conta pedida quando a mesa já chamou pelo QR", () => {
    const day = buildRestaurantDay(
      input({
        openOrders: [order({ table_id: "t1", status: "bill_requested" })],
        calls: [{ id: "c1", table_id: "t1", table_label: "Mesa 1", kind: "bill", created_at: ago(1) }],
      })
    )
    expect(day.alerts.map((alert) => alert.key)).toEqual(["call-c1"])
  })
})
