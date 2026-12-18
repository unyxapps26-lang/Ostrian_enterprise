import { describe, expect, it } from "vitest"

import { buildPixPayload, crc16, normalizePixKey, pixKeyProblem, pixText } from "./pix"

describe("pix", () => {
  it("gera o mesmo código do exemplo do manual do Banco Central", () => {
    expect(
      buildPixPayload({ key: "123e4567-e12b-12d1-a456-426655440000", name: "Fulano de Tal", city: "BRASILIA" })
    ).toBe("00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D")
  })

  it("inclui o valor e a identificação do pedido, e o CRC confere", () => {
    const code = buildPixPayload({ key: "+5511999990000", name: "Pizzaria São João", city: "São Paulo", amount: 49, txid: "PEDIDO12" })
    expect(code).toContain("540549.00")
    expect(code).toContain("5917Pizzaria Sao Joao")
    expect(code).toContain("6009Sao Paulo")
    expect(code).toContain("0508PEDIDO12")
    expect(code.slice(-4)).toBe(crc16(code.slice(0, -4)))
  })

  it("normaliza as chaves", () => {
    expect(normalizePixKey("cpf", "123.456.789-09")).toBe("12345678909")
    expect(normalizePixKey("phone", "(11) 99999-0000")).toBe("+5511999990000")
    expect(normalizePixKey("phone", "+55 11 99999-0000")).toBe("+5511999990000")
    expect(normalizePixKey("email", " Pix@Loja.com ")).toBe("pix@loja.com")
  })

  it("aponta chave inválida", () => {
    expect(pixKeyProblem("cnpj", "123")).toMatch(/14/)
    expect(pixKeyProblem("email", "loja")).toMatch(/E-mail/)
    expect(pixKeyProblem("cnpj", "12.345.678/0001-90")).toBeNull()
  })

  it("tira acento e símbolo do nome", () => {
    expect(pixText("Açaí & Cia.", 25)).toBe("Acai Cia")
  })
})
