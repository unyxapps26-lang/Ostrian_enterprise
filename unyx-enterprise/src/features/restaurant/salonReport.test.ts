import { describe, expect, it } from "vitest"

import type { TableOrderItem } from "@/services/tablesApi"

import { buildSalonReport, minutesLabel, type ReportTableOrder } from "./salonReport"

const at = (min: number) => new Date(Date.UTC(2026, 11, 12, 15, min)).toISOString()

function item(partial: Partial<TableOrderItem>): TableOrderItem {
  return {
    id: Math.random().toString(36),
    order_id: "o1",
    product_id: "burger",
    variant_id: null,
    product_name: "Burger",
    quantity: 1,
    unit_price: 30,
    notes: null,
    options: [],
    station: "kitchen",
    status: "delivered",
    added_by_name: null,
    created_at: at(0),
    started_at: null,
    ready_at: null,
    delivered_at: null,
    cancel_reason: null,
    ...partial,
  }
}

function order(partial: Partial<ReportTableOrder>, items: TableOrderItem[]): ReportTableOrder {
  return {
    id: "o1",
    branch_id: "b",
    table_id: null,
    code: 1,
    label: "Mesa 1",
    status: "closed",
    guests: 2,
    customer_name: null,
    opened_by_name: "Ana",
    opened_at: at(0),
    closed_at: at(60),
    sale_id: "s",
    service_fee_pct: 10,
    table_order_items: items,
    ...partial,
  }
}

describe("relatório do salão", () => {
  const orders = [
    // Ana: venda lida (com desconto) de 60.
    order({ id: "o1", sales: { total_amount: "60.00" } }, [
      item({ order_id: "o1", quantity: 2, started_at: at(5), ready_at: at(20) }),
      item({ order_id: "o1", product_id: "refri", product_name: "Refri", unit_price: 6, station: "none" }),
      item({ order_id: "o1", status: "cancelled", unit_price: 30 }),
    ]),
    // Bruno: sem acesso à venda, conta consumo + 10% = 33.
    order({ id: "o2", opened_by_name: "Bruno", guests: 1, closed_at: at(30) }, [
      item({ order_id: "o2", started_at: at(10), ready_at: at(40) }),
    ]),
    order({ id: "o3", status: "cancelled", opened_by_name: "Bruno", closed_at: at(5) }, []),
  ]
  const report = buildSalonReport(orders)

  it("resume comandas, faturamento e permanência", () => {
    expect(report.closed).toBe(2)
    expect(report.cancelledOrders).toBe(1)
    expect(report.revenue).toBe(93)
    expect(report.ticket).toBe(46.5)
    expect(report.perGuest).toBe(31)
    expect(report.stay).toBe(45)
    expect(report.cancelledItems).toBe(1)
    expect(report.cancelledValue).toBe(30)
  })

  it("mede o preparo por estação e marca atrasos", () => {
    expect(report.stations).toEqual([{ station: "kitchen", count: 2, wait: 7.5, prep: 22.5, total: 30, late: 1 }])
  })

  it("agrupa pratos e garçons", () => {
    expect(report.dishes[0]).toMatchObject({ name: "Burger", quantity: 3, revenue: 90, count: 2 })
    expect(report.dishes[1]).toMatchObject({ name: "Refri", quantity: 1, count: 0, total: null })
    expect(report.waiters.map((w) => [w.name, w.orders, w.revenue, w.ticket, w.cancelled])).toEqual([
      ["Ana", 1, 60, 60, 1],
      ["Bruno", 1, 33, 33, 0],
    ])
    expect(report.hours).toEqual([{ hour: new Date(at(0)).getHours(), orders: 2, guests: 3, revenue: 93 }])
  })

  it("formata minutos", () => {
    expect(minutesLabel(null)).toBe("—")
    expect(minutesLabel(12.4)).toBe("12 min")
    expect(minutesLabel(65)).toBe("1h 05min")
  })
})
