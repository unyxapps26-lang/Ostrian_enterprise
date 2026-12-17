import { expect, test } from "@playwright/test"

const userId = "11111111-1111-4111-8111-111111111111"
const authUser = {
  id: userId,
  aud: "authenticated",
  role: "authenticated",
  email: "dono@example.test",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: { terms_version: "2026-12-17", privacy_version: "2026-12-17" },
}

test("forgot password sends the reset link pointing to the new-password page", async ({ page }) => {
  let recover: { body: Record<string, unknown>; redirect: string | null } | null = null
  await page.route("https://test.supabase.co/**", async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith("/auth/v1/recover")) {
      recover = { body: route.request().postDataJSON(), redirect: url.searchParams.get("redirect_to") }
      return route.fulfill({ json: {} })
    }
    return route.fulfill({ json: [] })
  })
  await page.goto("/login")
  await page.getByRole("button", { name: "Esqueci minha senha" }).click()
  await expect(page.getByText("Recuperar senha").first()).toBeVisible()
  await expect(page.getByLabel("Senha", { exact: true })).toHaveCount(0)
  await page.getByLabel("Email").fill("dono@example.test")
  await page.getByRole("button", { name: "Enviar link" }).click()

  await expect.poll(() => recover).not.toBeNull()
  expect(recover!.body).toMatchObject({ email: "dono@example.test" })
  expect(recover!.redirect).toMatch(/\/redefinir-senha$/)
  await expect(page.getByText(/Confira também a caixa de spam/)).toBeVisible()
})

test("the recovery link opens the new-password page even with a session", async ({ page }) => {
  await page.addInitScript(({ authUser }) => {
    const now = Math.floor(Date.now() / 1000)
    const token = `${btoa("{\"alg\":\"HS256\",\"typ\":\"JWT\"}")}.${btoa(JSON.stringify({ sub: authUser.id, aud: "authenticated", role: "authenticated", exp: now + 3600, iat: now, email: authUser.email, session_id: "test-session" }))}.signature`
    localStorage.setItem("sb-test-auth-token", JSON.stringify({ access_token: token, refresh_token: "test-refresh", token_type: "bearer", expires_in: 3600, expires_at: now + 3600, user: authUser }))
    // O que o lib/supabase.ts marca ao ver type=recovery na URL do link.
    sessionStorage.setItem("unyx-password-recovery", "1")
  }, { authUser })

  let updated: Record<string, unknown> | null = null
  let signedOutOthers = false
  await page.route("https://test.supabase.co/**", async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith("/auth/v1/user")) {
      if (route.request().method() === "PUT") updated = route.request().postDataJSON()
      return route.fulfill({ json: authUser })
    }
    if (url.pathname.endsWith("/auth/v1/logout")) {
      signedOutOthers = url.searchParams.get("scope") === "others"
      return route.fulfill({ status: 204, body: "" })
    }
    return route.fulfill({ json: [] })
  })

  await page.goto("/app")
  await expect(page).toHaveURL(/\/redefinir-senha$/)
  await expect(page.getByText("Conta: dono@example.test")).toBeVisible()
  await page.getByLabel("Nova senha", { exact: true }).fill("novaSenha123")
  await page.getByLabel("Confirmar nova senha").fill("outraSenha1")
  await page.getByRole("button", { name: "Salvar nova senha" }).click()
  await expect(page.getByText("As senhas não conferem.")).toBeVisible()

  await page.getByLabel("Confirmar nova senha").fill("novaSenha123")
  await page.getByRole("button", { name: "Salvar nova senha" }).click()
  await expect.poll(() => updated).toMatchObject({ password: "novaSenha123" })
  await expect.poll(() => signedOutOthers).toBe(true)
  await expect(page).not.toHaveURL(/redefinir-senha/)
})

test("an expired recovery link explains what to do", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("unyx-password-recovery", "1"))
  await page.route("https://test.supabase.co/**", (route) => route.fulfill({ json: [] }))
  await page.goto("/redefinir-senha")
  await expect(page.getByText(/O link expirou ou já foi usado/)).toBeVisible()
  await page.getByRole("link", { name: "Voltar para o login" }).click()
  await expect(page).toHaveURL(/\/login$/)
})
