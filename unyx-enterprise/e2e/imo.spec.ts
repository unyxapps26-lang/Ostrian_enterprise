import { expect, test, type Route } from "@playwright/test"

const userId = "11111111-1111-4111-8111-111111111111"
const organizationId = "22222222-2222-4222-8222-222222222222"
const branchId = "44444444-4444-4444-8444-444444444444"
const assessmentId = "55555555-5555-4555-8555-555555555555"
const now = new Date().toISOString()

const requirement = (code: string, title: string, extra: Record<string, unknown> = {}) => ({
  id: `req-${code}`,
  code,
  dimension: "conformidade",
  area: "Controles indispensáveis",
  title,
  description: null,
  priority: "indispensable",
  applicability: "mandatory",
  critical: true,
  app_route: "/app/checklists",
  sort: code === "SUP-I-01" ? 10 : 20,
  ...extra,
})

const items = [
  { id: "item-1", assessment_id: assessmentId, branch_id: branchId, requirement_id: "req-SUP-I-01", applicability: "mandatory", status: null, notes: null, responsible: null, verified_on: null, evidence_paths: [], updated_at: now, requirement: requirement("SUP-I-01", "Procedimentos de higiene e conservação") },
  { id: "item-2", assessment_id: assessmentId, branch_id: branchId, requirement_id: "req-SUP-I-06", applicability: "mandatory", status: "partial", notes: null, responsible: null, verified_on: null, evidence_paths: [], updated_at: now, requirement: requirement("SUP-I-06", "Procedimento para recolhimento de produtos") },
]

const summary = {
  total: 2, applicable: 2, not_applicable: 0, evaluated: 1, pending: 1, structural_score: 25, classification: "critical",
  by_priority: { indispensable: { score: 25, evaluated: 1 } }, by_dimension: { conformidade: { score: 25, applicable: 2, evaluated: 1 } },
  by_status: { partial: 1 },
  critical: [
    { requirement_id: "req-SUP-I-01", code: "SUP-I-01", title: "Procedimentos de higiene e conservação", area: "x", status: null, score: null },
    { requirement_id: "req-SUP-I-06", code: "SUP-I-06", title: "Procedimento para recolhimento de produtos", area: "x", status: "partial", score: 25 },
  ],
}

const assessment = {
  id: assessmentId, organization_id: organizationId, branch_id: branchId, matrix_id: "m1", kind: "diagnostic",
  title: "Diagnóstico de dezembro", status: "in_progress", structural_score: null, classification: null, critical_count: null,
  summary: null, started_at: now, completed_at: null, matrix: { title: "Supermercado — operação", version: 1 },
}

const action = {
  id: "act-1", organization_id: organizationId, branch_id: branchId, assessment_id: assessmentId, requirement_id: "req-SUP-I-06",
  problem: "Sem procedimento de recolhimento", action: "Escrever e treinar o procedimento", priority: "critical", risk: null,
  responsible: "Ana", due_date: "2026-12-30", status: "awaiting_verification", cancel_reason: null,
  completion_evidence: "Procedimento no mural", result_notes: null, effective: null, verified_at: null, created_at: now,
  requirement: { code: "SUP-I-06", title: "Procedimento para recolhimento de produtos" },
}

test.describe("IMO — maturidade operacional", () => {
  const writes: Array<{ table: string; method: string; body: unknown }> = []

  test.beforeEach(async ({ page }) => {
    writes.length = 0
    await page.addInitScript(({ userId }) => {
      const now = Math.floor(Date.now() / 1000)
      const token = `${btoa("{\"alg\":\"HS256\",\"typ\":\"JWT\"}")}.${btoa(JSON.stringify({ sub: userId, aud: "authenticated", role: "authenticated", exp: now + 3600, iat: now, email: "dono@example.test", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: { terms_version: "2026-12-17", privacy_version: "2026-12-17" }, session_id: "test-session" }))}.signature`
      localStorage.setItem("sb-test-auth-token", JSON.stringify({ access_token: token, refresh_token: "test-refresh", token_type: "bearer", expires_in: 3600, expires_at: now + 3600, user: { id: userId, aud: "authenticated", role: "authenticated", email: "dono@example.test", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: { terms_version: "2026-12-17", privacy_version: "2026-12-17" } } }))
      sessionStorage.setItem("unyx-access-mode", "system")
    }, { userId })

    await page.route("https://test.supabase.co/**", async (route: Route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      const single = (request.headers()["accept"] ?? "").includes("vnd.pgrst.object")
      const reply = (rows: unknown[]) => route.fulfill({ json: single ? (rows[0] ?? null) : rows })
      if (path.endsWith("/auth/v1/user")) {
        return route.fulfill({ json: { id: userId, aud: "authenticated", role: "authenticated", email: "dono@example.test", app_metadata: {}, user_metadata: { terms_version: "2026-12-17", privacy_version: "2026-12-17" } } })
      }
      if (path.endsWith("/rest/v1/user_profiles")) {
        return route.fulfill({ json: { id: "33333333-3333-4333-8333-333333333333", auth_user_id: userId, organization_id: organizationId, branch_id: null, name: "Dono", email: "dono@example.test", role: "owner", active: true, custom_permissions: null } })
      }
      if (path.endsWith("/rest/v1/organizations")) {
        return reply([{ id: organizationId, name: "Mercado Teste", trade_name: null, document: null, segment: "supermarket", status: "active", plan: "starter", created_at: now, updated_at: now }])
      }
      if (path.endsWith("/rest/v1/branches")) return reply([{ id: branchId, organization_id: organizationId, name: "Loja Centro", active: true }])
      if (path.endsWith("/rpc/imo_assessment_summary")) return route.fulfill({ json: summary })
      if (request.method() === "PATCH" || request.method() === "POST") {
        const table = path.split("/").pop() ?? ""
        if (table.startsWith("imo_")) {
          writes.push({ table, method: request.method(), body: request.postDataJSON() })
          return route.fulfill({ status: 204, body: "" })
        }
      }
      if (path.endsWith("/rest/v1/imo_assessments")) return reply([assessment])
      if (path.endsWith("/rest/v1/imo_assessment_items")) return reply(items)
      if (path.endsWith("/rest/v1/imo_actions")) return reply([action])
      return route.fulfill({ json: [] })
    })
    await page.setViewportSize({ width: 1400, height: 1000 })
  })

  test("answers a requirement and keeps critical items visible", async ({ page }) => {
    await page.goto(`/app/imo/avaliacoes/${assessmentId}`)
    await expect(page.getByText("Diagnóstico de dezembro")).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText("Pendências críticas").first()).toBeVisible()
    await expect(page.getByText("Responda os 1 requisito(s) pendentes para concluir.")).toBeVisible()
    await expect(page.getByRole("button", { name: "Concluir avaliação" })).toHaveCount(0)

    await page.getByRole("combobox", { name: "Situação de SUP-I-01" }).click()
    await page.getByRole("option", { name: "Implementado e comprovado (75)" }).click()
    await expect.poll(() => writes.length).toBe(1)
    expect(writes[0]).toMatchObject({ table: "imo_assessment_items", method: "PATCH", body: { status: "proven" } })

    // Criar ação a partir do requisito já vem com o problema e prioridade crítica.
    await page.getByRole("button", { name: /SUP-I-06/ }).click()
    await page.getByRole("button", { name: "Criar ação" }).click()
    const dialog = page.getByRole("dialog")
    await expect(dialog.getByLabel("Problema identificado")).toHaveValue(/SUP-I-06/)
    await dialog.getByLabel("Ação necessária").fill("Escrever o procedimento")
    await dialog.getByLabel("Responsável").fill("Ana")
    await dialog.getByRole("textbox", { name: /Prazo/ }).fill("30/12/2026")
    await dialog.getByRole("button", { name: "Salvar ação" }).click()
    await expect.poll(() => writes.length).toBe(2)
    expect(writes[1]).toMatchObject({ table: "imo_actions", method: "POST", body: { priority: "critical", branch_id: branchId, requirement_id: "req-SUP-I-06" } })
  })

  test("verifies an action before closing it", async ({ page }) => {
    await page.goto("/app/imo/acoes")
    await page.getByRole("button", { name: /Aguardando verificação/ }).first().click()
    await expect(page.getByText("Sem procedimento de recolhimento")).toBeVisible({ timeout: 20_000 })
    await page.getByRole("button", { name: "Verificar resultado" }).click()
    await page.getByRole("button", { name: "Resolveu: concluir" }).click()
    await expect.poll(() => writes.length).toBe(1)
    expect(writes[0]).toMatchObject({ table: "imo_actions", method: "PATCH", body: { effective: true, status: "done" } })
  })
})
