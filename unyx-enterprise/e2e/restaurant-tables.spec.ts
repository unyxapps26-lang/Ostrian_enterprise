import { expect, test, type Page } from "@playwright/test"

const userId = "11111111-1111-4111-8111-111111111111"
const organizationId = "22222222-2222-4222-8222-222222222222"
const branchId = "44444444-4444-4444-8444-444444444444"
const now = new Date().toISOString()

function product(id: string, name: string, extra: Record<string, unknown>) {
  return {
    id, organization_id: organizationId, branch_id: null, category_id: null, name, description: null, barcode: null,
    sku: null, category: null, brand: null, product_kind: "food", size_label: null, dosage: null, unit: "un", price: 0,
    cost_price: null, stock_quantity: 0, min_stock_quantity: 0, track_inventory: false, allow_fractional_quantity: false,
    perishable: false, prescription_required: false, controlled_substance: false, preparation_time_minutes: null,
    active: true, created_at: now, updated_at: now, ...extra,
  }
}

const products = [
  product("p-burger", "X-Burguer", {
    price: 30,
    category: "Lanches",
    option_groups: [
      { id: "g-ponto", name: "Ponto da carne", min: 1, max: 1, options: [
        { id: "o-mal", name: "Mal passado", price: 0 }, { id: "o-ponto", name: "Ao ponto", price: 0 },
      ] },
      { id: "g-add", name: "Adicionais", min: 0, max: 2, options: [
        { id: "o-bacon", name: "Bacon", price: 4 }, { id: "o-ovo", name: "Ovo", price: 2.5 },
      ] },
    ],
  }),
  product("p-fries", "Batata frita", { price: 18, category: "Porções" }),
  product("p-soda", "Refrigerante lata", { price: 6, product_kind: "retail", category: "Bebidas" }),
]

function item(id: string, extra: Record<string, unknown>) {
  return {
    id, order_id: "o-1", product_id: null, variant_id: null, product_name: "", quantity: 1, unit_price: 0, notes: null, options: [],
    station: "kitchen", status: "pending", added_by_name: "Garçom", created_at: now, started_at: null, ready_at: null,
    delivered_at: null, cancel_reason: null, ...extra,
  }
}

const tables = [
  { id: "t-1", branch_id: branchId, label: "1", area: "Salão", seats: 4, sort: 1 },
  { id: "t-2", branch_id: branchId, label: "2", area: "Salão", seats: 2, sort: 2 },
]

const openOrders = [
  {
    id: "o-1", branch_id: branchId, table_id: "t-1", code: 3, label: "Mesa 1", status: "open", guests: 2,
    customer_name: null, opened_by_name: "Garçom", opened_at: now, closed_at: null, sale_id: null, service_fee_pct: null,
    table_order_items: [
      item("i-1", { product_id: "p-burger", product_name: "X-Burguer", quantity: 2, unit_price: 30, status: "ready", notes: "sem cebola" }),
      item("i-2", { product_id: "p-soda", product_name: "Refrigerante lata", unit_price: 6, station: "none", status: "delivered" }),
      item("i-3", { product_id: "p-fries", product_name: "Batata frita", unit_price: 18, status: "pending", notes: "bem sequinha",
        options: [{ group: "Tamanho", name: "Porção grande", price: 0 }] }),
    ],
  },
]

const reservations: Array<Record<string, unknown>> = []
const pizzaConfig: { sizes: unknown[]; crusts: unknown[] } = { sizes: [], crusts: [] }
const online: { mode: string; orders: unknown[]; calls: unknown[] } = { mode: "off", orders: [], calls: [] }

const sessions = [
  {
    id: "s-1", organization_id: organizationId, branch_id: branchId, post_id: null, user_profile_id: null, employee_id: "e-1",
    opened_at: now, closed_at: null, initial_amount: 100, expected_amount: 100, final_amount: null, difference_amount: null,
    status: "open", notes: null, created_at: now, updated_at: now, operational_posts: { name: "Caixa 1", type: "cashier" },
    user_profiles: { name: "Dono" }, employees: { name: "Ana" },
  },
]

test.beforeEach(async ({ page }) => {
  await page.addInitScript(({ userId }) => {
    const t = Math.floor(Date.now() / 1000)
    const token = `${btoa("{\"alg\":\"HS256\",\"typ\":\"JWT\"}")}.${btoa(JSON.stringify({ sub: userId, aud: "authenticated", role: "authenticated", exp: t + 3600, iat: t, email: "dono@example.test", session_id: "test-session" }))}.signature`
    localStorage.setItem("sb-test-auth-token", JSON.stringify({ access_token: token, refresh_token: "test-refresh", token_type: "bearer", expires_in: 3600, expires_at: t + 3600, user: { id: userId, aud: "authenticated", role: "authenticated", email: "dono@example.test", app_metadata: {}, user_metadata: { terms_version: "2026-12-11", privacy_version: "2026-12-11" } } }))
    sessionStorage.setItem("unyx-access-mode", "system")
  }, { userId })
})

// Guarda o texto de cada impressão (printHtml escreve num iframe oculto e chama print).
async function capturePrints(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __printed: string[] }
    w.__printed = []
    new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        mutation.addedNodes.forEach((node) => {
          if (node instanceof HTMLIFrameElement) {
            const frame = node
            setTimeout(() => {
              const text = frame.contentDocument?.body?.innerText
              if (text) w.__printed.push(text)
            }, 30)
          }
        })
      }
    }).observe(document, { childList: true, subtree: true })
  })
}

const printed = (page: Page) => page.evaluate(() => (window as unknown as { __printed: string[] }).__printed)

async function mockRestaurant(page: Page, calls: Record<string, unknown[]>, orders: () => unknown = () => openOrders) {
  await page.route("https://test.supabase.co/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith("/auth/v1/user")) {
      return route.fulfill({ json: { id: userId, aud: "authenticated", role: "authenticated", email: "dono@example.test", app_metadata: {}, user_metadata: { terms_version: "2026-12-11", privacy_version: "2026-12-11" } } })
    }
    if (path.endsWith("/rest/v1/user_profiles")) {
      return route.fulfill({ json: { id: "33333333-3333-4333-8333-333333333333", auth_user_id: userId, organization_id: organizationId, branch_id: null, name: "Dono", email: "dono@example.test", role: "owner", active: true, custom_permissions: null } })
    }
    if (path.endsWith("/rest/v1/organizations")) {
      return route.fulfill({ json: { id: organizationId, name: "Restaurante Teste", trade_name: null, document: null, segment: "restaurant", status: "active", plan: "starter", created_at: now, updated_at: now } })
    }
    if (path.endsWith("/rest/v1/branches")) {
      return route.fulfill({ json: [{ id: branchId, organization_id: organizationId, name: "Centro", active: true, created_at: now, updated_at: now }] })
    }
    if (path.endsWith("/rest/v1/products")) {
      const request = route.request()
      const id = new URL(request.url()).searchParams.get("id")?.replace("eq.", "")
      const one = products.find((p) => p.id === id) ?? products[0]
      if (request.method() === "POST") {
        calls.products_post?.push(request.postDataJSON())
        const created = product(`p-new-${calls.products_post?.length ?? 0}`, "Novo", request.postDataJSON())
        products.push(created)
        return route.fulfill({ json: created })
      }
      if (request.method() === "PATCH") {
        calls.products_patch?.push({ id, ...request.postDataJSON() })
        return route.fulfill({ json: { ...one, ...request.postDataJSON() } })
      }
      if ((request.headers()["accept"] ?? "").includes("vnd.pgrst.object")) return route.fulfill({ json: one })
      return route.fulfill({ json: id ? [one] : products })
    }
    if (path.endsWith("/rest/v1/recipes")) return route.fulfill({ json: [] })
    if (path.endsWith("/rest/v1/pizza_sizes")) return route.fulfill({ json: pizzaConfig.sizes })
    if (path.endsWith("/rest/v1/pizza_crusts")) return route.fulfill({ json: pizzaConfig.crusts })
    if (path.endsWith("/rest/v1/restaurant_reservations")) return route.fulfill({ json: reservations })
    if (path.endsWith("/rest/v1/restaurant_tables")) return route.fulfill({ json: tables })
    if (path.endsWith("/rest/v1/restaurant_settings")) return route.fulfill({ json: [{ online_orders: online.mode }] })
    if (path.endsWith("/rest/v1/restaurant_online_orders")) return route.fulfill({ json: online.orders })
    if (path.endsWith("/rest/v1/restaurant_table_calls")) return route.fulfill({ json: online.calls })
    if (path.endsWith("/rest/v1/table_orders")) return route.fulfill({ json: orders() })
    if (path.endsWith("/rest/v1/cash_sessions")) return route.fulfill({ json: sessions })
    const rpc = path.match(/\/rest\/v1\/rpc\/(\w+)$/)?.[1]
    if (rpc === "pos_verify_operator") return route.fulfill({ json: [{ employee_id: "e-1", name: "Ana" }] })
    if (rpc && rpc in calls) {
      calls[rpc].push(route.request().postDataJSON())
      const answers: Record<string, unknown> = {
        close_table_order: "sale-1",
        split_table_order: "o-new",
        open_delivery_order: "o-d",
        open_table_order: "o-r",
        accept_online_order: "o-2",
      }
      return route.fulfill({ json: answers[rpc] ?? null })
    }
    return route.fulfill({ json: [] })
  })
}

test("new dish in steps: recipe with a quick new ingredient, price by CMV, saved after the product", async ({ page }) => {
  const calls: Record<string, unknown[]> = { products_post: [], save_recipe: [] }
  await mockRestaurant(page, calls)
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/pos/products")
  await page.getByRole("button", { name: "Novo item" }).first().click({ timeout: 20_000 })
  const dialog = page.getByRole("dialog", { name: "Cadastrar produto" })
  await dialog.getByPlaceholder("Ex.: X-Burguer, Caipirinha").fill("Omelete")
  await dialog.getByRole("button", { name: "Próximo: Ficha técnica" }).click()

  // Insumo que não existe: cadastrado ali mesmo.
  await dialog.getByRole("button", { name: "Cadastrar insumo novo na linha 1" }).click()
  const quick = dialog.getByRole("group", { name: "Insumo novo" })
  await quick.getByLabel("Nome do insumo").fill("Ovo")
  await quick.getByLabel("Unidade do insumo").click()
  await page.getByRole("option", { name: "un" }).click()
  await quick.getByLabel("Custo por unidade").fill("0,80")
  await quick.getByRole("button", { name: "Cadastrar" }).click()
  await expect.poll(() => calls.products_post.length).toBe(1)
  expect(calls.products_post[0]).toMatchObject({ name: "Ovo", unit: "un", cost_price: 0.8, menu_item: false, price: 0 })
  await dialog.getByLabel("Quantidade do ingrediente 1").fill("3")
  await expect(dialog.getByLabel("Custo por porção")).toHaveText("R$ 2,40")

  await dialog.getByRole("button", { name: "Próximo: Preço e preparo" }).click()
  // R$ 2,40 / 30% = R$ 8,00
  await dialog.getByRole("button", { name: "Usar" }).click()
  await expect(dialog.getByLabel("CMV", { exact: true })).toHaveText("30,0%")
  await dialog.getByRole("button", { name: "Criar produto" }).click()

  await expect.poll(() => calls.save_recipe.length).toBe(1)
  expect(calls.products_post[1]).toMatchObject({ name: "Omelete", price: 8, cost_price: 2.4, menu_item: true })
  expect(calls.save_recipe[0]).toMatchObject({ p_product: "p-new-2", p_yield: 1, p_items: [{ ingredient_id: "p-new-1", quantity: 3, waste_pct: 0 }] })
  products.splice(products.findIndex((p) => p.id.startsWith("p-new")))
})

test("dish can be registered without a recipe: cost typed by hand, nothing sent to the recipe", async ({ page }) => {
  const calls: Record<string, unknown[]> = { products_post: [], save_recipe: [] }
  await mockRestaurant(page, calls)
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/pos/products")
  await page.getByRole("button", { name: "Novo item" }).first().click({ timeout: 20_000 })
  const dialog = page.getByRole("dialog", { name: "Cadastrar produto" })
  await dialog.getByPlaceholder("Ex.: X-Burguer, Caipirinha").fill("Suco natural")
  await dialog.getByRole("button", { name: "Próximo: Ficha técnica" }).click()
  await dialog.getByRole("radio", { name: /Sem ficha técnica/ }).click()
  await expect(dialog.getByText("Ingredientes da receita inteira")).toHaveCount(0)
  await dialog.getByRole("button", { name: "Próximo: Preço e preparo" }).click()
  await dialog.getByText("Preço de venda *").locator("..").getByRole("spinbutton").fill("12")
  await dialog.getByText("Custo", { exact: true }).locator("..").getByRole("spinbutton").fill("3,5".replace(",", "."))
  await expect(dialog.getByLabel("CMV", { exact: true })).toHaveText("29,2%")
  await dialog.getByRole("button", { name: "Criar produto" }).click()
  await expect.poll(() => calls.products_post.length).toBe(1)
  expect(calls.products_post[0]).toMatchObject({ name: "Suco natural", price: 12, cost_price: 3.5 })
  expect(calls.save_recipe).toHaveLength(0)
  products.splice(products.findIndex((p) => p.id.startsWith("p-new")))
})

test("supplier invoice XML enters as ingredients with the package converted to the use unit", async ({ page }) => {
  const calls: Record<string, unknown[]> = { products_post: [] }
  await mockRestaurant(page, calls)
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/pos/products")
  await page.getByRole("button", { name: /^Insumos \(/ }).click({ timeout: 20_000 })
  await page.getByRole("button", { name: "Importar XML" }).click()
  const dialog = page.getByRole("dialog", { name: "Importar insumos do XML da nota" })
  const xml = `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe35251112345678000199550010000012341000012345">
    <ide><mod>55</mod><nNF>77</nNF></ide><emit><CNPJ>12345678000199</CNPJ><xNome>FORNECEDOR</xNome></emit>
    <det nItem="1"><prod><cProd>OV</cProd><cEAN>SEM GTIN</cEAN><xProd>OVOS BRANCOS</xProd><uCom>CX</uCom><qCom>2</qCom><vUnCom>30.00</vUnCom><vProd>60.00</vProd></prod></det>
  </infNFe></NFe></nfeProc>`
  await dialog.locator('input[type="file"]').setInputFiles({ name: "nota.xml", mimeType: "text/xml", buffer: Buffer.from(xml) })
  await expect(dialog.getByText("Preço de venda")).toHaveCount(0)
  await dialog.getByLabel("Quanto vem em 1 cx de OVOS BRANCOS").fill("30")
  await expect(dialog.getByText("R$ 1,00 / un")).toBeVisible()
  await dialog.getByRole("button", { name: "Cadastrar 1 insumo(s)" }).click()
  await expect.poll(() => calls.products_post.length).toBe(1)
  expect(calls.products_post[0]).toMatchObject({ name: "OVOS BRANCOS", unit: "un", cost_price: 1, price: 0, menu_item: false, track_inventory: true })
  products.splice(products.findIndex((p) => p.id.startsWith("p-new")))
})

test("an extra can use an ingredient: Bacon spends 0,03 kg from stock", async ({ page }) => {
  const calls: Record<string, unknown[]> = { products_patch: [] }
  products.push(product("p-bacon", "Bacon em cubos", { unit: "kg", cost_price: 50, menu_item: false, track_inventory: true }))
  try {
    await mockRestaurant(page, calls)
    await page.setViewportSize({ width: 1400, height: 1000 })
    await page.goto("/app/pos/products")
    await page.getByRole("button", { name: "Editar X-Burguer" }).first().click({ timeout: 20_000 })
    const dialog = page.getByRole("dialog", { name: "Editar produto" })
    await dialog.getByRole("button", { name: /3 Preço e preparo/ }).click()
    const bacon = dialog.locator("div.flex-wrap", { has: page.locator('input[value="Bacon"]') }).first()
    await bacon.getByPlaceholder("nada do estoque").fill("Bacon em")
    await page.getByRole("button", { name: "Bacon em cubos · kg" }).click()
    await dialog.getByLabel("Quanto Bacon gasta").fill("0,03")
    await dialog.getByRole("button", { name: "Salvar produto" }).click()
    await expect.poll(() => calls.products_patch.length).toBeGreaterThan(0)
    const patch = calls.products_patch.at(-1) as { option_groups: Array<{ options: Array<Record<string, unknown>> }> }
    expect(patch.option_groups[1].options[0]).toEqual({ id: "o-bacon", name: "Bacon", price: 4, ingredient_id: "p-bacon", amount: 0.03 })
  } finally {
    products.splice(products.findIndex((p) => p.id === "p-bacon"), 1)
  }
})

test("purchase bought by the box enters the order in units with the unit cost", async ({ page }) => {
  await mockRestaurant(page, {})
  const inserted: unknown[] = []
  await page.route("https://test.supabase.co/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith("/rest/v1/suppliers")) {
      return route.fulfill({ json: [{ id: "sup-1", name: "Distribuidora Sul", document: null, contact_name: null, phone: null, email: null, notes: null, active: true, created_at: now }] })
    }
    if (path.endsWith("/rest/v1/product_packagings")) {
      return route.fulfill({ json: [{ id: "pk-1", product_id: "p-soda", name: "Fardo", units: 12, barcode: null, price: null, active: true }] })
    }
    if (path.endsWith("/rest/v1/purchase_orders") && route.request().method() === "POST") return route.fulfill({ json: { id: "po-1" } })
    if (path.endsWith("/rest/v1/purchase_order_items") && route.request().method() === "POST") {
      inserted.push(route.request().postDataJSON())
      return route.fulfill({ status: 201, json: null })
    }
    return route.fallback()
  })
  await page.goto("/app/purchases")
  await page.getByRole("button", { name: "Novo pedido" }).click()
  const dialog = page.getByRole("dialog", { name: "Novo pedido de compra" })
  await dialog.getByRole("combobox").first().click()
  await page.getByRole("option", { name: "Distribuidora Sul" }).click()
  await dialog.getByPlaceholder("Digite para buscar").first().fill("Refri")
  await page.getByRole("button", { name: /^Refrigerante lata/ }).click()
  await dialog.getByRole("combobox", { name: "Comprado em" }).click()
  await page.getByRole("option", { name: "Fardo (12 un)" }).click()
  await dialog.getByLabel("Quantidade").fill("2")
  await dialog.getByLabel("Custo da embalagem").fill("30")
  await expect(dialog).toContainText("Entra no estoque: 24 un a R$ 2,50 cada")
  await dialog.getByRole("button", { name: "Criar pedido" }).click()
  await expect.poll(() => inserted.length).toBe(1)
  expect(inserted[0]).toEqual([
    { product_id: "p-soda", product_name: "Refrigerante lata", quantity: 24, unit_cost: 2.5, purchase_order_id: "po-1" },
  ])
})

test("waiter adds an order and asks for the bill; the cashier receives it in the PDV", async ({ page }) => {
  const calls: Record<string, unknown[]> = { add_table_order_items: [], close_table_order: [], set_table_item_status: [], update_table_order: [] }
  await mockRestaurant(page, calls)
  await capturePrints(page)
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/pos/tables")
  await expect(page.getByRole("heading", { name: "Mesas" }).first()).toBeVisible({ timeout: 20_000 })

  await expect(page.getByText("1 de 2")).toBeVisible()
  await expect(page.getByText("R$ 84,00").first()).toBeVisible()
  // Mesa livre só tem "Abrir mesa"; ocupada tem Pedido e Detalhes.
  await expect(page.getByRole("button", { name: "Abrir mesa 2" })).toBeVisible()
  await page.getByRole("button", { name: "Novo pedido Mesa 1" }).click()

  const dialog = page.getByRole("dialog", { name: /Mesa 1/ })
  await expect(dialog.getByRole("tab", { name: /Novo pedido/ })).toHaveAttribute("aria-selected", "true")
  // Sem opções: cada toque soma 1 no pedido.
  await dialog.getByRole("button", { name: "Batata frita · R$ 18,00" }).click()
  await dialog.getByRole("button", { name: "Batata frita · R$ 18,00" }).click()
  await dialog.getByLabel("Observação de Batata frita").fill("para dividir")
  await dialog.getByRole("button", { name: "Realizar pedido (R$ 36,00)" }).click()
  await expect.poll(() => calls.add_table_order_items.length).toBe(1)
  expect(calls.add_table_order_items[0]).toEqual({
    p_order: "o-1",
    p_items: [{ product_id: "p-fries", variant_id: null, quantity: 2, notes: "para dividir", options: [] }],
  })
  await expect(dialog).toHaveCount(0)

  // Detalhes: o que já foi pedido e as ações da mesa.
  await page.getByRole("button", { name: "Detalhes Mesa 1" }).click()
  await expect(dialog).toContainText("Comanda 3")
  await dialog.getByRole("button", { name: "Entregue" }).click()
  await expect.poll(() => calls.set_table_item_status.length).toBe(1)
  expect(calls.set_table_item_status[0]).toEqual({ p_item: "i-1", p_status: "delivered" })

  // Garçom não fecha a conta: só pede, e ela vai para o caixa.
  await expect(dialog.getByRole("button", { name: "Fechar conta" })).toHaveCount(0)
  await dialog.getByRole("button", { name: "Pedir conta" }).click()
  await expect.poll(() => calls.update_table_order.length).toBe(1)
  expect(calls.update_table_order[0]).toMatchObject({ p_order: "o-1", p_bill_requested: true })

  // Caixa: a conta pedida aparece na aba Mesas do PDV.
  openOrders[0].status = "bill_requested"
  await page.goto("/app/pos/sell")
  const unlock = page.getByRole("dialog", { name: "Liberar PDV" })
  await unlock.getByLabel("Senha do PDV").fill("1234", { timeout: 20_000 })
  await unlock.getByRole("button", { name: "Liberar venda" }).click()
  await expect(unlock).toHaveCount(0)
  const tablesTab = page.getByRole("button", { name: /^Mesas/ })
  await expect(tablesTab).toContainText("1")
  await tablesTab.click()
  await expect(page.getByText("Conta pedida").first()).toBeVisible()
  await page.getByRole("button", { name: /Mesa 1/ }).click()

  // Consumo 84,00 + 10% = 92,40.
  await expect(page.getByText("Por pessoa (2)")).toBeVisible()
  await page.getByRole("button", { name: "Imprimir conferência" }).click()
  await expect.poll(async () => (await printed(page)).length).toBe(1)
  const check = (await printed(page))[0]
  expect(check).toContain("CONFERÊNCIA DE CONTA")
  expect(check).toContain("Não é documento fiscal")
  expect(check).toContain("92,40")
  await page.getByRole("button", { name: "Receber R$ 92,40" }).click()
  // Mesma tela de pagamento da venda: F2 = PIX com o total, F9 confirma.
  const pay = page.getByRole("dialog", { name: /Pagamento · Mesa 1/ })
  await expect(pay).toBeVisible()
  await page.keyboard.press("F2")
  await expect(pay.getByLabel("Valor 1")).toHaveValue("92.40")
  await page.keyboard.press("F9")
  await expect.poll(() => calls.close_table_order.length).toBe(1)
  expect(calls.close_table_order[0]).toMatchObject({
    p_order: "o-1",
    p_session_id: "s-1",
    p_operator_employee_id: "e-1",
    p_operator_password: "1234",
    p_service_fee_pct: 10,
    p_discount_amount: 0,
    p_payments: [{ method: "pix", amount: 92.4, change_amount: 0 }],
  })
  // Comprovante de pagamento sai sozinho ao fechar.
  await expect.poll(async () => (await printed(page)).length).toBe(2)
  const receipt = (await printed(page))[1]
  expect(receipt).toContain("COMPROVANTE DE PAGAMENTO")
  expect(receipt).toContain("PIX")
  expect(receipt).toContain("92,40")
})

test.afterEach(() => {
  openOrders[0].status = "open"
})

test("kitchen screen shows pending items with notes and advances them", async ({ page }) => {
  const calls: Record<string, unknown[]> = { set_table_item_status: [] }
  await mockRestaurant(page, calls)
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/pos/kitchen")
  await expect(page.getByRole("heading", { name: "Cozinha" }).first()).toBeVisible({ timeout: 20_000 })

  await expect(page.getByText("bem sequinha")).toBeVisible()
  await expect(page.getByText("sem cebola")).toBeVisible()
  // Refrigerante vai direto: não aparece na cozinha.
  await expect(page.getByText("Refrigerante lata")).toHaveCount(0)

  // O pronto fica aguardando o garçom: a cozinha não dá baixa de entrega.
  await expect(page.getByText("Prontos · aguardando o garçom")).toBeVisible()
  await expect(page.getByRole("button", { name: /Entregue|Retirado/ })).toHaveCount(0)

  await page.getByRole("button", { name: "Batata frita: iniciar preparo" }).click()
  await expect.poll(() => calls.set_table_item_status.length).toBe(1)
  expect(calls.set_table_item_status[0]).toEqual({ p_item: "i-3", p_status: "preparing" })
})

test("waiter sees what is ready in the kitchen and confirms the pickup", async ({ page }) => {
  const calls: Record<string, unknown[]> = { set_table_item_status: [] }
  await mockRestaurant(page, calls)
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/pos/tables")
  await expect(page.getByText("Prontos na cozinha · busque e confirme")).toBeVisible({ timeout: 20_000 })
  await page.getByRole("button", { name: "Peguei Mesa 1" }).click()
  await expect.poll(() => calls.set_table_item_status.length).toBe(1)
  expect(calls.set_table_item_status[0]).toEqual({ p_item: "i-1", p_status: "delivered" })
})

test("waiter picks required and extra options; price includes the extras", async ({ page }) => {
  const calls: Record<string, unknown[]> = { add_table_order_items: [] }
  await mockRestaurant(page, calls)
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/pos/tables")
  await page.getByRole("button", { name: "Novo pedido Mesa 1" }).click({ timeout: 20_000 })

  const dialog = page.getByRole("dialog", { name: /Mesa 1/ })
  await dialog.getByPlaceholder("Buscar no cardápio").fill("Burg")
  await dialog.getByRole("button", { name: "X-Burguer · R$ 30,00" }).click()
  await dialog.getByRole("button", { name: "Adicionar ao pedido" }).click()
  await expect(dialog).toContainText(`Escolha uma opção em "Ponto da carne".`)

  const ponto = dialog.getByRole("group", { name: "Ponto da carne" })
  await ponto.getByRole("button", { name: "Mal passado" }).click()
  await ponto.getByRole("button", { name: "Ao ponto" }).click()
  await expect(ponto.getByRole("button", { name: "Mal passado" })).toHaveAttribute("aria-pressed", "false")
  await dialog.getByRole("group", { name: "Adicionais" }).getByRole("button", { name: /Bacon/ }).click()
  await dialog.getByRole("button", { name: "Aumentar quantidade" }).click()
  await dialog.getByRole("button", { name: "Diminuir quantidade" }).click()
  await expect(dialog.getByLabel("Quantidade", { exact: true })).toHaveValue("1")
  await dialog.getByRole("button", { name: "Adicionar ao pedido" }).click()

  await expect(dialog).toContainText("X-Burguer (Ao ponto, Bacon)")
  await dialog.getByRole("button", { name: "Realizar pedido (R$ 34,00)" }).click()
  await expect.poll(() => calls.add_table_order_items.length).toBe(1)
  expect(calls.add_table_order_items[0]).toEqual({
    p_order: "o-1",
    p_items: [{ product_id: "p-burger", variant_id: null, quantity: 1, notes: null, options: ["o-ponto", "o-bacon"] }],
  })
  // Item já lançado mostra as opções para o garçom.
  await page.getByRole("button", { name: "Detalhes Mesa 1" }).click()
  await expect(dialog).toContainText("Porção grande")
})

test("kitchen prints a ticket on demand and auto-prints only new orders", async ({ page }) => {
  await capturePrints(page)
  const orders = structuredClone(openOrders)
  await mockRestaurant(page, { set_table_item_status: [] }, () => orders)
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/pos/kitchen")
  await expect(page.getByText("Porção grande")).toBeVisible({ timeout: 20_000 })

  await page.getByRole("button", { name: "Imprimir Mesa 1" }).click()
  await expect.poll(async () => (await printed(page)).length).toBe(1)
  const ticket = (await printed(page))[0]
  expect(ticket).toContain("REIMPRESSÃO")
  expect(ticket).toContain("Mesa 1")
  expect(ticket).toContain("1x Batata frita")
  expect(ticket).toContain("Porção grande")
  expect(ticket).toContain("** BEM SEQUINHA **")
  expect(ticket).not.toContain("R$")

  await page.getByRole("button", { name: "Imprimir pedidos novos" }).click()
  await expect(page.getByRole("button", { name: "Impressão automática ligada" })).toHaveAttribute("aria-pressed", "true")
  // Chega um pedido novo na mesa: só ele sai na impressora.
  orders[0].table_order_items.push({
    ...orders[0].table_order_items[2],
    id: "i-4",
    product_name: "Picanha",
    notes: null,
    options: [{ group: "Ponto", name: "Mal passado", price: 0 }],
    created_at: new Date().toISOString(),
  })
  await page.getByRole("button", { name: "Atualizar" }).click()
  await expect.poll(async () => (await printed(page)).length).toBe(2)
  const auto = (await printed(page))[1]
  expect(auto).toContain("NOVO PEDIDO")
  expect(auto).toContain("1x Picanha")
  expect(auto).toContain("Mal passado")
  expect(auto).not.toContain("Batata frita")

  // Pedido lançado com a Cozinha fechada: sai assim que a tela abre de novo,
  // e o que já tinha saído não repete.
  await page.goto("/app/pos/tables")
  orders[0].table_order_items.push({
    ...orders[0].table_order_items[2],
    id: "i-5",
    product_name: "Feijoada",
    notes: null,
    options: [],
    created_at: new Date().toISOString(),
  })
  await page.goto("/app/pos/kitchen")
  await expect(page.getByText("Feijoada")).toBeVisible({ timeout: 20_000 })
  await expect.poll(async () => (await printed(page)).length).toBe(1)
  const reopened = (await printed(page))[0]
  expect(reopened).toContain("1x Feijoada")
  expect(reopened).not.toContain("Picanha")
  expect(reopened).not.toContain("Batata frita")
})

test("restaurant product form shows only restaurant fields per item type", async ({ page }) => {
  await mockRestaurant(page, {})
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/pos/products")
  await page.getByRole("button", { name: "Novo item" }).first().click({ timeout: 20_000 })
  const dialog = page.getByRole("dialog", { name: "Cadastrar produto" })
  const types = dialog.getByRole("radiogroup", { name: "Tipo de item" })
  await expect(types.getByRole("radio", { name: "Prato ou drink" })).toHaveAttribute("aria-checked", "true")
  for (const hidden of ["Dosagem", "SKU", "Marca / laboratorio", "Exige receita", "Controlado"]) {
    await expect(dialog.getByText(hidden, { exact: true })).toHaveCount(0)
  }
  // Prato vai em etapas: item → ficha técnica → preço e preparo.
  await dialog.getByRole("button", { name: "Próximo: Ficha técnica" }).click()
  await expect(dialog.getByText("Ingredientes da receita inteira")).toBeVisible()
  await dialog.getByRole("button", { name: "Próximo: Preço e preparo" }).click()
  await expect(dialog.getByText("Porção", { exact: true })).toBeVisible()
  await expect(dialog.getByText("Opções e adicionais")).toBeVisible()
  await page.screenshot({ path: "test-results/restaurant-product-dish.png" })
  await dialog.getByRole("button", { name: /^1 Item$/ }).click()

  await types.getByRole("radio", { name: "Insumo" }).click()
  await expect(dialog.getByText("Unidade de medida")).toBeVisible()
  await expect(dialog.getByText("Custo por kg")).toBeVisible()
  await expect(dialog.getByText("Preço de venda *")).toHaveCount(0)
  await expect(dialog.getByText("Opções e adicionais")).toHaveCount(0)
  await page.screenshot({ path: "test-results/restaurant-product-ingredient.png" })

  await types.getByRole("radio", { name: "Bebida ou revenda" }).click()
  await expect(dialog.getByText("Código de barras")).toBeVisible()
  await expect(dialog.getByText("Controlar estoque deste item")).toBeVisible()
})

test("unsent order survives closing the dialog and reloading the page", async ({ page }) => {
  const calls: Record<string, unknown[]> = { add_table_order_items: [] }
  await mockRestaurant(page, calls)
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/pos/tables")
  await page.getByRole("button", { name: "Novo pedido Mesa 1" }).click({ timeout: 20_000 })

  const dialog = page.getByRole("dialog", { name: /Mesa 1/ })
  await dialog.getByRole("button", { name: "Batata frita · R$ 18,00" }).click()
  await expect(dialog).toContainText("Pedido ainda não enviado")
  await page.keyboard.press("Escape")
  await expect(page.getByText("1 item ficou guardado sem enviar para a cozinha.", { exact: false })).toBeVisible()
  await expect(page.getByText("1 não enviado")).toBeVisible()

  await page.reload()
  // Detalhes avisa do pedido montado e não deixa fechar a conta.
  await page.getByRole("button", { name: "Detalhes Mesa 1" }).click({ timeout: 20_000 })
  await expect(dialog).toContainText("1 item montado e ainda não enviado")
  await dialog.getByRole("button", { name: "Pedir conta" }).click()
  await expect(dialog).toContainText("Há itens montados que não foram enviados")
  await dialog.getByRole("button", { name: /1 item montado/ }).click()
  await dialog.getByRole("button", { name: "Realizar pedido (R$ 18,00)" }).click()
  await expect.poll(() => calls.add_table_order_items.length).toBe(1)
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("unyx.table-draft.")))).toEqual([])
})

test("waiter browses the menu by section and adjusts quantities in the order", async ({ page }) => {
  const calls: Record<string, unknown[]> = { add_table_order_items: [] }
  await mockRestaurant(page, calls)
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/pos/tables")
  await page.getByRole("button", { name: "Novo pedido Mesa 1" }).click({ timeout: 20_000 })
  const dialog = page.getByRole("dialog", { name: /Mesa 1/ })

  const tabs = dialog.getByRole("tablist", { name: "Seções do cardápio" })
  await expect(tabs.getByRole("tab")).toHaveText(["Tudo", "Bebidas", "Lanches", "Porções"])
  await tabs.getByRole("tab", { name: "Bebidas" }).click()
  await expect(dialog.getByRole("button", { name: "X-Burguer · R$ 30,00" })).toHaveCount(0)

  const soda = dialog.getByRole("button", { name: "Refrigerante lata · R$ 6,00" })
  await soda.click()
  await soda.click()
  await soda.click()
  await dialog.getByRole("button", { name: "Menos Refrigerante lata" }).click()
  await expect(soda).toContainText("2")
  await dialog.getByRole("button", { name: "Realizar pedido (R$ 12,00)" }).click()
  await expect.poll(() => calls.add_table_order_items.length).toBe(1)
  expect(calls.add_table_order_items[0]).toEqual({
    p_order: "o-1",
    p_items: [{ product_id: "p-soda", variant_id: null, quantity: 2, notes: null, options: [] }],
  })
})

test("restaurant menu groups by section, flags dishes without recipe and marks sold out today", async ({ page }) => {
  const calls: Record<string, unknown[]> = { products_patch: [] }
  await mockRestaurant(page, calls)
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/pos/products")
  await expect(page.getByRole("heading", { name: "Cardápio" }).first()).toBeVisible({ timeout: 20_000 })
  // Seções do cardápio no lugar da tabela do supermercado.
  for (const section of ["Bebidas", "Lanches", "Porções"]) {
    await expect(page.getByRole("heading", { name: new RegExp(`^${section}`) })).toBeVisible()
  }
  await expect(page.getByText("Segmento", { exact: true })).toHaveCount(0)
  await expect(page.getByText("4 opções").first()).toBeVisible()
  // Prato feito na casa sem ficha técnica aparece em vermelho; refrigerante (revenda) não.
  await page.getByRole("button", { name: "Sem ficha técnica" }).click()
  await expect(page.getByText("X-Burguer")).toBeVisible()
  await expect(page.getByText("Refrigerante lata")).toHaveCount(0)
  await page.getByRole("button", { name: "Tudo" }).click()

  await page.getByRole("button", { name: "Esgotado hoje" }).nth(1).click()
  await expect.poll(() => calls.products_patch.length).toBeGreaterThan(0)
  const patch = calls.products_patch.at(-1) as { sold_out_on: string }
  expect(patch.sold_out_on).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  await page.screenshot({ path: "test-results/restaurant-menu.png" })
})

test("waiter splits the bill by items and merges tables", async ({ page }) => {
  const calls: Record<string, unknown[]> = { split_table_order: [], move_table_order_items: [] }
  const orders = structuredClone(openOrders) as Array<Record<string, unknown>>
  orders.push({ ...structuredClone(openOrders[0]), id: "o-2", table_id: "t-2", code: 4, label: "Mesa 2", table_order_items: [] })
  await mockRestaurant(page, calls, () => orders)
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/pos/tables")
  await expect(page.getByRole("heading", { name: "Mesas" }).first()).toBeVisible({ timeout: 20_000 })
  await page.getByRole("button", { name: /Detalhes/ }).first().click()
  const dialog = page.getByRole("dialog").first()

  await dialog.getByRole("button", { name: "Dividir conta" }).click()
  const split = page.getByRole("dialog", { name: /Dividir a conta/ })
  await split.getByLabel("1× Refrigerante lata").check()
  await split.getByLabel("Nome na conta separada (opcional)").fill("João")
  await split.getByRole("button", { name: "Separar conta" }).click()
  await expect.poll(() => calls.split_table_order.length).toBe(1)
  expect(calls.split_table_order[0]).toEqual({ p_order: "o-1", p_items: ["i-2"], p_customer_name: "João" })

  await page.getByRole("button", { name: /Detalhes/ }).first().click()
  await page.getByRole("dialog").first().getByRole("button", { name: "Juntar com outra mesa" }).click()
  const merge = page.getByRole("dialog", { name: /Juntar com outra mesa/ })
  await merge.getByLabel("Comanda de destino").click()
  await page.getByRole("option", { name: /Mesa 2/ }).click()
  await merge.getByRole("button", { name: "Juntar" }).click()
  await expect.poll(() => calls.move_table_order_items.length).toBe(1)
  expect(calls.move_table_order_items[0]).toEqual({ p_items: ["i-1", "i-2", "i-3"], p_target: "o-2" })
})

test("reservation shows on the table and seats the guests when they arrive", async ({ page }) => {
  const calls: Record<string, unknown[]> = { open_table_order: [], set_reservation_status: [] }
  reservations.push({
    id: "r-1", branch_id: branchId, table_id: "t-2", customer_name: "Família Souza", customer_phone: "1188887777",
    party_size: 4, reserved_for: new Date(Date.now() + 60 * 60000).toISOString(), notes: "aniversário", status: "booked", order_id: null,
  })
  try {
    await mockRestaurant(page, calls)
    await page.setViewportSize({ width: 1400, height: 1000 })
    await page.goto("/app/pos/tables")
    // Reserva daqui a 1 h: a mesa já está guardada (Reservada) e não abre comanda para outra pessoa.
    await expect(page.getByText("Família Souza").first()).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText("Reservada", { exact: true }).first()).toBeVisible()
    await expect(page.getByRole("button", { name: "Abrir mesa 2" })).toHaveCount(0)
    await expect(page.getByRole("button", { name: "Chegou Família Souza na mesa 2" })).toBeVisible()

    await page.getByRole("button", { name: /^Reservas/ }).click()
    const dialog = page.getByRole("dialog", { name: "Reservas" })
    await expect(dialog.getByText("aniversário")).toBeVisible()
    await dialog.getByRole("button", { name: "Chegou Família Souza" }).click()
    await dialog.getByRole("button", { name: "Abrir a mesa" }).click()
    // Marca "chegou" antes de abrir (o banco só deixa a própria reserva abrir a mesa) e liga a comanda depois.
    await expect.poll(() => calls.set_reservation_status.length).toBe(2)
    expect(calls.set_reservation_status[0]).toEqual({ p_id: "r-1", p_status: "seated", p_order: null })
    expect(calls.open_table_order[0]).toMatchObject({ p_table: "t-2", p_guests: 4, p_customer_name: "Família Souza" })
    expect(calls.set_reservation_status[1]).toEqual({ p_id: "r-1", p_status: "seated", p_order: "o-r" })
  } finally {
    reservations.length = 0
  }
})

test("waiter builds a half-and-half pizza with crust; price is the average plus the crust", async ({ page }) => {
  const calls: Record<string, unknown[]> = { add_table_order_items: [], add_table_order_pizzas: [] }
  pizzaConfig.sizes = [
    { id: "s-m", name: "Média", slices: 6, max_flavors: 2, recipe_factor: 0.7, sort: 1 },
    { id: "s-g", name: "Grande", slices: 8, max_flavors: 3, recipe_factor: 1, sort: 2 },
  ]
  pizzaConfig.crusts = [{ id: "c-cat", name: "Catupiry", prices: { "s-m": 8, "s-g": 10 }, sort: 1 }]
  products.push(
    product("p-cala", "Calabresa", { price: 40, category: "Pizzas", pizza_prices: { "s-m": 40, "s-g": 50 } }),
    product("p-marg", "Marguerita", { price: 45, category: "Pizzas", pizza_prices: { "s-m": 45, "s-g": 61 } })
  )
  try {
    await mockRestaurant(page, calls)
    await page.setViewportSize({ width: 1400, height: 1000 })
    await page.goto("/app/pos/tables")
    await page.getByRole("button", { name: "Novo pedido Mesa 1" }).click({ timeout: 20_000 })
    const dialog = page.getByRole("dialog", { name: /Mesa 1/ })
    await dialog.getByRole("button", { name: "Calabresa · a partir de R$ 40,00" }).click()

    const builder = dialog.getByRole("group", { name: "Montar pizza" })
    await expect(builder.getByRole("radio", { name: /Grande/ })).toHaveAttribute("aria-checked", "true")
    await builder.getByRole("button", { name: "Sabor Marguerita" }).click()
    await builder.getByRole("radio", { name: /Catupiry/ }).click()
    // Grande: média (50 + 61) / 2 = 55,50 + borda 10 = 65,50
    await builder.getByRole("button", { name: "Mais uma pizza" }).click()
    await builder.getByRole("button", { name: "Adicionar R$ 131,00" }).click()

    await expect(dialog).toContainText("Pizza Grande ½ Calabresa ½ Marguerita · Borda Catupiry")
    await dialog.getByRole("button", { name: "X-Burguer · R$ 30,00" }).click()
    await dialog.getByRole("group", { name: "Ponto da carne" }).getByRole("button", { name: "Ao ponto" }).click()
    await dialog.getByRole("button", { name: "Adicionar ao pedido" }).click()
    await dialog.getByRole("button", { name: "Realizar pedido (R$ 161,00)" }).click()

    await expect.poll(() => calls.add_table_order_items.length).toBe(1)
    expect(calls.add_table_order_pizzas[0]).toEqual({
      p_order: "o-1",
      p_pizzas: [{ size_id: "s-g", flavors: ["p-cala", "p-marg"], crust_id: "c-cat", quantity: 2, notes: null }],
    })
    expect(calls.add_table_order_items[0]).toEqual({
      p_order: "o-1",
      p_items: [{ product_id: "p-burger", variant_id: null, quantity: 1, notes: null, options: ["o-ponto"] }],
    })
  } finally {
    products.splice(-2)
    pizzaConfig.sizes = []
    pizzaConfig.crusts = []
  }
})

test("couvert is launched per person from the table details", async ({ page }) => {
  const calls: Record<string, unknown[]> = { add_table_order_items: [] }
  products.push(product("p-couvert", "Couvert artístico", { price: 12, prep_station: "none" }))
  try {
    await mockRestaurant(page, calls)
    await page.setViewportSize({ width: 1400, height: 1000 })
    await page.goto("/app/pos/tables")
    await page.getByRole("button", { name: /Detalhes Mesa 1/ }).click({ timeout: 20_000 })
    await page.getByRole("button", { name: "Lançar couvert artístico (2 pessoas)" }).click()
    await expect.poll(() => calls.add_table_order_items.length).toBe(1)
    expect(calls.add_table_order_items[0]).toEqual({
      p_order: "o-1",
      p_items: [{ product_id: "p-couvert", variant_id: null, quantity: 2, notes: null }],
    })
  } finally {
    products.pop()
  }
})

test("public digital menu opens without login and shows what is sold out", async ({ page }) => {
  await page.route("https://test.supabase.co/**", async (route) => {
    const rpc = new URL(route.request().url()).pathname.match(/\/rest\/v1\/rpc\/(\w+)$/)?.[1]
    if (rpc === "public_menu") {
      return route.fulfill({
        json: {
          store: "Cantina da Ana",
          branch: null,
          items: [
            { id: "a", name: "X-Burguer", description: "Pão, carne e queijo", price: 30, section: "Lanches", image_url: null, sold_out: false, options: [] },
            { id: "b", name: "Feijoada", description: null, price: 45, section: "Pratos", image_url: null, sold_out: true, options: [] },
          ],
        },
      })
    }
    return route.fulfill({ json: [] })
  })
  await page.goto(`/cardapio/${organizationId}`)
  await expect(page.getByRole("heading", { name: "Cantina da Ana" })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText("Pão, carne e queijo")).toBeVisible()
  await expect(page.getByText("R$ 30,00")).toBeVisible()
  await expect(page.getByText("Esgotado")).toBeVisible()
  await page.getByRole("button", { name: /X-Burguer/ }).click()
  await expect(page.getByRole("dialog", { name: "X-Burguer" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  // As seções são abas que rolam até a seção (não escondem as outras).
  await page.getByRole("tab", { name: /Pratos/ }).click()
  await expect(page.getByRole("heading", { name: "Pratos" })).toBeInViewport()
  await expect(page.getByRole("tab", { name: /Pratos/ })).toHaveAttribute("aria-selected", "true")
})

test("staff accepts a phone order and answers the table call", async ({ page }) => {
  online.mode = "approve"
  online.orders = [{
    id: "oo-1", branch_id: branchId, table_id: "t-2", table_label: "2", customer_name: "Bia", total: 36, status: "pending", created_at: now,
    items: [{ product_id: "p-fries", quantity: 2, notes: "sem sal", name: "Batata frita", option_names: [], unit_price: 18 }],
  }]
  online.calls = [{ id: "c-1", table_id: "t-1", table_label: "1", kind: "bill", created_at: now }]
  try {
    const calls: Record<string, unknown[]> = { accept_online_order: [], reject_online_order: [], resolve_table_call: [] }
    await mockRestaurant(page, calls)
    await page.setViewportSize({ width: 1400, height: 1000 })
    await page.goto("/app/pos/tables")
    const panel = page.locator("section", { hasText: "Pelo celular" })
    await expect(panel).toContainText("1 pedido aguardando", { timeout: 20_000 })
    await expect(panel).toContainText("Mesa 2 · Bia")
    await expect(panel).toContainText("Obs.: sem sal")
    await expect(panel).toContainText("Mesa 1 pediu a conta")
    await panel.getByRole("button", { name: "Aceitar" }).click()
    await expect.poll(() => calls.accept_online_order).toEqual([{ p_id: "oo-1" }])
    await panel.getByRole("button", { name: "Atendido" }).click()
    await expect.poll(() => calls.resolve_table_call).toEqual([{ p_id: "c-1" }])
  } finally {
    online.mode = "off"
    online.orders = []
    online.calls = []
  }
})

test("owner hides an item from the digital menu; the menu screen is called Cardápio", async ({ page }) => {
  const calls: Record<string, unknown[]> = { products_patch: [] }
  await mockRestaurant(page, calls)
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/pos/products")
  await expect(page.getByRole("button", { name: "Vendas · Cardápio" })).toBeVisible({ timeout: 20_000 })
  await page.getByRole("button", { name: "Mais ações de Batata frita" }).click()
  await page.getByRole("menuitem", { name: "Ocultar do cardápio digital" }).click()
  await expect.poll(() => calls.products_patch.length).toBe(1)
  expect(calls.products_patch[0]).toMatchObject({ id: "p-fries", show_online: false })
})

test("customer orders from the table QR code and calls the waiter", async ({ page }) => {
  const token = "55555555-5555-4555-8555-555555555555"
  const placed: unknown[] = []
  const waiter: unknown[] = []
  await page.route("https://test.supabase.co/**", async (route) => {
    const rpc = new URL(route.request().url()).pathname.match(/\/rest\/v1\/rpc\/(\w+)$/)?.[1]
    if (rpc === "public_menu") {
      return route.fulfill({
        json: {
          store: "Cantina da Ana", branch: null, table: "5", ordering: true,
          items: [
            { id: "p-burger", name: "X-Burguer", description: null, price: 30, section: "Lanches", image_url: null, sold_out: false,
              options: products[0].option_groups },
            { id: "p-fries", name: "Batata frita", description: null, price: 18, section: "Porções", image_url: null, sold_out: false, options: [] },
          ],
        },
      })
    }
    if (rpc === "public_place_order") {
      placed.push(route.request().postDataJSON())
      return route.fulfill({ json: "oo-9" })
    }
    if (rpc === "public_online_orders") {
      return route.fulfill({ json: [{ id: "oo-9", status: "pending", reject_reason: null, created_at: now, total: 52, table: "5",
        items: [{ name: "Batata frita", quantity: 1, status: null }, { name: "X-Burguer (Ao ponto, Bacon)", quantity: 1, status: null }] }] })
    }
    if (rpc === "public_call_waiter") {
      waiter.push(route.request().postDataJSON())
      return route.fulfill({ json: null })
    }
    return route.fulfill({ json: [] })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/cardapio/${organizationId}?mesa=${token}`)
  await expect(page.getByText("Mesa 5 · peça pelo celular")).toBeVisible({ timeout: 20_000 })

  // Sem opções: o "+" do cartão põe direto no pedido.
  await page.getByRole("button", { name: "Adicionar Batata frita ao pedido" }).click()
  await expect(page.getByRole("button", { name: /Ver pedido/ })).toContainText("R$ 18,00")

  // Com opções: abre a escolha e confere o obrigatório.
  await page.getByRole("button", { name: /^X-Burguer/ }).click()
  const sheet = page.getByRole("dialog", { name: "X-Burguer" })
  await sheet.getByRole("button", { name: /^Adicionar/ }).click()
  await expect(sheet).toContainText('Escolha uma opção em "Ponto da carne".')
  await sheet.getByLabel("Ao ponto").check()
  await sheet.getByLabel("Bacon").check()
  await sheet.getByRole("button", { name: /^Adicionar R\$ 34,00/ }).click()
  await expect(page.getByRole("button", { name: /Ver pedido/ })).toContainText("R$ 52,00")

  await page.getByRole("button", { name: /Ver pedido/ }).click()
  const cart = page.getByRole("dialog", { name: "Seu pedido" })
  await cart.getByPlaceholder("Para o garçom saber de quem é").fill("Bia")
  await cart.getByRole("button", { name: /Enviar pedido/ }).click()
  await expect.poll(() => placed.length).toBe(1)
  expect(placed[0]).toEqual({
    p_table: token,
    p_customer_name: "Bia",
    p_items: [
      { product_id: "p-fries", quantity: 1, notes: null, options: [] },
      { product_id: "p-burger", quantity: 1, notes: null, options: ["o-ponto", "o-bacon"] },
    ],
  })
  const mine = page.getByRole("dialog", { name: "Meus pedidos" })
  await expect(mine).toContainText("Aguardando o garçom confirmar")
  await page.keyboard.press("Escape")
  await expect(page.getByRole("button", { name: /Ver pedido/ })).toHaveCount(0)

  await page.getByRole("button", { name: "Chamar garçom" }).click()
  await expect.poll(() => waiter).toEqual([{ p_table: token, p_kind: "waiter" }])
  await expect(page.getByText("Já avisamos o garçom")).toBeVisible()
})

test("customer builds a half-and-half pizza from the table QR code", async ({ page }) => {
  const token = "66666666-6666-4666-8666-666666666666"
  const placed: unknown[] = []
  await page.route("https://test.supabase.co/**", async (route) => {
    const rpc = new URL(route.request().url()).pathname.match(/\/rest\/v1\/rpc\/(\w+)$/)?.[1]
    if (rpc === "public_menu") {
      return route.fulfill({
        json: {
          store: "Pizzaria da Ana", branch: null, table: "3", ordering: true,
          pizza: {
            sizes: [{ id: "s-m", name: "Média", slices: 6, max_flavors: 1 }, { id: "s-g", name: "Grande", slices: 8, max_flavors: 2 }],
            crusts: [{ id: "c-cat", name: "Catupiry", prices: { "s-g": 8 } }],
          },
          items: [
            { id: "f-cala", name: "Calabresa", description: null, price: 40, section: "Pizzas", image_url: null, sold_out: false, options: [], pizza_prices: { "s-m": 40, "s-g": 50 } },
            { id: "f-marg", name: "Marguerita", description: null, price: 60, section: "Pizzas", image_url: null, sold_out: false, options: [], pizza_prices: { "s-g": 60 } },
          ],
        },
      })
    }
    if (rpc === "public_place_order") {
      placed.push(route.request().postDataJSON())
      return route.fulfill({ json: "oo-10" })
    }
    return route.fulfill({ json: [] })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/cardapio/${organizationId}?mesa=${token}`)
  await expect(page.getByText("Mesa 3 · peça pelo celular")).toBeVisible({ timeout: 20_000 })

  // Sabor não tem "+" direto: abre a montagem; o preço do cartão é "a partir de".
  await expect(page.getByRole("button", { name: "Adicionar Calabresa ao pedido" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: /^Calabresa/ })).toContainText("a partir de")
  await page.getByRole("button", { name: /^Calabresa/ }).click()
  const sheet = page.getByRole("dialog", { name: "Montar pizza" })
  await expect(sheet.getByRole("radio", { name: /Grande/ })).toHaveAttribute("aria-checked", "true")
  await sheet.getByRole("button", { name: "Sabor Marguerita" }).click()
  await sheet.getByLabel("Catupiry").check()
  await expect(sheet).toContainText("Pizza Grande ½ Calabresa ½ Marguerita · Borda Catupiry")
  await sheet.getByRole("button", { name: /^Adicionar R\$ 63,00/ }).click()
  await expect(page.getByRole("button", { name: /Ver pedido/ })).toContainText("R$ 63,00")

  await page.getByRole("button", { name: /Ver pedido/ }).click()
  const cart = page.getByRole("dialog", { name: "Seu pedido" })
  await cart.getByRole("button", { name: /Enviar pedido/ }).click()
  await expect.poll(() => placed.length).toBe(1)
  expect((placed[0] as { p_items: unknown }).p_items).toEqual([
    { product_id: null, quantity: 1, notes: null, options: [], pizza: { size_id: "s-g", flavors: ["f-cala", "f-marg"], crust_id: "c-cat" } },
  ])
})

test("cashier takes a delivery order in the PDV Delivery tab and charges it", async ({ page }) => {
  const calls: Record<string, unknown[]> = { open_delivery_order: [], set_delivery_dispatched: [] }
  const orders = structuredClone(openOrders) as Array<Record<string, unknown>>
  orders[0].status = "open"
  orders.push({
    ...structuredClone(openOrders[0]), id: "o-d", table_id: null, code: 9, label: "Delivery", status: "open", service_type: "delivery",
    customer_name: "Carla", customer_phone: "11999990000", delivery_address: "Rua das Flores, 10", delivery_fee: 7,
    delivery_payment: "cash", delivery_change_for: 100,
    pickup_at: new Date(Date.now() + 40 * 60000).toISOString(), dispatched_at: null,
    table_order_items: [item("i-d1", { order_id: "o-d", product_id: "p-fries", product_name: "Batata frita", unit_price: 18, status: "ready" })],
  })
  await mockRestaurant(page, calls, () => orders)
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/pos/sell")
  const unlock = page.getByRole("dialog", { name: "Liberar PDV" })
  await unlock.getByLabel("Senha do PDV").fill("1234", { timeout: 20_000 })
  await unlock.getByRole("button", { name: "Liberar venda" }).click()
  await expect(unlock).toHaveCount(0)

  // No restaurante a aba "Produção" virou "Delivery".
  await expect(page.getByRole("button", { name: /^Produção/ })).toHaveCount(0)
  await page.getByRole("button", { name: /^Delivery/ }).click()
  await expect(page.getByText("Rua das Flores, 10")).toBeVisible()
  await expect(page.getByText("1× Batata frita")).toBeVisible()

  await page.getByRole("button", { name: "Saiu para entrega Delivery · Carla" }).click()
  await expect.poll(() => calls.set_delivery_dispatched).toEqual([{ p_order: "o-d", p_dispatched: true }])

  await expect(page.getByText("troco para R$ 100,00")).toBeVisible()

  await page.getByRole("button", { name: "Novo delivery" }).click()
  const dialog = page.getByRole("dialog", { name: "Pedido de delivery" })
  await dialog.getByLabel("Telefone").fill("11988887777")
  await dialog.getByLabel("Nome do cliente").fill("Rui")
  await dialog.getByLabel("Rua").fill("Av. Brasil")
  await dialog.getByLabel("Número").fill("200")
  await dialog.getByLabel("Bairro").fill("Jardim")
  await dialog.getByLabel("Ponto de referência").fill("Portão azul")
  await dialog.getByLabel("Taxa de entrega (R$)").fill("7")
  // Sem forma de pagamento não abre.
  await dialog.getByRole("button", { name: "Abrir pedido e lançar itens" }).click()
  await expect(dialog).toContainText("Escolha a forma de pagamento.")
  await dialog.getByRole("button", { name: "Dinheiro" }).click()
  await dialog.getByLabel("Troco para (R$)").fill("100")
  await dialog.getByLabel("Observação do pedido").fill("Interfone quebrado")
  await dialog.getByRole("button", { name: "Abrir pedido e lançar itens" }).click()
  await expect.poll(() => calls.open_delivery_order.length).toBe(1)
  expect(calls.open_delivery_order[0]).toMatchObject({
    p_customer_name: "Rui",
    p_customer_phone: "(11) 98888-7777",
    p_address: "Av. Brasil, 200 - Jardim",
    p_fee: 7,
    p_payment: "cash",
    p_change_for: 100,
    p_notes: "Interfone quebrado",
    p_details: { street: "Av. Brasil", number: "200", district: "Jardim", reference: "Portão azul" },
  })
  // O pedido novo abre no cardápio para lançar os itens.
  const items = page.getByRole("dialog", { name: /Delivery · Carla/ })
  await expect(items).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(items).toHaveCount(0)

  // Cobrar leva para a aba Mesas já com o pedido escolhido.
  await page.getByRole("button", { name: "Cobrar Delivery · Carla" }).click()
  await expect(page.getByRole("button", { name: /Delivery · Carla/ })).toHaveAttribute("aria-pressed", "true")
})

test("the Mesas screen has no delivery: it lives in the PDV", async ({ page }) => {
  await mockRestaurant(page, {})
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/pos/tables")
  await expect(page.getByRole("button", { name: "Retirada", exact: true })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole("button", { name: "Delivery", exact: true })).toHaveCount(0)
  await expect(page.getByRole("button", { name: /^Delivery\s*\d/ })).toHaveCount(0)
})
