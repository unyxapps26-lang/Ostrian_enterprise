// Pix "copia e cola" (BR Code estático do Banco Central) com o valor do pedido. Regras puras, sem tela.
// Não passa por nenhuma empresa de pagamento: o dinheiro cai direto na chave da loja, e a loja confere.

export type PixKeyType = "cpf" | "cnpj" | "phone" | "email" | "random"

export const PIX_KEY_TYPES: Array<{ value: PixKeyType; label: string; placeholder: string }> = [
  { value: "cnpj", label: "CNPJ", placeholder: "00.000.000/0000-00" },
  { value: "cpf", label: "CPF", placeholder: "000.000.000-00" },
  { value: "phone", label: "Celular", placeholder: "(11) 99999-0000" },
  { value: "email", label: "E-mail", placeholder: "pix@sualoja.com.br" },
  { value: "random", label: "Chave aleatória", placeholder: "123e4567-e89b-12d3-a456-426614174000" },
]

const digits = (value: string) => value.replace(/\D/g, "")

/** Chave no formato que o Pix espera (CPF/CNPJ só números, celular com +55, e-mail e aleatória em minúsculas). */
export function normalizePixKey(type: PixKeyType, value: string) {
  const v = value.trim()
  if (type === "cpf" || type === "cnpj") return digits(v)
  if (type === "phone") {
    const d = digits(v)
    if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return `+${d}`
    return `+55${d}`
  }
  return v.toLowerCase()
}

/** O que está errado na chave, ou null. */
export function pixKeyProblem(type: PixKeyType, value: string) {
  const key = normalizePixKey(type, value)
  if (!value.trim()) return "Informe a chave Pix."
  if (type === "cpf" && key.length !== 11) return "CPF tem 11 números."
  if (type === "cnpj" && key.length !== 14) return "CNPJ tem 14 números."
  if (type === "phone" && !/^\+55\d{10,11}$/.test(key)) return "Celular com DDD (ex.: 11 99999-0000)."
  if (type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(key)) return "E-mail inválido."
  if (type === "random" && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(key)) return "Chave aleatória inválida."
  return null
}

/** Nome e cidade do recebedor: sem acento e sem símbolos (exigência do BR Code). */
export function pixText(value: string, max: number) {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim()
}

const field = (id: string, value: string) => `${id}${String(value.length).padStart(2, "0")}${value}`

/** CRC16-CCITT (0xFFFF, polinômio 0x1021), o mesmo do padrão EMV. */
export function crc16(payload: string) {
  let crc = 0xffff
  for (const byte of new TextEncoder().encode(payload)) {
    crc ^= byte << 8
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, "0")
}

/**
 * Código "copia e cola" (o mesmo texto vira o QR Code).
 * key já normalizada; amount em reais (sem valor = o cliente digita); txid = identificação do pedido.
 */
export function buildPixPayload(input: { key: string; name: string; city: string; amount?: number | null; txid?: string | null }) {
  const txid = (input.txid ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***"
  const account = field("00", "br.gov.bcb.pix") + field("01", input.key)
  const amount = input.amount != null && input.amount > 0 ? field("54", input.amount.toFixed(2)) : ""
  const body =
    field("00", "01") +
    field("26", account) +
    field("52", "0000") +
    field("53", "986") +
    amount +
    field("58", "BR") +
    field("59", pixText(input.name, 25) || "LOJA") +
    field("60", pixText(input.city, 15) || "BRASIL") +
    field("62", field("05", txid)) +
    "6304"
  return body + crc16(body)
}
