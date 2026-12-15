// Datas das reservas no horário do aparelho (o salão e quem anota estão no mesmo fuso).

import type { Reservation } from "@/services/tablesApi"

/** AAAA-MM-DD no horário local, para o campo date. */
export function localDateInput(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}

/** Início e fim (exclusivo) do dia local, em ISO. */
export function dayRange(day: string) {
  const [y, m, d] = day.split("-").map(Number)
  const from = new Date(y, (m || 1) - 1, d || 1)
  const to = new Date(from)
  to.setDate(to.getDate() + 1)
  return { from: from.toISOString(), to: to.toISOString() }
}

/** Dia + horário locais em ISO. */
export function reservationIso(day: string, time: string) {
  const [y, m, d] = day.split("-").map(Number)
  const [h, min] = time.split(":").map(Number)
  return new Date(y, (m || 1) - 1, d || 1, h || 0, min || 0).toISOString()
}

export function timeOf(iso: string) {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
}

/**
 * Próxima reserva de cada mesa: ainda não chegou e é de até 1 h atrás em diante
 * (quem se atrasou continua aparecendo até alguém marcar "Não veio").
 */
export function upcomingByTable(reservations: Reservation[], now = Date.now()) {
  const map = new Map<string, Reservation>()
  for (const r of [...reservations].sort((a, b) => a.reserved_for.localeCompare(b.reserved_for))) {
    if (r.status !== "booked" || !r.table_id) continue
    if (new Date(r.reserved_for).getTime() < now - 60 * 60000) continue
    if (!map.has(r.table_id)) map.set(r.table_id, r)
  }
  return map
}
