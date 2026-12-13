import { describe, expect, it } from "vitest"

import type { TableOrder, TableOrderItem } from "@/services/tablesApi"

import { buildBillCheckHtml, buildBillReceiptHtml, groupBillItems } from "./billPrint"

const now = "2026-12-13T19:00:00.000Z"
const item = (id: string, over: Partial<TableOrderItem>): TableOrderItem => ({
  id,
  order_id: "o-1",
  product_id: "p",
  variant_id: null,
  product_name: "Batata frita",
  quantity: 1,
  unit_price: 18,
  notes: null,
  options: [],
  station: "kitchen",
  status: "delivered",
  added_by_name: "Ana",
  created_at: now,
  started_at: null,
  ready_at: null,
  delivered_at: null,
  cancel_reason: null,
  ...over,
})

const order = {
  label: "Mesa 04",
  code: 7,
  guests: 2,
  opened_at: now,
  opened_by_name: "Ana",
  customer_name: null,
  service_type: "table",
  pickup_at: null,
  table_order_items: [
    item("i-1", {}),
    item("i-2", { quantity: 2 }),
    item("i-3", { product_name: "X-Burguer", unit_price: 34, options: [{ group: "Ponto", name: "Ao ponto", price: 0 }] }),
    item("i-4", { product_name: "Suco", unit_price: 9, status: "cancelled" }),
  ],
} as Pick<TableOrder, "label" | "code" | "guests" | "opened_at" | "opened_by_name" | "customer_name" | "service_type" | "pickup_at" | "table_order_items">

const totals = { subtotal: 88, feePct: 10, fee: 8.8, discount: 0, total: 96.8, people: 2 }
const store = { name: "Cantina da Ana", document: "12.345.678/0001-90" }

describe("conta do restaurante impressa", () => {
  it("junta pratos iguais e deixa de fora os cancelados", () => {
    const groups = groupBillItems(order.table_order_items.filter((i) => i.status !== "cancelled"))
    expect(groups).toEqual([
      { name: "Batata frita", options: "", quantity: 3, unitPrice: 18 },
      { name: "X-Burguer", options: "Ao ponto", quantity: 1, unitPrice: 34 },
    ])
  })

  it("conferência mostra itens, taxa opcional, total e valor por pessoa", () => {
    const html = buildBillCheckHtml(order, totals, store)
    expect(html).toContain("CONFERÊNCIA DE CONTA")
    expect(html).toContain("Não é documento fiscal")
    expect(html).toContain("Cantina da Ana")
    expect(html).toContain("Mesa 04")
    expect(html).toContain("3x Batata frita")
    expect(html).toContain("3 x R$")
    expect(html).toContain("Taxa de serviço (10%)")
    expect(html).toContain("A taxa de serviço é opcional.")
    expect(html).toContain("Por pessoa (2)")
    expect(html).not.toContain("Suco")
  })

  it("comprovante mostra as formas de pagamento e o troco", () => {
    const html = buildBillReceiptHtml(order, totals, [{ label: "Dinheiro", amount: 100 }], 3.2, store)
    expect(html).toContain("COMPROVANTE DE PAGAMENTO")
    expect(html).toContain("Dinheiro")
    expect(html).toContain("TROCO")
    expect(html).toMatch(/TROCO<\/span><span>R\$\s3,20/)
    expect(html).not.toContain("Por pessoa")
  })
})
