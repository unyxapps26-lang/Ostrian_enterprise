import { expect, test } from "@playwright/test"

const releaseApi = "https://api.github.com/repos/unyxapps26-lang/Ostrian_enterprise/releases/latest"

test("the site offers the latest Windows installer and opens sign-up", async ({ page }) => {
  await page.route(releaseApi, (route) =>
    route.fulfill({
      json: {
        tag_name: "v1.0.0",
        published_at: "2026-12-17T12:00:00Z",
        assets: [
          { name: "Ostrian-Enterprise-Setup-1.0.0.exe.blockmap", browser_download_url: "https://example.test/x.blockmap", size: 1 },
          { name: "Ostrian-Enterprise-Setup-1.0.0.exe", browser_download_url: "https://example.test/setup.exe", size: 102_046_793 },
        ],
      },
    })
  )

  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1 })).toContainText("numa tela só")

  const download = page.getByRole("link", { name: "Baixar para Windows" })
  await expect(download).toHaveAttribute("href", "https://example.test/setup.exe")
  await expect(page.getByText(/Versão 1\.0\.0 · 97 MB/)).toBeVisible()

  await page.getByRole("link", { name: "Começar teste grátis" }).first().click()
  await expect(page).toHaveURL(/\/login\?modo=cadastro$/)
  await expect(page.getByRole("tab", { name: "Criar conta" })).toHaveAttribute("aria-selected", "true")
  await expect(page.getByLabel("Confirmar senha", { exact: true })).toBeVisible()
})

test("without a published installer the site explains it instead of a broken button", async ({ page }) => {
  await page.route(releaseApi, (route) => route.fulfill({ status: 404, json: { message: "Not Found" } }))

  await page.goto("/site")
  await expect(page.getByText("Instalador em publicação")).toBeVisible()
  await expect(page.getByRole("link", { name: "Baixar para Windows" })).toHaveCount(0)
})

test("the tour and segment tabs switch what they show", async ({ page }) => {
  await page.route(releaseApi, (route) => route.fulfill({ status: 404, json: {} }))
  await page.goto("/")
  await page.getByRole("tab", { name: "Estoque" }).click()
  await expect(page.getByRole("tabpanel").first()).toContainText("Estoque mínimo com aviso de reposição")
  await page.getByRole("tab", { name: /Restaurante/ }).last().click()
  await expect(page.locator("#segment-panel")).toContainText("Mesas, comandas e conta")
})

test("a computer that already has a store code opens the team login, not the site", async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("unyx-staff-store", "loja1"))
  await page.goto("/")
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByText("Entrada da equipe")).toBeVisible()
})
