import AxeBuilder from "@axe-core/playwright"
import { expect, test } from "@playwright/test"
import { pagesPrefix } from "./pagesBase"

const userId = "11111111-1111-4111-8111-111111111111"
const organizationId = "22222222-2222-4222-8222-222222222222"
const production = process.env.PLAYWRIGHT_PRODUCTION === "true"

// O app não traz modelos prontos (os antigos tinham marca de terceiros); os testes servem um modelo
// próprio com o mesmo nome no lugar da biblioteca pública.
const testTemplateSvg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1100">' +
  '<rect width="800" height="1100" fill="#ffffff"/>' +
  '<rect width="800" height="220" fill="#d62828"/>' +
  '<rect y="900" width="800" height="200" fill="#f7b801"/>' +
  "</svg>"

async function serveTestTemplateLibrary(page: import("@playwright/test").Page) {
  await page.route("**/templates/cartazes/manifest.json", (route) =>
    route.fulfill({ json: { templates: [{ file: "aproveite-agora.svg", name: "Aproveite Agora" }] } })
  )
  await page.route("**/templates/cartazes/aproveite-agora.svg", (route) =>
    route.fulfill({ body: testTemplateSvg, contentType: "image/svg+xml" })
  )
}

test.describe("authenticated poster editor", () => {
test.beforeEach(async ({ page }) => {
  await page.addInitScript(({ userId }) => {
    const now = Math.floor(Date.now() / 1000)
    const token = `${btoa("{\"alg\":\"HS256\",\"typ\":\"JWT\"}")}.${btoa(JSON.stringify({ sub: userId, aud: "authenticated", role: "authenticated", exp: now + 3600, iat: now, email: "poster@example.test", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: { terms_version: "2026-12-11", privacy_version: "2026-12-11" }, session_id: "test-session" }))}.signature`
    localStorage.setItem("sb-test-auth-token", JSON.stringify({ access_token: token, refresh_token: "test-refresh", token_type: "bearer", expires_in: 3600, expires_at: now + 3600, user: { id: userId, aud: "authenticated", role: "authenticated", email: "poster@example.test", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: { terms_version: "2026-12-11", privacy_version: "2026-12-11" } } }))
    sessionStorage.setItem("unyx-access-mode", "system")
  }, { userId })

  await serveTestTemplateLibrary(page)
  await page.route("https://test.supabase.co/**", async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith("/auth/v1/user")) {
      await route.fulfill({ json: { id: userId, aud: "authenticated", role: "authenticated", email: "poster@example.test", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: { terms_version: "2026-12-11", privacy_version: "2026-12-11" } } })
      return
    }
    if (url.pathname.endsWith("/rest/v1/user_profiles")) {
      await route.fulfill({ json: { id: "33333333-3333-4333-8333-333333333333", auth_user_id: userId, organization_id: organizationId, branch_id: null, name: "Poster Tester", email: "poster@example.test", role: "owner", active: true, custom_permissions: null } })
      return
    }
    if (url.pathname.endsWith("/rest/v1/poster_editor_workspaces")) {
      if (route.request().method() === "GET") await route.fulfill({ json: null })
      else await route.fulfill({ status: 201, json: [] })
      return
    }
    await route.fulfill({ json: [] })
  })

  await page.goto(`${production ? pagesPrefix : ""}/app/pos/posters`)
  await expect(page.getByRole("heading", { name: "Editor de cartazes" })).toBeVisible()
})

test("imports template, edits text, saves locally and in cloud, exports vector PDF", async ({ page }) => {
  const cloudSave = page.waitForRequest((request) =>
    request.url().includes("/rest/v1/poster_editor_workspaces") && request.method() === "POST"
  )
  await page.locator("#poster-template-upload").setInputFiles({
    name: "modelo.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1100"><rect width="800" height="1100" fill="#ffffff"/></svg>'),
  })

  await page.getByPlaceholder("Nome do produto").fill("TESTE VETORIAL")
  await page.getByRole("button", { name: "Camadas" }).click()
  await page.getByRole("button", { name: "Salvar versão" }).click()
  await expect(page.getByText("Versões salvas")).toBeVisible()
  await expect(page.getByText("Sincronização automática ativa")).toBeVisible()
  await cloudSave

  await page.getByRole("button", { name: "Exportar" }).click()
  const downloadPromise = page.waitForEvent("download")
  await page.getByRole("menuitem", { name: "PDF para impressão" }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Gerar PDF" }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/\.pdf$/)
})

test("builds several posters in a queue and exports one PDF with one page each", async ({ page }) => {
  await page.locator("aside button", { hasText: "Aproveite Agora" }).first().click()
  await page.getByRole("button", { name: /^Fila/ }).click()
  const products = ["ARROZ", "FEIJAO", "CAFE"]
  for (const product of products) {
    await page.getByRole("button", { name: "Texto", exact: true }).click()
    await page.getByPlaceholder("Nome do produto").fill(product)
    await page.getByRole("button", { name: /^Fila/ }).click()
    await page.getByRole("button", { name: "Adicionar cartaz atual à fila" }).click()
  }
  await expect(page.getByRole("button", { name: "Exportar PDF da fila (3 páginas)" })).toBeVisible()

  // Edita o segundo item e salva a alteração na fila.
  await page.getByRole("button", { name: "Editar cartaz 2" }).click()
  await expect(page.getByPlaceholder("Nome do produto")).toHaveValue("FEIJAO")
  await page.getByPlaceholder("Nome do produto").fill("FEIJAO PRETO")
  await page.getByRole("button", { name: /^Fila/ }).click()
  await page.getByRole("button", { name: "Salvar alterações na fila" }).click()
  await expect(page.getByRole("complementary").getByText("FEIJAO PRETO", { exact: true })).toBeVisible()

  const downloadPromise = page.waitForEvent("download")
  await page.getByRole("button", { name: "Exportar PDF da fila (3 páginas)" }).click()
  await expect(page.getByRole("dialog").getByRole("radio", { name: "Fila (3)" })).toHaveAttribute("aria-checked", "true")
  await page.getByRole("dialog").getByRole("button", { name: "Gerar PDF" }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe("cartazes_3_paginas.pdf")
  const path = await download.path()
  const { readFileSync } = await import("node:fs")
  const pdf = readFileSync(path).toString("latin1")
  expect((pdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length).toBe(3)
})

test("prints 4 A6 posters on one A4 sheet with crop marks", async ({ page }) => {
  await page.locator("aside button", { hasText: "Aproveite Agora" }).first().click()
  await page.getByRole("button", { name: "Exportar" }).click()
  await page.getByRole("menuitem", { name: "PDF para impressão" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("combobox", { name: "Tamanho do cartaz" }).click()
  await page.getByRole("option", { name: /^A6/ }).click()
  await dialog.getByRole("combobox", { name: "Folha da impressora" }).click()
  await page.getByRole("option", { name: "Folha A4 · 4 por folha" }).click()
  await expect(dialog.getByRole("status")).toContainText("4 cartazes A6 em 1 folha A4")

  const downloadPromise = page.waitForEvent("download")
  await dialog.getByRole("button", { name: "Gerar PDF" }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/_A6\.pdf$/)
  // Para conferir o PDF à mão: POSTER_PDF_OUT=caminho/arquivo.pdf
  if (process.env.POSTER_PDF_OUT) await download.saveAs(process.env.POSTER_PDF_OUT)
  const { readFileSync } = await import("node:fs")
  const pdf = readFileSync(await download.path()).toString("latin1")
  expect((pdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length).toBe(1)
  // Folha A4 em pé: 595,28 x 841,89 pt.
  expect(pdf).toMatch(/\/MediaBox \[0 0 595\.2\d+ 841\.8\d+\]/)
  await expect(page.getByRole("dialog")).toHaveCount(0)
})

test("shows the Complemento text on the poster and keeps it when the product changes", async ({ page }) => {
  await page.locator("aside button", { hasText: "Aproveite Agora" }).first().click()
  await page.getByPlaceholder("Ex: LEVE 3 PAGUE 2").fill("LEVE 3 PAGUE 2")
  await expect(page.locator("svg text", { hasText: "LEVE 3 PAGUE 2" })).toHaveCount(1)
  await page.getByPlaceholder("Nome do produto").fill("CERVEJA")
  await expect(page.getByPlaceholder("Ex: LEVE 3 PAGUE 2")).toHaveValue("LEVE 3 PAGUE 2")
  // Para conferir à mão: POSTER_SHOT=caminho/imagem.png
  if (process.env.POSTER_SHOT) {
    await page.setViewportSize({ width: 1280, height: 1500 })
    await page.screenshot({ path: process.env.POSTER_SHOT })
  }
})

test("shows DE / POR above the price only when the old price is filled, with optional strike", async ({ page }) => {
  await page.locator("aside button", { hasText: "Aproveite Agora" }).first().click()
  const canvas = page.locator("svg[aria-label='Área de edição do cartaz']")
  await expect(canvas.locator("text", { hasText: "POR" })).toHaveCount(0)
  await page.getByPlaceholder("Ex: 12,00").fill("29,9")
  await expect(canvas.locator("text", { hasText: "DE R$ 29,90" })).toHaveCount(1)
  await expect(canvas.locator("text", { hasText: /^POR$/ })).toHaveCount(1)
  const strikes = canvas.locator("line[stroke-linecap='round']")
  await expect(strikes).toHaveCount(1)
  await page.getByLabel("Riscar o preço DE").uncheck()
  await expect(strikes).toHaveCount(0)
})

test("creates one queued poster per spreadsheet row", async ({ page }) => {
  // Os templates da biblioteca carregam em segundo plano: a importação precisa de um template.
  await expect(page.getByText("Aproveite Agora").first()).toBeVisible({ timeout: 20_000 })
  await page.getByRole("button", { name: /^Fila/ }).click()
  const csv = ["Produto;Descrição;Preço;Unidade", "ARROZ;PACOTE 5KG;24,99;UNID", "FEIJAO;PACOTE 1KG;8,49;UNID", ";sem produto;1,00;"].join("\n")
  await page.getByLabel("Arquivo da planilha de cartazes").setInputFiles({
    name: "cartazes.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv, "utf-8"),
  })
  await expect(page.getByRole("button", { name: "Exportar PDF da fila (2 páginas)" })).toBeVisible({ timeout: 20_000 })
  await page.getByRole("button", { name: "Editar cartaz 2" }).click()
  await expect(page.getByPlaceholder("Nome do produto")).toHaveValue("FEIJAO")
  await expect(page.getByPlaceholder("Ex: 24", { exact: true })).toHaveValue("8")
  await expect(page.getByPlaceholder("Ex: 99")).toHaveValue("49")
})

test("fills the poster and the queue from the product catalog", async ({ page }) => {
  const product = (id: string, name: string, price: number, barcode: string) => ({
    id, organization_id: organizationId, branch_id: null, category_id: null, name, description: null, barcode,
    sku: null, category: null, brand: "Camil", product_kind: "standard", size_label: "5kg", dosage: null, unit: "un",
    price, cost_price: null, stock_quantity: 0, min_stock_quantity: 0, track_inventory: false,
    allow_fractional_quantity: false, perishable: false, prescription_required: false, controlled_substance: false,
    preparation_time_minutes: null, active: true, created_at: "2026-11-30T00:00:00Z", updated_at: "2026-11-30T00:00:00Z",
  })
  await page.route("https://test.supabase.co/rest/v1/products**", (route) =>
    route.fulfill({
      json: [product("p1", "Arroz tipo 1", 24.9, "7890000000011"), product("p2", "Arroz integral", 9.5, "7890000000028")],
    })
  )
  // O cadastro é buscado ao abrir a tela: recarrega para usar os produtos deste teste.
  await page.reload()
  await expect(page.getByText("Aproveite Agora").first()).toBeVisible({ timeout: 20_000 })

  await page.getByLabel("Buscar produto no cadastro").fill("arroz tipo")
  await page.getByRole("button", { name: /Arroz tipo 1/ }).click()
  await expect(page.getByPlaceholder("Nome do produto")).toHaveValue("ARROZ TIPO 1")
  await expect(page.getByPlaceholder("Ex: PACOTE 5KG")).toHaveValue("CAMIL 5KG")
  await expect(page.getByPlaceholder("Ex: 24", { exact: true })).toHaveValue("24")
  await expect(page.getByPlaceholder("Ex: 99")).toHaveValue("90")

  await page.getByRole("button", { name: /^Fila/ }).click()
  await page.getByLabel("Buscar produto no cadastro").fill("arroz")
  await page.getByRole("button", { name: /Arroz tipo 1/ }).click()
  await page.getByRole("button", { name: /Arroz integral/ }).click()
  await page.getByRole("button", { name: "Adicionar 2 à fila" }).click()
  await expect(page.getByRole("button", { name: "Exportar PDF da fila (2 páginas)" })).toBeVisible()
  await page.getByRole("button", { name: "Editar cartaz 2" }).click()
  await expect(page.getByPlaceholder("Nome do produto")).toHaveValue("ARROZ INTEGRAL")
  await expect(page.getByPlaceholder("Ex: 99")).toHaveValue("50")
})

test("shows the branch templates and lets the owner share and remove them", async ({ page }) => {
  const branchId = "44444444-4444-4444-8444-444444444444"
  const sharedRow = {
    id: "55555555-5555-4555-8555-555555555555",
    organization_id: organizationId,
    branch_id: branchId,
    name: "Cartaz da filial",
    image_path: `${organizationId}/branches/${branchId}/abc.svg`,
    width: 800,
    height: 1100,
    layout: {},
    created_by: null,
    created_at: "2026-11-30T00:00:00Z",
    updated_at: "2026-11-30T00:00:00Z",
  }
  const writes: string[] = []
  await page.route("https://test.supabase.co/rest/v1/branches**", (route) =>
    route.fulfill({ json: [{ id: branchId, organization_id: organizationId, name: "Loja Centro", active: true }] })
  )
  await page.route("https://test.supabase.co/rest/v1/poster_shared_templates**", async (route) => {
    const method = route.request().method()
    if (method === "GET" || method === "HEAD") {
      await route.fulfill({ json: [sharedRow], headers: { "content-range": "0-0/1" } })
      return
    }
    writes.push(method)
    await route.fulfill({ status: method === "POST" ? 201 : 204, json: method === "POST" ? { ...sharedRow, id: "66666666-6666-4666-8666-666666666666" } : [] })
  })
  await page.route("https://test.supabase.co/storage/v1/object/**", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1100"><rect width="800" height="1100" fill="#fde047"/></svg>',
      })
      return
    }
    writes.push(`storage:${route.request().method()}`)
    await route.fulfill({ json: { Key: "ok" } })
  })
  await page.reload()

  await expect(page.locator("aside button", { hasText: "Cartaz da filial" })).toBeVisible({ timeout: 20_000 })
  await page.locator("aside button", { hasText: "Cartaz da filial" }).click()
  await expect(page.getByText("Cartaz da filial").first()).toBeVisible()

  // Compartilhar um template da biblioteca com a filial.
  await page.getByRole("button", { name: "Mostrar templates" }).click()
  await page.getByRole("button", { name: "Ações do template Aproveite Agora" }).first().click()
  await page.getByRole("menuitem", { name: "Compartilhar com a filial" }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Compartilhar" }).click()
  await expect(page.getByText(/agora aparece para a Loja Centro/)).toBeVisible()
  expect(writes).toContain("storage:POST")
  expect(writes).toContain("POST")

  // Excluir o da filial.
  await page.getByRole("button", { name: "Ações do template Cartaz da filial" }).click()
  await page.getByRole("menuitem", { name: "Excluir da filial" }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Excluir da filial" }).click()
  await expect(page.getByText("Template excluído da filial.")).toBeVisible()
  expect(writes).toContain("DELETE")
})

for (const scenario of [
  { name: "keeps browser changes that never reached an older cloud copy", markerAt: "2026-11-30T12:00:00Z", cloudAt: "2026-11-30T10:00:00Z", expected: "DO NAVEGADOR" },
  { name: "uses a cloud copy saved after the pending browser change", markerAt: "2026-11-30T10:00:00Z", cloudAt: "2026-11-30T12:00:00Z", expected: "DA NUVEM" },
]) {
  test(scenario.name, async ({ page }) => {
    const workspace = (produto: string) => ({
      fields: { produto, descricao: "", preco_reais: "9", preco_centavos: "99", unidade: "UNID", validade: "", observacao: "" },
      stylesByTemplate: {},
      customElementsByTemplate: {},
      layerOrderByTemplate: {},
      documentSettings: {},
      activeTemplateId: null,
      uploadedTemplates: [],
      queue: [],
    })
    await page.addInitScript(
      ({ userId, draft, markerAt }) => {
        localStorage.setItem(`unyx-poster-editor-draft-v2:${userId}`, JSON.stringify(draft))
        localStorage.setItem(`unyx-poster-editor-sync-v1:${userId}`, JSON.stringify({ pending: true, at: markerAt }))
      },
      { userId, draft: workspace("DO NAVEGADOR"), markerAt: scenario.markerAt }
    )
    await page.route("https://test.supabase.co/rest/v1/poster_editor_workspaces**", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({ json: { workspace: workspace("DA NUVEM"), updated_at: scenario.cloudAt } })
      } else {
        await route.fulfill({ status: 201, json: [] })
      }
    })
    await page.reload()
    await expect(page.getByText("Aproveite Agora").first()).toBeVisible({ timeout: 20_000 })
    await expect(page.getByPlaceholder("Nome do produto")).toHaveValue(scenario.expected)
  })
}

test("navigates the queue with previous and next arrows keeping edits", async ({ page }) => {
  // Os templates da biblioteca carregam em segundo plano: a importação precisa de um template.
  await expect(page.getByText("Aproveite Agora").first()).toBeVisible({ timeout: 20_000 })
  await page.getByRole("button", { name: /^Fila/ }).click()
  const csv = ["Produto;Descrição;Preço;Unidade", "ARROZ;PACOTE 5KG;24,99;UNID", "FEIJAO;PACOTE 1KG;8,49;UNID", "MILHO;LATA;3,99;UNID"].join("\n")
  await page.getByLabel("Arquivo da planilha de cartazes").setInputFiles({
    name: "cartazes.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv, "utf-8"),
  })
  await page.getByRole("button", { name: "Próximo cartaz da fila" }).click()
  await expect(page.getByText("Cartaz 1 de 3 · ARROZ")).toBeVisible()
  await page.getByPlaceholder("Nome do produto").fill("ARROZ INTEGRAL")
  await page.getByRole("button", { name: "Próximo cartaz da fila" }).click()
  await expect(page.getByText("Cartaz 2 de 3 · FEIJAO")).toBeVisible()
  await page.getByRole("button", { name: "Cartaz anterior da fila" }).click()
  await expect(page.getByText("Cartaz 1 de 3 · ARROZ INTEGRAL")).toBeVisible()
  await page.getByRole("button", { name: "Cartaz anterior da fila" }).click()
  await expect(page.getByText("Cartaz 3 de 3 · MILHO")).toBeVisible()

  await page.getByRole("button", { name: /^Fila/ }).click()
  await page.getByRole("button", { name: /Limpar fila inteira \(3\)/ }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Limpar fila" }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(page.getByRole("button", { name: /Limpar fila inteira/ })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Próximo cartaz da fila" })).toHaveCount(0)
})

test("keeps editor text readable in light and dark application themes", async ({ page }) => {
  for (const theme of ["light", "dark"]) {
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value
      document.documentElement.classList.toggle("dark", value === "dark")
    }, theme)
    const results = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze()
    expect(results.violations, `Contrast violations in ${theme} theme`).toEqual([])
  }
})
})

test("production bundle renders the public site and login without runtime errors", async ({ page }) => {
  test.skip(!production, "Runs only against the deployed base path bundle.")
  const runtimeErrors: string[] = []
  page.on("pageerror", (error) => runtimeErrors.push(error.message))
  await page.goto(`${pagesPrefix}/`)
  await expect(page.getByRole("heading", { level: 1 })).toContainText("numa tela só")
  await page.goto(`${pagesPrefix}/login`)
  await expect(page.getByRole("tab", { name: "Entrar" })).toBeVisible()
  expect(runtimeErrors).toEqual([])
})
