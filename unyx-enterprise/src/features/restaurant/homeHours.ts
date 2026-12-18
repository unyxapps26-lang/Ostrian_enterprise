// Horário de funcionamento do pedido de casa. As mesmas regras estão em public.restaurant_open_now (SQL).
// Sempre no horário de Brasília, seja qual for o fuso do celular do cliente.

export interface HomeHour {
  /** 0 = domingo ... 6 = sábado */
  d: number
  open: string
  close: string
}

export const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"]
export const WEEKDAYS_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number)
  return h * 60 + (m || 0)
}

/** Dia da semana e minuto do dia em Brasília. */
export function brasiliaClock(date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "0"
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"))
  return { day, minute: Number(get("hour")) * 60 + Number(get("minute")) }
}

/** Lista vazia = sem horário definido = aberto. */
export function isOpenAt(hours: HomeHour[] | null | undefined, date: Date) {
  if (!hours || hours.length === 0) return true
  const { day, minute } = brasiliaClock(date)
  const prev = (day + 6) % 7
  return hours.some((h) => {
    const open = toMin(h.open)
    const close = toMin(h.close)
    if (close > open) return h.d === day && minute >= open && minute < close
    return (h.d === day && minute >= open) || (h.d === prev && minute < close)
  })
}

/** "hoje às 18:00", "amanhã às 11:00", "sábado às 18:00" ou null (sem horário cadastrado). */
export function nextOpening(hours: HomeHour[] | null | undefined, date: Date) {
  if (!hours || hours.length === 0) return null
  const { day, minute } = brasiliaClock(date)
  for (let offset = 0; offset < 8; offset++) {
    const d = (day + offset) % 7
    const starts = hours
      .filter((h) => h.d === d)
      .map((h) => h.open)
      .filter((open) => offset > 0 || toMin(open) > minute)
      .sort()
    if (starts.length > 0) {
      const when = offset === 0 ? "hoje" : offset === 1 ? "amanhã" : WEEKDAYS[d].toLowerCase()
      return `${when} às ${starts[0]}`
    }
  }
  return null
}

/** Linhas para mostrar ao cliente: "Seg · 11:00–15:00, 18:00–23:00" (dias sem horário = "Fechado"). */
export function weekLines(hours: HomeHour[]) {
  return WEEKDAYS_SHORT.map((label, d) => {
    const list = hours
      .filter((h) => h.d === d)
      .sort((a, b) => a.open.localeCompare(b.open))
      .map((h) => `${h.open}–${h.close}`)
    return { day: d, label, text: list.length ? list.join(", ") : "Fechado" }
  })
}
