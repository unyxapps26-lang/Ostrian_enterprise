import { describe, expect, it } from "vitest"

import { buildRetailDashboard, dashboardRange, delta } from "./retailDashboardMath"
import type { DashboardInput } from "./retailDashboardMath"

const at = (day: string, hour = 12) => new Date(`${day}T${String(hour).padStart(2, "0")}:00:00`).toISOString()

function sale(id: string, day: string, total: number, extra: Record<string, unknown> = {}) {
  return {
    id,
    status: "completed",
    sold_at: at(day),
    total_amount: total,
    discount_amount: 0,
    sale_channel: "retail",
    user_profile_id: "u1",
    user_profiles: { name: "Ana" },
    customer_id: null,
    sale_items: [{ id: `${id}-i`, product_id: "p1", variant_id: null, product_name: "Camiseta", quantity: 2, total_amount: total, unit_cost: 10 }],
    sale_payments: [{ method: "pix", amount: total, change_amount: 0, status: "confirmed" }],
    ...extra,
  }
}

function input(overrides: Partial<DashboardInput> = {}): DashboardInput {
  return {
    range: dashboardRange("7d", "2026-12-18"),
    today: "2026-12-18",
    sales: [],
    products: [
      { id: "p1", name: "Camiseta", active: true, track_inventory: true, stock_quantity: 3, min_stock_quantity: 0, price: 50, cost_price: 10, branch_id: null },
      { id: "p2", name: "Boné", active: true, track_inventory: true, stock_quantity: 0, min_stock_quantity: 5, price: 40, cost_price: 15, branch_id: null },
      { id: "p3", name: "Cinto", active: true, track_inventory: true, stock_quantity: 8, min_stock_quantity: 0, price: 60, cost_price: 20, branch_id: null },
    ] as never,
    variants: [],
    openReceivables: [],
    payables: [],
    quotes: [],
    purchaseOrders: [],
    returns: [],
    goals: [],
    branchId: null,
    ...overrides,
  }
}

describe("dashboardRange", () => {
  it("compares 7 days with the 7 days before and loads 30 days for the stock turnover", () => {
    const r = dashboardRange("7d", "2026-12-18")
    expect([r.from, r.prevFrom, r.prevTo]).toEqual(["2026-12-12", "2026-12-05", "2026-12-11"])
    expect(r.loadFrom).toBe("2026-11-19")
  })

  it("compares this month with the same days of last month, clamped to its last day", () => {
    const r = dashboardRange("month", "2026-03-31")
    expect([r.from, r.prevFrom, r.prevTo]).toEqual(["2026-03-01", "2026-02-01", "2026-02-28"])
  })

  it("today compares with yesterday", () => {
    const r = dashboardRange("today", "2026-01-01")
    expect([r.from, r.prevFrom]).toEqual(["2026-01-01", "2025-12-31"])
  })
})

describe("buildRetailDashboard", () => {
  it("sums the period, the previous period, margin and the wholesale share", () => {
    const d = buildRetailDashboard(input({
      sales: [
        sale("a", "2026-12-18", 100),
        sale("b", "2026-12-15", 300, { sale_channel: "wholesale" }),
        sale("old", "2026-12-08", 200),
        sale("x", "2026-12-17", 999, { status: "cancelled" }),
      ] as never,
    }))
    expect(d.totals.revenue).toBe(400)
    expect(d.totals.count).toBe(2)
    expect(d.previous.revenue).toBe(200)
    expect(delta(d.totals.revenue, d.previous.revenue)).toBe(100)
    expect(d.totals.wholesale).toBe(300)
    expect(d.profit).toBe(400 - 40)
    expect(d.series).toHaveLength(7)
    expect(d.channels.find((c) => c.channel === "wholesale")?.revenue).toBe(300)
  })

  it("puts the unpaid part of a sale under crediário", () => {
    const d = buildRetailDashboard(input({
      sales: [sale("a", "2026-12-18", 500, { sale_payments: [{ method: "cash", amount: 250, change_amount: 50, status: "confirmed" }] })] as never,
    }))
    expect(d.payments).toEqual([
      { method: "credit", label: "A prazo (crediário)", amount: 300 },
      { method: "cash", label: "Dinheiro", amount: 200 },
    ])
  })

  it("finds zeroed, ending and stuck products from the last 30 days of sales", () => {
    const d = buildRetailDashboard(input({
      sales: [sale("a", "2026-12-01", 100, {
        sale_items: [
          { product_id: "p1", quantity: 30, total_amount: 100 },
          { product_id: "p2", quantity: 6, total_amount: 60 },
        ],
      })] as never,
    }))
    expect(d.stock.zeroed.map((r) => r.name)).toEqual(["Boné"])
    expect(d.stock.ending.map((r) => r.name)).toEqual(["Camiseta"])
    expect(d.stock.ending[0].coverDays).toBe(3)
    expect(d.stock.stuck.map((r) => r.name)).toEqual(["Cinto"])
    expect(d.attention.map((a) => a.key)).toEqual(expect.arrayContaining(["zero", "ending"]))
  })

  it("reads overdue receivables, the order funnel and late purchases", () => {
    const d = buildRetailDashboard(input({
      openReceivables: [
        { id: "r1", customer_id: "c1", amount: 100, paid_amount: 40, due_date: "2026-12-10", status: "open", customers: { name: "Boutique" } },
        { id: "r2", customer_id: "c1", amount: 80, paid_amount: 0, due_date: "2026-12-20", status: "open" },
      ] as never,
      quotes: [
        { id: "q1", order_status: "awaiting_credit", total_amount: 500, status: "sent", created_at: at("2026-12-17"), branch_id: null },
        { id: "q2", order_status: "checked", total_amount: 300, status: "sent", created_at: at("2026-12-16"), branch_id: null },
        { id: "q3", order_status: null, total_amount: 120, status: "draft", valid_until: "2026-12-30", created_at: at("2026-12-18"), branch_id: null },
        { id: "q4", order_status: "picking", total_amount: 1, status: "sent", created_at: at("2026-12-16"), branch_id: "other" },
      ] as never,
      purchaseOrders: [
        { id: "po1", status: "sent", expected_date: "2026-12-15", total_amount: 200, purchase_order_items: [{ quantity: 10, received_quantity: 4, unit_cost: 5 }] },
        { id: "po2", status: "draft", total_amount: 50 },
      ] as never,
      branchId: "main",
    }))
    expect(d.finance.receivableOverdue).toBe(60)
    expect(d.finance.receivableSoon).toBe(80)
    expect(d.finance.debtors[0]).toMatchObject({ name: "Boutique", amount: 60 })
    expect(d.orders.openCount).toBe(2)
    expect(d.orders.openValue).toBe(800)
    expect(d.orders.quotesOpen).toBe(1)
    expect(d.purchases.late).toHaveLength(1)
    expect(d.purchases.openValue).toBe(30)
    expect(d.purchases.drafts).toBe(1)
    expect(d.attention.map((a) => a.key)).toEqual(expect.arrayContaining(["rec", "credit", "bill", "po"]))
  })

  it("tracks the month goal per seller", () => {
    const d = buildRetailDashboard(input({
      range: dashboardRange("today", "2026-12-18"),
      sales: [sale("a", "2026-12-18", 100), sale("b", "2026-12-02", 900)] as never,
      goals: [{ id: "g", profile_id: "u1", month: "2026-12-01", target_amount: 2000 }],
    }))
    expect(d.sellers[0]).toMatchObject({ name: "Ana", revenue: 100, month: 1000, goal: 2000 })
    expect(d.monthGoal).toBe(2000)
    expect(d.monthRevenue).toBe(1000)
  })
})
