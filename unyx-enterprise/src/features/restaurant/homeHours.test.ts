import { describe, expect, it } from "vitest"

import { isOpenAt, nextOpening, weekLines, type HomeHour } from "./homeHours"

// Datas em UTC; Brasília = UTC-3. 2026-12-18 é sexta-feira.
const at = (iso: string) => new Date(iso)
const dinner: HomeHour[] = [
  { d: 5, open: "18:00", close: "23:00" },
  { d: 6, open: "18:00", close: "02:00" },
]

describe("homeHours", () => {
  it("sem horário cadastrado fica sempre aberto", () => {
    expect(isOpenAt([], at("2026-12-18T12:00:00Z"))).toBe(true)
    expect(nextOpening([], at("2026-12-18T12:00:00Z"))).toBeNull()
  })

  it("respeita o horário de Brasília", () => {
    expect(isOpenAt(dinner, at("2026-12-18T21:30:00Z"))).toBe(true) // sexta 18:30
    expect(isOpenAt(dinner, at("2026-12-18T20:59:00Z"))).toBe(false) // sexta 17:59
    expect(isOpenAt(dinner, at("2026-12-19T02:00:00Z"))).toBe(false) // sexta 23:00 (fechou)
  })

  it("horário que passa da meia-noite vale na madrugada do dia seguinte", () => {
    expect(isOpenAt(dinner, at("2026-12-20T04:30:00Z"))).toBe(true) // domingo 01:30, turno de sábado
    expect(isOpenAt(dinner, at("2026-12-20T05:30:00Z"))).toBe(false) // domingo 02:30
  })

  it("diz quando abre", () => {
    expect(nextOpening(dinner, at("2026-12-18T15:00:00Z"))).toBe("hoje às 18:00") // sexta 12:00
    expect(nextOpening(dinner, at("2026-12-19T02:30:00Z"))).toBe("amanhã às 18:00") // sexta 23:30 → sábado
    expect(nextOpening(dinner, at("2026-12-20T15:00:00Z"))).toBe("sexta às 18:00") // domingo
  })

  it("monta a semana para o cliente", () => {
    const lines = weekLines(dinner)
    expect(lines[5]).toEqual({ day: 5, label: "Sex", text: "18:00–23:00" })
    expect(lines[0].text).toBe("Fechado")
  })
})
