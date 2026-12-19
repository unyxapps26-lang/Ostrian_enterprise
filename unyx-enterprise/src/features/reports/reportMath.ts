// Contas e formatos comuns dos relatórios.
import { localDateKey } from "@/features/operational/utils"
import { formatCurrency } from "@/lib/format"

export function money(value: number) {
  return formatCurrency(Number.isFinite(value) ? value : 0)
}

export function percent(part: number, total: number) {
  if (!total) return "—"
  return `${((part / total) * 100).toFixed(1).replace(".", ",")}%`
}

export function hours(minutes: number) {
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes % 60)
  return h ? `${h}h${m ? ` ${m}min` : ""}` : `${m}min`
}

/** Dia local (AAAA-MM-DD) de um horário ISO. */
export function dayOf(iso: string) {
  return localDateKey(new Date(iso))
}

export function minutesBetween(fromIso: string | null | undefined, toIso: string | null | undefined) {
  if (!fromIso || !toIso) return null
  return (new Date(toIso).getTime() - new Date(fromIso).getTime()) / 60_000
}

/** Agrupa e soma: devolve uma linha por chave, na ordem de inserção. */
export function groupRows<T, A>(
  items: T[],
  key: (item: T) => string,
  init: (item: T) => A,
  add: (acc: A, item: T) => void
) {
  const map = new Map<string, A>()
  for (const item of items) {
    const k = key(item)
    let acc = map.get(k)
    if (!acc) {
      acc = init(item)
      map.set(k, acc)
    }
    add(acc, item)
  }
  return Array.from(map.values())
}

/** Valor com 2 casas para o CSV (ponto decimal, lido por qualquer planilha). */
export function csvMoney(value: number) {
  return Number.isFinite(value) ? value.toFixed(2) : ""
}

/** Preenche os dias sem movimento com zero, para o gráfico não pular datas. */
export function fillDays(from: string, to: string, values: Map<string, number>) {
  const out: Array<{ date: string; value: number }> = []
  const cursor = new Date(`${from}T12:00:00`)
  const end = new Date(`${to}T12:00:00`)
  let guard = 0
  while (cursor <= end && guard < 400) {
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}-${String(cursor.getDate()).padStart(2, "0")}`
    out.push({ date: key, value: values.get(key) ?? 0 })
    cursor.setDate(cursor.getDate() + 1)
    guard += 1
  }
  return out
}

/** O PDV grava "Tabela de preço: Nome" nas observações da venda quando usa uma tabela. */
export function priceTableOf(notes: string | null | undefined) {
  const match = /Tabela de preço:\s*([^\n|;]+)/.exec(notes ?? "")
  return match ? match[1].trim() || null : null
}
