import { expect, test } from "@playwright/test"

const userId = "11111111-1111-4111-8111-111111111111"
const organizationId = "22222222-2222-4222-8222-222222222222"
const clientOrgId = "77777777-7777-4777-8777-777777777777"
const now = new Date().toISOString()
const months = Array.from({ length: 12 }, (_, i) => {
  const date = new Date()
  date.setMonth(date.getMonth() - 11 + i)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
})

const overview = {
  generated_at: now,
  clients_total: 3,
  phases: { active: 1, trial: 2 },
  mrr_cents: 14900,
  signups_7d: 1,
  signups_30d: 2,
  signups_prev_30d: 1,
  revenue_month_cents: 14900,
  revenue_prev_month_cents: 0,
  proofs_waiting: 1,
  payments_pending: 0,
  paid_clients: 1,
  trials_ever: 3,
  trials_ending: [{ id: clientOrgId, name: "Padaria Sol", owner_email: "dono@padaria.test", trial_ends_at: now, days_left: 2 }],
  attention: [],
  recent_signups: [
    { id: clientOrgId, name: "Padaria Sol", owner_email: "dono@padaria.test", segment: "bakery", created_at: now, phase: "trial" },
  ],
}

const announcements = [
  {
    id: "88888888-8888-4888-8888-888888888888",
    title: "Manutenção programada",
    body: "O app fica fora do ar domingo às 2h.",
    level: "warning",
    audience: "all",
    starts_at: "2026-01-01T00:00:00Z",
    ends_at: null,
    active: true,
    created_at: now,
    updated_at: now,
  },
]

test.describe("platform administration", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(({ userId }) => {
      const now = Math.floor(Date.now() / 1000)
      const token = `${btoa("{\"alg\":\"HS256\",\"typ\":\"JWT\"}")}.${btoa(JSON.stringify({ sub: userId, aud: "authenticated", role: "authenticated", exp: now + 3600, iat: now, email: "admin@example.test", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: { terms_version: "2026-12-17", privacy_version: "2026-12-17" }, session_id: "test-session" }))}.signature`
      localStorage.setItem("sb-test-auth-token", JSON.stringify({ access_token: token, refresh_token: "test-refresh", token_type: "bearer", expires_in: 3600, expires_at: now + 3600, user: { id: userId, aud: "authenticated", role: "authenticated", email: "admin@example.test", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: { terms_version: "2026-12-17", privacy_version: "2026-12-17" } } }))
      sessionStorage.setItem("unyx-access-mode", "system")
    }, { userId })
  })

  test("shows the overview, switches tabs by URL and publishes an announcement", async ({ page }) => {
    const writes: Array<{ method: string; body: unknown }> = []
    await page.route("https://test.supabase.co/**", async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      const path = url.pathname
      if (path.endsWith("/auth/v1/user")) {
        return route.fulfill({ json: { id: userId, aud: "authenticated", role: "authenticated", email: "admin@example.test", app_metadata: {}, user_metadata: { terms_version: "2026-12-17", privacy_version: "2026-12-17" } } })
      }
      if (path.endsWith("/rest/v1/user_profiles")) {
        return route.fulfill({ json: { id: "33333333-3333-4333-8333-333333333333", auth_user_id: userId, organization_id: organizationId, branch_id: null, name: "Equipe Ostrian", email: "admin@example.test", role: "owner", active: true, custom_permissions: null } })
      }
      if (path.endsWith("/rpc/is_platform_admin")) return route.fulfill({ json: true })
      if (path.endsWith("/rpc/admin_platform_overview")) return route.fulfill({ json: overview })
      if (path.endsWith("/rpc/admin_platform_reports")) {
        return route.fulfill({
          json: {
            generated_at: now,
            clients_total: 3,
            months: months.map((month, i) => ({ month, signups: i === 11 ? 2 : 0, conversions: i === 11 ? 1 : 0, deletions: 0 })),
            phases: { active: 1, trial: 2 },
            plans: { essencial: 1 },
            segments: { bakery: 2, restaurant: 1 },
            funnel: { trials_ever: 3, in_trial: 2, converted: 1, expired: 0 },
            module_usage: [
              { label: "PDV e vendas", organizations: 2 },
              { label: "Clientes", organizations: 1 },
            ],
          },
        })
      }
      if (path.endsWith("/rest/v1/platform_announcements")) {
        if (request.method() !== "GET") {
          writes.push({ method: request.method(), body: request.postDataJSON() })
          return route.fulfill({ status: 201, json: [] })
        }
        return route.fulfill({ json: announcements })
      }
      return route.fulfill({ json: [] })
    })

    await page.setViewportSize({ width: 1400, height: 1000 })
    await page.goto("/app/platform")
    await expect(page.getByRole("heading", { name: "Admin da plataforma" })).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText("Receita mensal (MRR)")).toBeVisible()
    await expect(page.getByText("R$ 149,00").first()).toBeVisible()
    await expect(page.getByRole("link", { name: "Conferir agora" })).toBeVisible()
    await expect(page.getByText("Padaria Sol").first()).toBeVisible()

    // O comunicado no ar aparece na faixa do topo e pode ser dispensado.
    await expect(page.getByRole("status").filter({ hasText: "Manutenção programada" })).toBeVisible()

    const sections = page.getByRole("navigation", { name: "Seções da administração" })
    await sections.getByRole("button", { name: "Relatórios" }).click()
    await expect(page).toHaveURL(/\/app\/platform\/relatorios$/)
    await expect(page.getByText("Módulos mais usados")).toBeVisible()
    await expect(page.getByText("PDV e vendas")).toBeVisible()

    await sections.getByRole("button", { name: "Comunicados" }).click()
    await expect(page).toHaveURL(/\/app\/platform\/comunicados$/)
    await expect(page.getByText("O app fica fora do ar domingo às 2h.").first()).toBeVisible()
    await page.getByRole("button", { name: "Novo comunicado" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.getByRole("button", { name: "Salvar" }).click()
    await expect(dialog.getByText("Informe o título.")).toBeVisible()
    await dialog.getByLabel("Título").fill("Novidade no PDV")
    await dialog.getByLabel("Mensagem").fill("Agora com troco automático.")
    await dialog.getByRole("button", { name: "Salvar" }).click()
    await expect.poll(() => writes.length).toBe(1)
    expect(writes[0]).toMatchObject({ method: "POST", body: { title: "Novidade no PDV", body: "Agora com troco automático.", level: "info", audience: "all", active: true } })

    // Endereço inválido volta para a visão geral.
    await page.goto("/app/platform/nao-existe")
    await expect(page).toHaveURL(/\/app\/platform$/)
  })

  test("a regular client cannot open the administration", async ({ page }) => {
    await page.route("https://test.supabase.co/**", async (route) => {
      const path = new URL(route.request().url()).pathname
      if (path.endsWith("/auth/v1/user")) {
        return route.fulfill({ json: { id: userId, aud: "authenticated", role: "authenticated", email: "admin@example.test", app_metadata: {}, user_metadata: { terms_version: "2026-12-17", privacy_version: "2026-12-17" } } })
      }
      if (path.endsWith("/rest/v1/user_profiles")) {
        return route.fulfill({ json: { id: "33333333-3333-4333-8333-333333333333", auth_user_id: userId, organization_id: organizationId, branch_id: null, name: "Cliente", email: "admin@example.test", role: "owner", active: true, custom_permissions: null } })
      }
      if (path.endsWith("/rpc/is_platform_admin")) return route.fulfill({ json: false })
      return route.fulfill({ json: [] })
    })
    await page.goto("/app/platform/financeiro")
    await expect(page.getByText("Esta área é exclusiva da equipe Ostrian.")).toBeVisible({ timeout: 20_000 })
  })
})
