// O desconto da venda fica guardado como texto: "5" (R$) ou "10%" (percentual).
export function isPercentDiscount(value: string) {
  return value.trim().endsWith("%")
}

export function cartDiscountAmount(value: string, base: number) {
  const raw = value.trim()
  if (!raw) return 0
  const number = Math.max(0, Number(raw.replace("%", "").replace(",", ".")) || 0)
  const amount = isPercentDiscount(raw) ? (base * Math.min(number, 100)) / 100 : number
  return Math.round(Math.min(amount, Math.max(0, base)) * 100) / 100
}
