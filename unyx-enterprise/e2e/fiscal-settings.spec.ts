import { expect, test } from "@playwright/test"

// Emissão fiscal com dados fictícios: Configurações > Fiscal (emitente por filial) e dados fiscais do produto.
const userId = "11111111-1111-4111-8111-111111111111"
const organizationId = "22222222-2222-4222-8222-222222222222"
const branchId = "44444444-4444-4444-8444-444444444444"
const now = "2026-12-17T12:00:00Z"

let fiscalSaved: Record<string, unknown> | null = null
let productPosted: Record<string, unknown> | null = null
let fiscalRow: Record<string, unknown> | null = null
let branchMissing: string[] | null = null

function sale(id: string, total: number, time: string, customer: string | null = null) {
  return {
    id, organization_id: organizationId, branch_id: branchId, cash_session_id: null, post_id: null, user_profile_id: null,
    employee_id: null, customer_id: null, customer_name: customer, sale_mode: "supermarket", subtotal: total,
    discount_amount: 0, total_amount: total, status: "completed", sold_at: `${todayLocal()}T${time}:00`, cancelled_at: null,
    manager_authorization: null, notes: null, created_at: now, updated_at: now,
  }
}

function todayLocal() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

test.beforeEach(async ({ page }) => {
  fiscalSaved = null
  productPosted = null
  fiscalRow = null
  branchMissing = null
  await page.addInitScript(({ userId }) => {
    const t = Math.floor(Date.now() / 1000)
    const token = `${btoa("{\"alg\":\"HS256\",\"typ\":\"JWT\"}")}.${btoa(JSON.stringify({ sub: userId, aud: "authenticated", role: "authenticated", exp: t + 3600, iat: t, email: "dono@example.test", session_id: "test-session" }))}.signature`
    localStorage.setItem("sb-test-auth-token", JSON.stringify({ access_token: token, refresh_token: "test-refresh", token_type: "bearer", expires_in: 3600, expires_at: t + 3600, user: { id: userId, aud: "authenticated", role: "authenticated", email: "dono@example.test", app_metadata: {}, user_metadata: { terms_version: "2026-12-11", privacy_version: "2026-12-11" } } }))
    sessionStorage.setItem("unyx-access-mode", "system")
  }, { userId })

  // CEP fictício: o ViaCEP devolve o endereço e o código IBGE.
  await page.route("https://viacep.com.br/**", (route) =>
    route.fulfill({ json: { cep: "01310-100", logradouro: "Avenida Paulista", complemento: "", bairro: "Bela Vista", localidade: "São Paulo", uf: "SP", ibge: "3550308", gia: "", ddd: "11", siafi: "" } })
  )

  await page.route("https://test.supabase.co/**", async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path.endsWith("/auth/v1/user")) {
      return route.fulfill({ json: { id: userId, aud: "authenticated", role: "authenticated", email: "dono@example.test", app_metadata: {}, user_metadata: { terms_version: "2026-12-11", privacy_version: "2026-12-11" } } })
    }
    if (path.endsWith("/rest/v1/user_profiles")) {
      return route.fulfill({ json: { id: "33333333-3333-4333-8333-333333333333", auth_user_id: userId, organization_id: organizationId, branch_id: null, name: "Dono", email: "dono@example.test", role: "owner", active: true, custom_permissions: null } })
    }
    if (path.endsWith("/rest/v1/organizations")) {
      return route.fulfill({ json: { id: organizationId, name: "Mercado Fictício Ltda", trade_name: "Mercado Fictício", document: "11222333000181", segment: "supermarket", status: "active", plan: "starter", created_at: now, updated_at: now } })
    }
    if (path.endsWith("/rest/v1/branches")) {
      return route.fulfill({ json: [{ id: branchId, organization_id: organizationId, name: "Loja Centro", address: null, city: null, state: null, active: true, created_at: now, updated_at: now }] })
    }
    if (path.endsWith("/rest/v1/fiscal_settings")) {
      if (request.method() === "POST") {
        fiscalSaved = request.postDataJSON()
        fiscalRow = { id: "fs-1", created_at: now, updated_at: "2026-12-17T12:05:00Z", ...fiscalSaved }
        return route.fulfill({ json: fiscalRow })
      }
      return route.fulfill({ json: fiscalRow ? [fiscalRow] : [] })
    }
    if (path.endsWith("/rest/v1/rpc/fiscal_branch_status")) {
      const missing = branchMissing ?? (fiscalRow ? ["provedor de emissão"] : ["configuração fiscal da filial"])
      return route.fulfill({ json: [{ configured: missing.length === 0, environment: "homologacao", provider: "enotas", missing }] })
    }
    if (path.endsWith("/rest/v1/sales")) {
      return route.fulfill({ json: [sale("s-1", 25.5, "09:10", "Maria"), sale("s-2", 12, "10:20"), sale("s-3", 8, "11:30")] })
    }
    if (path.endsWith("/rest/v1/fiscal_documents")) {
      return route.fulfill({
        json: [{
          id: "fd-1", organization_id: organizationId, branch_id: branchId, sale_id: "s-1", created_by: null, doc_type: "nfce",
          status: "ready_to_print", operation_mode: "sefaz_authorized", series: "1", number: 150,
          fiscal_key: "LOCAL", access_key: "35261211222333000181650010000001501000001501", environment: "homologacao",
          sefaz_protocol: "135260000000001", sefaz_authorized_at: now, sefaz_rejection_reason: null,
          danfe_url: "https://example.test/danfe.pdf", xml_url: "https://example.test/nota.xml",
          issuer_snapshot: {}, customer_snapshot: { name: "Maria" }, totals_snapshot: {}, notes: null, issued_at: now,
          cancelled_at: null, created_at: now, updated_at: now, sales: { id: "s-1", customer_name: "Maria", total_amount: 25.5, sold_at: now },
        }],
      })
    }
    if (path.endsWith("/rest/v1/sale_items")) {
      return route.fulfill({
        json: [
          { sale_id: "s-2", product_id: "p-cox", product_name: "Coxinha fictícia", products: { ncm: null, icms_code: "102", tax_origin: 0 } },
          { sale_id: "s-2", product_id: "p-ref", product_name: "Refrigerante fictício 2L", products: { ncm: "22021000", icms_code: "102", tax_origin: 0 } },
          { sale_id: "s-3", product_id: "p-ref", product_name: "Refrigerante fictício 2L", products: { ncm: "22021000", icms_code: "102", tax_origin: 0 } },
        ],
      })
    }
    if (path.endsWith("/rest/v1/products")) {
      if (request.method() === "POST") {
        productPosted = request.postDataJSON()
        return route.fulfill({ json: { id: "p-new", organization_id: organizationId, created_at: now, updated_at: now, active: true, ...productPosted } })
      }
      return route.fulfill({ json: [] })
    }
    return route.fulfill({ json: [] })
  })
})

test("owner sets up the branch issuer with fictitious data and the CEP fills the address", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 1100 })
  await page.goto("/app/settings")
  await page.getByRole("button", { name: "Fiscal" }).click({ timeout: 20_000 })

  await expect(page.getByText("Para emitir NFC-e nesta filial falta: configuração fiscal da filial.")).toBeVisible()
  // Emitente vem da empresa.
  await expect(page.getByLabel("CNPJ *")).toHaveValue("11.222.333/0001-81")
  await expect(page.getByLabel("Razão social *")).toHaveValue("Mercado Fictício Ltda")

  await page.getByLabel("Inscrição estadual *").fill("110.042.490.114")
  await page.getByLabel("CEP *").fill("01310100")
  await page.getByRole("button", { name: "Buscar endereço pelo CEP" }).click()
  await expect(page.getByLabel("Logradouro *")).toHaveValue("Avenida Paulista")
  await expect(page.getByLabel("Código IBGE da cidade *")).toHaveValue("3550308")
  await page.getByLabel("Número *").fill("1000")
  await page.getByLabel("ID do CSC *").fill("000001")
  await page.getByLabel("Código CSC (token) *").fill("CSC-FICTICIO-123")
  await page.getByLabel("Próximo número").fill("150")
  await page.getByRole("button", { name: "Salvar configuração fiscal" }).click()

  await expect.poll(() => fiscalSaved).not.toBeNull()
  expect(fiscalSaved).toMatchObject({
    organization_id: organizationId,
    branch_id: branchId,
    cnpj: "11222333000181",
    state_registration: "110.042.490.114",
    legal_name: "Mercado Fictício Ltda",
    tax_regime: "simples",
    postal_code: "01310100",
    street: "Avenida Paulista",
    street_number: "1000",
    district: "Bela Vista",
    city: "São Paulo",
    state: "SP",
    ibge_city_code: "3550308",
    environment: "homologacao",
    nfce_series: 1,
    nfce_next_number: 150,
    csc_id: "000001",
    csc_token: "CSC-FICTICIO-123",
    default_cfop: "5102",
    provider: "none",
  })
  // Depois de salvar, só falta escolher o provedor.
  await expect(page.getByText("Para emitir NFC-e nesta filial falta: provedor de emissão.")).toBeVisible()
  await page.screenshot({ path: "test-results/fiscal-settings.png", fullPage: true })
})

test("product gets NCM, origin and CSOSN in the fiscal block", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 1100 })
  await page.goto("/app/pos/products")
  await page.getByRole("button", { name: "Novo produto" }).click({ timeout: 20_000 })
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("textbox").first().fill("Refrigerante fictício 2L")
  await dialog.locator("label", { hasText: "Preço de venda *" }).getByRole("spinbutton").fill("9.90")

  const fiscal = dialog.locator("details", { hasText: "Dados fiscais (NFC-e)" })
  await expect(fiscal).toContainText("Falta: NCM, origem, CSOSN/CST")
  await fiscal.locator("summary").click()
  await fiscal.getByPlaceholder("8 dígitos").fill("2202.10.00")
  await fiscal.getByLabel("Origem").click()
  await page.getByRole("option", { name: "0 – Nacional" }).click()
  await fiscal.getByLabel("CSOSN / CST ICMS").click()
  await page.getByRole("option", { name: "CSOSN 102 – Simples, sem crédito" }).click()
  await expect(fiscal).toContainText("Completo")
  await page.screenshot({ path: "test-results/product-fiscal.png", fullPage: false })
  await dialog.getByRole("button", { name: "Criar produto" }).click()

  await expect.poll(() => productPosted).not.toBeNull()
  expect(productPosted).toMatchObject({
    name: "Refrigerante fictício 2L",
    price: 9.9,
    ncm: "22021000",
    tax_origin: 0,
    icms_code: "102",
    cest: null,
    icms_rate: null,
  })
})

test("Cupons / NFC-e shows each sale's invoice, flags products without tax data and checks before emitting", async ({ page }) => {
  branchMissing = ["CSC da NFC-e"]
  await page.setViewportSize({ width: 1400, height: 1100 })
  await page.goto("/app/pos/fiscal")

  await expect(page.getByText("Para emitir NFC-e na filial Loja Centro falta: CSC da NFC-e.")).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole("link", { name: "Configurar" })).toHaveAttribute("href", /\/app\/settings\?aba=fiscal$/)
  await expect(page.getByTitle("Notas válidas do dia")).toContainText("1")
  await expect(page.getByTitle("Vendas concluídas ainda sem nota")).toContainText("2")

  // Venda com nota autorizada: sem botão de emitir; nota com DANFE e XML.
  const maria = page.getByRole("row", { name: /Maria.*R\$\s*25,50/ }).first()
  await expect(maria).toContainText("Autorizada")
  await expect(maria.getByRole("button", { name: "Emitir NFC-e" })).toHaveCount(0)
  await expect(page.getByRole("link", { name: "DANFE" })).toHaveAttribute("href", "https://example.test/danfe.pdf")

  // Venda com produto sem NCM.
  const withGap = page.getByRole("row", { name: /R\$\s*12,00/ })
  await expect(withGap).toContainText("1 produto sem dados fiscais")
  await withGap.getByRole("button", { name: "Emitir NFC-e" }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog).toContainText("Configuração da filial incompleta: falta CSC da NFC-e.")
  await expect(dialog).toContainText("Coxinha fictícia")
  await expect(dialog).toContainText("falta NCM")
  await expect(dialog).not.toContainText("Refrigerante fictício 2L")
  await page.screenshot({ path: "test-results/fiscal-documents-check.png" })
  await dialog.getByRole("button", { name: "Entendi" }).click()

  await page.screenshot({ path: "test-results/fiscal-documents.png", fullPage: true })
})

test("with branch and products complete, the check says only the provider connection is missing", async ({ page }) => {
  branchMissing = []
  await page.setViewportSize({ width: 1400, height: 1100 })
  await page.goto("/app/pos/fiscal")
  await expect(page.getByText("Filial Loja Centro configurada para emitir em homologação", { exact: false })).toBeVisible({ timeout: 20_000 })
  const clean = page.getByRole("row", { name: /R\$\s*8,00/ })
  await expect(clean).not.toContainText("sem dados fiscais")
  await clean.getByRole("button", { name: "Emitir NFC-e" }).click()
  await expect(page.getByRole("dialog")).toContainText("Tudo certo com a venda e a filial. O envio pelo provedor ainda não foi ligado no Ostrian.")
})
