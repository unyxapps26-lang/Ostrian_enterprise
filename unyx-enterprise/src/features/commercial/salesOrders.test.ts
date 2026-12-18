import { describe, expect, it } from "vitest"

import { canCancel, canInvoice, isOrderOpen, packBreakdown, reservedByProduct } from "./salesOrders"

const item = (product_id: string | null, quantity: number) => ({
  id: `${product_id}-${quantity}`,
  quote_id: "q",
  product_id,
  product_name: "x",
  quantity,
  unit_price: 1,
  total_amount: quantity,
})

describe("etapas do pedido", () => {
  it("fatura só liberado, em separação ou conferido", () => {
    expect(canInvoice("approved")).toBe(true)
    expect(canInvoice("picking")).toBe(true)
    expect(canInvoice("checked")).toBe(true)
    expect(canInvoice("awaiting_credit")).toBe(false)
    expect(canInvoice("invoiced")).toBe(false)
    expect(canInvoice(null)).toBe(false)
  })

  it("cancela só antes de faturar", () => {
    expect(canCancel("awaiting_credit")).toBe(true)
    expect(canCancel("checked")).toBe(true)
    expect(canCancel("invoiced")).toBe(false)
    expect(canCancel("cancelled")).toBe(false)
    expect(isOrderOpen("delivered")).toBe(false)
  })
})

describe("reservedByProduct", () => {
  it("soma os pedidos abertos e ignora faturados, cancelados, orçamentos e o próprio pedido", () => {
    const orders = [
      { id: "a", order_status: "approved" as const, quote_items: [item("p1", 10), item(null, 3)] },
      { id: "b", order_status: "picking" as const, quote_items: [item("p1", 5), item("p2", 2)] },
      { id: "c", order_status: "invoiced" as const, quote_items: [item("p1", 100)] },
      { id: "d", order_status: "cancelled" as const, quote_items: [item("p1", 100)] },
      { id: "e", order_status: null, quote_items: [item("p1", 100)] },
    ]
    const all = reservedByProduct(orders)
    expect(all.get("p1")).toBe(15)
    expect(all.get("p2")).toBe(2)
    expect(reservedByProduct(orders, "a").get("p1")).toBe(5)
  })
})

describe("packBreakdown", () => {
  const packs = [
    { name: "Caixa", units: 12, active: true },
    { name: "Fardo", units: 48, active: true },
    { name: "Inativa", units: 6, active: false },
  ]
  it("quebra na maior embalagem que cabe", () => {
    expect(packBreakdown(30, "un", packs)).toBe("2 Caixa + 6 un")
    expect(packBreakdown(60, "un", packs)).toBe("1 Fardo + 1 Caixa")
  })
  it("sem embalagem que caiba devolve null", () => {
    expect(packBreakdown(5, "un", packs)).toBeNull()
    expect(packBreakdown(30, "un", [])).toBeNull()
  })
})
