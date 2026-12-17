import { describe, expect, it } from "vitest"

import type { Product } from "@/types/domain"

import { emptyFiscalForm, fiscalFormFrom, fiscalFormToInput, fiscalGaps } from "./productFiscal"

describe("productFiscal", () => {
  it("não envia campos fiscais quando nada foi preenchido (funciona antes do SQL)", () => {
    expect(fiscalFormToInput(emptyFiscalForm(), null)).toEqual({})
  })

  it("envia os campos preenchidos e converte a alíquota com vírgula", () => {
    const input = fiscalFormToInput({ ...emptyFiscalForm(), ncm: "22021000", tax_origin: "0", icms_code: "102", icms_rate: "18,5" })
    expect(input).toMatchObject({ ncm: "22021000", tax_origin: 0, icms_code: "102", icms_rate: 18.5, cest: null })
  })

  it("limpa os campos quando o produto tinha dados e o formulário foi esvaziado", () => {
    const previous = { ncm: "22021000", cest: null, cfop: null, tax_origin: 0, icms_code: "102", icms_rate: null, pis_cofins_cst: null } as Product
    expect(fiscalFormToInput(emptyFiscalForm(), previous)).toMatchObject({ ncm: null, tax_origin: null, icms_code: null })
    expect(fiscalFormFrom(previous).ncm).toBe("22021000")
  })

  it("recusa alíquota fora de 0 a 100", () => {
    expect(() => fiscalFormToInput({ ...emptyFiscalForm(), icms_rate: "120" })).toThrow()
  })

  it("aponta o que falta para a NFC-e", () => {
    expect(fiscalGaps({ ncm: null, icms_code: "102", tax_origin: null })).toEqual(["NCM", "origem"])
    expect(fiscalGaps({ ncm: "22021000", icms_code: "102", tax_origin: 0 })).toEqual([])
  })
})
