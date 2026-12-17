import { describe, expect, it } from "vitest"

import { fiscalPreflight, isRealInvoice, nfceState } from "./fiscalDocsModel"

describe("fiscalDocsModel", () => {
  it("separa nota de verdade de documento local", () => {
    expect(isRealInvoice({ doc_type: "nfce" })).toBe(true)
    expect(isRealInvoice({ doc_type: "internal_coupon" })).toBe(false)
    expect(isRealInvoice({ doc_type: "nfce_draft" })).toBe(false)
  })

  it("lê a situação da NFC-e", () => {
    expect(nfceState({ status: "ready_to_print", operation_mode: "sefaz_authorized" })).toBe("authorized")
    expect(nfceState({ status: "draft", operation_mode: "sefaz_rejected" })).toBe("rejected")
    expect(nfceState({ status: "draft", operation_mode: "sefaz_pending" })).toBe("pending")
    expect(nfceState({ status: "cancelled", operation_mode: "sefaz_authorized" })).toBe("cancelled")
  })

  it("lista o que impede emitir: filial, produtos e provedor", () => {
    const check = fiscalPreflight({
      branchMissing: ["CSC da NFC-e"],
      branchInstalled: true,
      products: [{ name: "Coxinha", missing: ["NCM"] }],
      hasInvoice: false,
      connectorReady: false,
    })
    expect(check.blockers).toEqual([
      "Configuração da filial incompleta: falta CSC da NFC-e.",
      "1 produto da venda está sem dados fiscais.",
      "O envio pelo provedor ainda não foi ligado no Ostrian.",
    ])
  })

  it("com tudo certo, só falta ligar o provedor", () => {
    const check = fiscalPreflight({ branchMissing: [], branchInstalled: true, products: [], hasInvoice: false, connectorReady: false })
    expect(check.blockers).toEqual(["Tudo certo com a venda e a filial. O envio pelo provedor ainda não foi ligado no Ostrian."])
    expect(fiscalPreflight({ branchMissing: [], branchInstalled: true, products: [], hasInvoice: false, connectorReady: true }).blockers).toEqual([])
  })
})
