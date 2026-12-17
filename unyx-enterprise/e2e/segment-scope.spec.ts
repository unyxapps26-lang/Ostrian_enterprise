import { expect, test } from "@playwright/test"

const userId = "11111111-1111-4111-8111-111111111111"
const organizationId = "22222222-2222-4222-8222-222222222222"

function mockCompany(segment: string) {
  return async ({ page }: { page: import("@playwright/test").Page }) => {
    await page.addInitScript(({ userId }) => {
      const now = Math.floor(Date.now() / 1000)
      const token = `${btoa("{\"alg\":\"HS256\",\"typ\":\"JWT\"}")}.${btoa(JSON.stringify({ sub: userId, aud: "authenticated", role: "authenticated", exp: now + 3600, iat: now, email: "dono@example.test", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: { terms_version: "2026-12-17", privacy_version: "2026-12-17" }, session_id: "test-session" }))}.signature`
      localStorage.setItem("sb-test-auth-token", JSON.stringify({ access_token: token, refresh_token: "test-refresh", token_type: "bearer", expires_in: 3600, expires_at: now + 3600, user: { id: userId, aud: "authenticated", role: "authenticated", email: "dono@example.test", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: { terms_version: "2026-12-17", privacy_version: "2026-12-17" } } }))
      sessionStorage.setItem("unyx-access-mode", "system")
    }, { userId })
    await page.route("https://test.supabase.co/**", async (route) => {
      const path = new URL(route.request().url()).pathname
      if (path.endsWith("/auth/v1/user")) {
        return route.fulfill({ json: { id: userId, aud: "authenticated", role: "authenticated", email: "dono@example.test", app_metadata: {}, user_metadata: { terms_version: "2026-12-17", privacy_version: "2026-12-17" } } })
      }
      if (path.endsWith("/rest/v1/user_profiles")) {
        return route.fulfill({ json: { id: "33333333-3333-4333-8333-333333333333", auth_user_id: userId, organization_id: organizationId, branch_id: null, name: "Dono", email: "dono@example.test", role: "owner", active: true, custom_permissions: null } })
      }
      if (path.endsWith("/rest/v1/organizations")) {
        return route.fulfill({ json: { id: organizationId, name: "Empresa Teste", trade_name: null, document: null, segment, status: "active", plan: "starter", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" } })
      }
      return route.fulfill({ json: [] })
    })
  }
}

test.describe("restaurant company", () => {
  test.beforeEach(mockCompany("restaurant"))

  test("gets the adapted screens, supermarket-only ones stay blocked and the segment is read-only", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 1000 })
    await page.goto("/app/pos/coins")
    await expect(page.getByRole("heading", { name: "Esta tela não faz parte do seu segmento" })).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText("Restaurante", { exact: false }).first()).toBeVisible()
    // As telas adaptadas aparecem; as exclusivas do supermercado, não.
    await page.goto("/app/pos/cash")
    await expect(page.getByRole("heading", { name: "Esta tela não faz parte do seu segmento" })).toHaveCount(0)
    await page.getByRole("button", { name: "Vendas" }).first().click()
    await expect(page.getByRole("menuitem", { name: /Caixa/ }).first()).toBeVisible()
    await expect(page.getByRole("menuitem", { name: /Troca de moedas/ })).toHaveCount(0)
    await expect(page.getByRole("menuitem", { name: /Cartazes/ })).toHaveCount(0)
    await page.keyboard.press("Escape")

    await page.goto("/app/settings")
    const segmentField = page.getByText("Definido no cadastro e não pode ser alterado.", { exact: false })
    await expect(segmentField).toBeVisible({ timeout: 20_000 })
  })
})

test.describe("supermarket company", () => {
  test.beforeEach(mockCompany("supermarket"))

  test("keeps every existing screen", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 1000 })
    await page.goto("/app/pos/coins")
    await expect(page.getByRole("heading", { name: "Troca de moedas" }).first()).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole("heading", { name: "Esta tela não faz parte do seu segmento" })).toHaveCount(0)
  })
})
