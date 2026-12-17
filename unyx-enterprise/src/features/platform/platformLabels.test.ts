import { describe, expect, it } from "vitest"

import type { Announcement } from "@/services/platformApi"

import {
  announcementState,
  canExtendTrial,
  purgeDate,
  auditActionLabel,
  auditDetailText,
  deltaText,
  fromLocalInput,
  monthLabel,
  percent,
  relativeTime,
  segmentLabel,
  toLocalInput,
  visibleAnnouncements,
} from "./platformLabels"

const now = new Date("2026-12-12T12:00:00Z")

function announcement(partial: Partial<Announcement>): Announcement {
  return {
    id: "a",
    title: "T",
    body: "B",
    level: "info",
    audience: "all",
    starts_at: "2026-12-01T00:00:00Z",
    ends_at: null,
    active: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    ...partial,
  }
}

describe("platformLabels", () => {
  it("formats months and percentages", () => {
    expect(monthLabel("2026-12")).toBe("dez/26")
    expect(monthLabel("2027-01")).toBe("jan/27")
    expect(monthLabel("bad")).toBe("bad")
    expect(percent(1, 4)).toBe("25%")
    expect(percent(3, 0)).toBe("—")
  })

  it("describes the change against the previous period", () => {
    expect(deltaText(0, 0)).toBe("Sem movimento nos dois períodos")
    expect(deltaText(5, 0)).toBe("Antes: 0")
    expect(deltaText(15, 10)).toBe("+50% em relação ao período anterior")
    expect(deltaText(5, 10)).toBe("-50% em relação ao período anterior")
    expect(deltaText(10, 10)).toBe("Igual ao período anterior")
  })

  it("writes relative times", () => {
    expect(relativeTime(null, now)).toBe("—")
    expect(relativeTime("2026-12-12T11:59:40Z", now)).toBe("agora")
    expect(relativeTime("2026-12-12T11:55:00Z", now)).toBe("há 5 min")
    expect(relativeTime("2026-12-12T09:00:00Z", now)).toBe("há 3 h")
    expect(relativeTime("2026-12-11T12:00:00Z", now)).toBe("há 1 dia")
    expect(relativeTime("2026-12-09T12:00:00Z", now)).toBe("há 3 dias")
  })

  it("labels segments, falling back to the raw value", () => {
    expect(segmentLabel(null)).toBe("Não informado")
    expect(segmentLabel("algo_novo")).toBe("algo_novo")
  })

  it("labels audit actions and details", () => {
    expect(auditActionLabel("payment_approved")).toBe("Pagamento aprovado")
    expect(auditActionLabel("admin_some_thing")).toBe("some thing")
    expect(auditDetailText({ action: "admin_trial_extended", details: { days: 7, note: "cliente pediu" } })).toBe(
      "+7 dia(s) · motivo: cliente pediu"
    )
    expect(auditDetailText({ action: "payment_settings_changed", details: { fields: ["pix_key", "x"] } })).toBe("chave PIX")
    expect(auditDetailText({ action: "announcement_insert", details: { title: "Manutenção" } })).toBe("“Manutenção”")
    expect(auditDetailText({ action: "payment_approved", details: null })).toBe("")
    expect(
      auditDetailText({ action: "organization_segment_changed", details: { from: "other", to: "supermarket", note: "teste" } })
    ).toBe("Outro → Supermercado · motivo: teste")
  })

  it("computes the state of an announcement", () => {
    expect(announcementState(announcement({}), now)).toBe("live")
    expect(announcementState(announcement({ active: false }), now)).toBe("paused")
    expect(announcementState(announcement({ starts_at: "2026-12-20T00:00:00Z" }), now)).toBe("scheduled")
    expect(announcementState(announcement({ ends_at: "2026-12-10T00:00:00Z" }), now)).toBe("ended")
  })

  it("hides dismissed announcements except urgent ones", () => {
    const list = [
      announcement({ id: "info" }),
      announcement({ id: "urgent", level: "critical" }),
      announcement({ id: "paused", active: false }),
    ]
    expect(visibleAnnouncements(list, [], now).map((a) => a.id)).toEqual(["info", "urgent"])
    expect(visibleAnnouncements(list, ["info", "urgent"], now).map((a) => a.id)).toEqual(["urgent"])
  })

  it("round-trips datetime-local values", () => {
    expect(toLocalInput(null)).toBe("")
    expect(fromLocalInput("")).toBeNull()
    const iso = "2026-12-12T15:30:00.000Z"
    expect(fromLocalInput(toLocalInput(iso))).toBe(iso)
  })
})

describe("purgeDate", () => {
  it("usa a data do banco, inclusive null (empresa que não será excluída)", () => {
    expect(purgeDate({ delete_at: "2026-12-31T00:00:00.000Z", status: "trial", trial_ends_at: "2026-12-01T00:00:00.000Z" })).toBe(
      "2026-12-31T00:00:00.000Z"
    )
    expect(purgeDate({ delete_at: null, status: "trial", trial_ends_at: "2026-12-01T00:00:00.000Z" })).toBeNull()
  })

  it("sem o campo do banco, estima fim do teste + 14 dias, só para empresa em teste", () => {
    expect(purgeDate({ status: "trial", trial_ends_at: "2026-12-01T00:00:00.000Z" })).toBe("2026-12-15T00:00:00.000Z")
    expect(purgeDate({ status: "active", trial_ends_at: "2026-12-01T00:00:00.000Z" })).toBeNull()
  })
})

describe("canExtendTrial", () => {
  it("só empresa em teste grátis, nunca pagante nem interna", () => {
    expect(canExtendTrial({ status: "trial" })).toBe(true)
    expect(canExtendTrial({ status: "active" })).toBe(false)
    expect(canExtendTrial({ status: "suspended" })).toBe(false)
    expect(canExtendTrial({ status: "trial", internal: true })).toBe(false)
  })
})
