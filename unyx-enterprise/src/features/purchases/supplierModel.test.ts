import { describe, expect, it } from "vitest"

import type { PurchaseOrder } from "@/services/erpApi"
import type { SupplierEvaluation } from "@/services/suppliersApi"

import { emptySupplierForm, financeToForm, formToInput, purchaseIndicators, summarizeEvaluations } from "./supplierModel"

const others = [{ id: "a", name: "Frigorífico Boi Bom", document: "11.222.333/0001-81" }]

describe("formToInput", () => {
  it("exige nome e valida o CNPJ", () => {
    const form = { ...emptySupplierForm(), document: "11.222.333/0001-00" }
    const result = formToInput(form, null, [], null)
    expect(result.data).toBeNull()
    expect(result.errors.name).toBeTruthy()
    expect(result.errors.document).toBeTruthy()
  })

  it("acusa CNPJ e nome repetidos, mas não o próprio cadastro", () => {
    const form = { ...emptySupplierForm(), name: "frigorífico boi bom", document: "11222333000181" }
    const dup = formToInput(form, null, others, null)
    expect(dup.errors.document).toContain("Frigorífico Boi Bom")
    expect(dup.errors.name).toBeTruthy()
    expect(formToInput(form, null, others, "a").errors).toEqual({})
  })

  it("pede motivo ao bloquear e limpa o motivo ao reativar", () => {
    const blocked = { ...emptySupplierForm(), name: "Hortifruti", status: "blocked" as const }
    expect(formToInput(blocked, null, [], null).errors.status_reason).toBeTruthy()
    const active = { ...emptySupplierForm(), name: "Hortifruti", status_reason: "velho" }
    const ok = formToInput(active, null, [], null)
    expect(ok.data?.status_reason).toBeNull()
    expect(ok.data?.country).toBe("Brasil")
  })

  it("converte números com vírgula e valida o financeiro", () => {
    const form = { ...emptySupplierForm(), name: "Bebidas", min_order: "1.500,50", payment_days: "28" }
    const finance = { ...financeToForm(null), credit_limit: "abc", pix_key: "x@y.com" }
    const bad = formToInput(form, finance, [], null)
    expect(bad.errors.credit_limit).toBeTruthy()
    expect(bad.errors.pix_key_type).toBeTruthy()
    const good = formToInput(form, { ...finance, credit_limit: "10.000", pix_key_type: "email" }, [], null)
    expect(good.data?.min_order).toBe(1500.5)
    expect(good.data?.payment_days).toBe(28)
    expect(good.finance?.credit_limit).toBe(10000)
  })
})

describe("indicadores", () => {
  it("soma compras sem os cancelados", () => {
    const order = (status: PurchaseOrder["status"], total: number, created_at: string) =>
      ({ status, total_amount: total, created_at }) as PurchaseOrder
    const r = purchaseIndicators([order("received", 100, "2026-12-01"), order("partial", 50, "2026-12-10"), order("cancelled", 999, "2026-12-15")])
    expect(r).toMatchObject({ orders: 2, cancelled: 1, partial: 1, total: 150, average: 75, lastOrder: "2026-12-10", firstOrder: "2026-12-01" })
  })

  it("média das avaliações ignora as ocorrências", () => {
    const ev = (kind: SupplierEvaluation["kind"], n: number | null) =>
      ({ kind, quality: n, punctuality: n, price: n, service: n }) as SupplierEvaluation
    const s = summarizeEvaluations([ev("evaluation", 5), ev("evaluation", 3), ev("occurrence", null)])
    expect(s).toMatchObject({ count: 2, occurrences: 1, overall: 4 })
    expect(summarizeEvaluations([]).overall).toBeNull()
  })
})
