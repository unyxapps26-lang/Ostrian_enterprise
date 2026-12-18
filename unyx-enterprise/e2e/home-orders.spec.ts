import { expect, test, type Page } from "@playwright/test"

// Pedido de casa pelo cardápio digital: cliente (sem login) e a fila do caixa na aba Delivery.

const userId = "11111111-1111-4111-8111-111111111111"
const organizationId = "22222222-2222-4222-8222-222222222222"
const branchId = "44444444-4444-4444-8444-444444444444"
const orderId = "77777777-7777-4777-8777-777777777777"
const now = new Date().toISOString()

const home = {
  branch_id: branchId,
  open: true,
  paused: false,
  delivery: true,
  pickup: true,
  delivery_fee: 0,
  free_delivery_over: null,
  zones: [{ name: "Centro", fee: 5 }, { name: "Jardim", fee: 8 }],
  min_order: 20,
  delivery_eta: 45,
  pickup_eta: 20,
  payments: { card: true, cash: true, pix: true },
  pix: { key: "+5511999990000", type: "phone", name: "Pizzaria Boa", city: "Sao Paulo" },
  whatsapp: "5511999990000",
  hours: [],
  notice: "Entregamos até as 23h.",
}

const menu = {
  store: "Pizzaria Boa",
  branch: "Centro",
  table: null,
  ordering: false,
  home,
  items: [
    { id: "p-fries", name: "Batata frita", description: null, price: 18, section: "Porções", image_url: null, sold_out: false, options: [] },
    { id: "p-soda", name: "Refrigerante", description: null, price: 6, section: "Bebidas", image_url: null, sold_out: false, options: [] },
  ],
}

/** Cadastro guardado na loja (conta confirmada por e-mail), compartilhado entre "celulares" do teste. */
interface Account {
  codes: string[]
  saves: Array<Record<string, unknown>>
  profile: { email: string; name: string; phone: string; addresses: unknown[] } | null
}
const newAccount = (): Account => ({ codes: [], saves: [], profile: null })

async function mockPublic(page: Page, placed: unknown[], receipts: string[] = [], account: Account = newAccount()) {
  await page.route("https://test.supabase.co/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === "/functions/v1/menu-login") {
      account.codes.push(route.request().postDataJSON().email)
      return route.fulfill({ json: { ok: true, returning: Boolean(account.profile) } })
    }
    if (path.startsWith("/storage/v1/object/home-order-receipts/")) {
      receipts.push(decodeURIComponent(path.replace("/storage/v1/object/home-order-receipts/", "")))
      return route.fulfill({ json: { Key: path, Id: "r1" } })
    }
    const rpc = path.match(/\/rest\/v1\/rpc\/(\w+)$/)?.[1]
    if (rpc === "public_attach_home_receipt") {
      receipts.push(`attach:${JSON.stringify(route.request().postDataJSON())}`)
      return route.fulfill({ status: 204, body: "" })
    }
    if (rpc === "public_menu_login_verify") {
      const body = route.request().postDataJSON()
      if (body.p_code !== "123456") return route.fulfill({ json: { error: "Código errado. Confira no e-mail." } })
      const isNew = !account.profile
      account.profile ??= { email: body.p_email, name: "", phone: "", addresses: [] }
      return route.fulfill({ json: { token: "tok-1", new: isNew, profile: account.profile } })
    }
    if (rpc === "public_menu_profile") return route.fulfill({ json: account.profile })
    if (rpc === "public_save_menu_profile") {
      const body = route.request().postDataJSON()
      account.saves.push(body)
      account.profile = { email: account.profile?.email ?? "", name: body.p_name, phone: body.p_phone, addresses: body.p_addresses }
      return route.fulfill({ json: account.profile })
    }
    if (rpc === "public_menu") return route.fulfill({ json: menu })
    if (rpc === "public_place_home_order") {
      placed.push(route.request().postDataJSON())
      return route.fulfill({ json: { id: orderId, code: 7, total: 41, fee: 5 } })
    }
    if (rpc === "public_home_order") {
      return route.fulfill({
        json: {
          id: orderId, code: 7, type: "delivery", status: "pending", step: "received", reject_reason: null, created_at: now,
          decided_at: null, eta_at: null, dispatched_at: null, customer_name: "Maria Souza", total: 41, fee: 5, payment: "pix",
          paid: false, items: [{ name: "Batata frita", quantity: 2, unit_price: 18, notes: null }], whatsapp: "5511999990000",
        },
      })
    }
    return route.fulfill({ json: [] })
  })
}

test("customer orders delivery from home with Pix, sends it on WhatsApp and the profile is saved", async ({ page }) => {
  const placed: unknown[] = []
  const receipts: string[] = []
  const account = newAccount()
  await mockPublic(page, placed, receipts, account)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/cardapio/${organizationId}`)
  // Primeira visita: e-mail confirmado por código antes do cardápio.
  await page.getByRole("button", { name: "Receber código" }).click({ timeout: 20_000 })
  await expect(page.getByRole("alert")).toHaveText("Confira o e-mail.")
  await expect(page.getByRole("button", { name: "Adicionar Batata frita ao pedido" })).toHaveCount(0)
  await page.getByLabel("Seu e-mail").fill("Maria@Email.com")
  await page.getByRole("button", { name: "Receber código" }).click()
  await expect(page.getByText("Mandamos para maria@email.com")).toBeVisible()
  expect(account.codes).toEqual(["maria@email.com"])
  await page.getByLabel("Código de 6 números").fill("111111")
  await page.getByRole("button", { name: "Confirmar" }).click()
  await expect(page.getByRole("alert")).toHaveText("Código errado. Confira no e-mail.")
  await page.getByLabel("Código de 6 números").fill("123456")
  await page.getByRole("button", { name: "Confirmar" }).click()
  await expect(page.getByRole("heading", { name: "E-mail confirmado!" })).toBeVisible()
  await page.getByRole("button", { name: "Ver o cardápio" }).click()
  await expect(page.getByText("Escreva o seu nome.")).toBeVisible()
  await page.getByLabel("Seu nome").fill("Maria Souza")
  await page.getByLabel(/Seu WhatsApp/).fill("11988887777")
  await expect(page.getByLabel(/Seu WhatsApp/)).toHaveValue("(11) 98888-7777")
  await page.getByRole("button", { name: "Ver o cardápio" }).click()
  await expect(page.getByText("Aberto para pedidos")).toBeVisible()
  await expect(page.getByRole("button", { name: "Olá, Maria" })).toBeVisible()
  await expect.poll(() => account.profile?.name).toBe("Maria Souza")
  await expect(page.getByText("Delivery e retirada")).toBeVisible()
  await expect(page.getByText("Entregamos até as 23h.")).toBeVisible()

  await page.getByRole("button", { name: "Adicionar Batata frita ao pedido" }).click()
  await page.getByRole("button", { name: "Adicionar Batata frita ao pedido" }).click()
  await page.getByRole("button", { name: /Ver pedido/ }).click()
  const checkout = page.getByRole("dialog", { name: "Finalizar pedido" })

  // Nome e WhatsApp já vêm do cadastro; o endereço é completado agora.
  await expect(checkout.getByText("(11) 98888-7777")).toBeVisible()
  await checkout.getByRole("button", { name: /Fazer pedido/ }).click()
  await expect(checkout.getByRole("alert")).not.toHaveText("Informe o seu nome.")
  await checkout.getByLabel("Rua").fill("Rua A")
  await checkout.getByLabel("Número").fill("10")
  await checkout.getByLabel("Bairro").selectOption("Centro")
  await checkout.getByLabel("Cidade").fill("São Paulo")
  await expect(checkout).toContainText("R$ 41,00")
  await checkout.getByRole("radio", { name: /Pix agora/ }).click()
  await checkout.getByRole("button", { name: /Fazer pedido/ }).click()

  await expect.poll(() => placed.length).toBe(1)
  expect(placed[0]).toEqual({
    p_org: organizationId,
    p_branch: branchId,
    p_order: {
      type: "delivery",
      name: "Maria Souza",
      phone: "11988887777",
      address: { cep: "", street: "Rua A", number: "10", complement: "", district: "Centro", city: "São Paulo", reference: "" },
      payment: "pix",
      change_for: null,
      notes: null,
      items: [{ product_id: "p-fries", quantity: 2, notes: null, options: [] }],
    },
  })

  const done = page.getByRole("dialog", { name: "Pedido enviado" })
  await expect(done).toContainText("Pedido #7")
  const href = await done.getByRole("link", { name: "Enviar pedido no WhatsApp" }).getAttribute("href")
  expect(href).toMatch(/^https:\/\/wa\.me\/5511999990000\?text=/)
  const text = decodeURIComponent(href!.split("text=")[1])
  expect(text).toContain("*Novo pedido #7* · Pizzaria Boa")
  expect(text).toContain("2x Batata frita")
  expect(text).toContain("*Entrega:* Rua A, 10 - Centro - São Paulo")
  expect(text).toContain("*Pagamento:* Pix (pago no pedido)")
  expect(text).toContain(`pedido=${orderId}`)
  // Pix com o valor do pedido.
  await expect(done.getByText(/br\.gov\.bcb\.pix/)).toContainText("540541.00")
  await expect(done.getByRole("button", { name: "Copiar código Pix" })).toBeVisible()

  // Comprovante: pelo WhatsApp (texto pronto) ou anexado aqui (a loja vê no PDV).
  const receiptHref = await done.getByRole("link", { name: "Enviar comprovante no WhatsApp" }).getAttribute("href")
  expect(decodeURIComponent(receiptHref!.split("text=")[1])).toMatch(/comprovante do Pix do pedido \*#7\* \(R\$\s41,00\), em nome de Maria Souza/)
  await done.locator('input[type="file"]').setInputFiles({ name: "pix.png", mimeType: "image/png", buffer: Buffer.from("fake-png") })
  await expect(done.getByRole("status").filter({ hasText: "Comprovante enviado" })).toBeVisible()
  expect(receipts[0]).toMatch(new RegExp(`^${orderId}/comprovante-\\d+\\.png$`))
  expect(receipts[1]).toBe(`attach:${JSON.stringify({ p_id: orderId, p_path: receipts[0] })}`)

  await done.getByRole("button", { name: "Acompanhar o pedido" }).click()
  const mine = page.getByRole("dialog", { name: "Meus pedidos" })
  await expect(mine).toContainText("Aguardando a loja conferir o Pix e aceitar.")
  await page.keyboard.press("Escape")

  // O endereço do pedido também foi guardado na loja.
  await expect.poll(() => JSON.stringify(account.profile?.addresses ?? [])).toContain("Rua A")

  // Próximo pedido: o cadastro já está salvo no celular.
  await page.reload()
  await expect(page.getByRole("button", { name: "Olá, Maria" })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole("button", { name: /Meus pedidos \(1\)/ })).toBeVisible()
  await page.getByRole("button", { name: "Adicionar Batata frita ao pedido" }).click()
  await page.getByRole("button", { name: /Ver pedido/ }).click()
  const again = page.getByRole("dialog", { name: "Finalizar pedido" })
  await expect(again.getByText("(11) 98888-7777")).toBeVisible()
  await expect(again.getByRole("radio", { name: /Casa.*Rua A, 10 - Centro/ })).toHaveAttribute("aria-checked", "true")
})

test("returning customer on another phone gets the saved profile back with the e-mail code", async ({ page }) => {
  const account: Account = {
    codes: [],
    saves: [],
    profile: {
      email: "maria@email.com",
      name: "Maria Souza",
      phone: "11988887777",
      addresses: [{ id: "end-1", label: "Casa", address: { cep: "", street: "Rua A", number: "10", complement: "", district: "Centro", city: "São Paulo", reference: "" } }],
    },
  }
  await mockPublic(page, [], [], account)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/cardapio/${organizationId}`)
  await page.getByLabel("Seu e-mail").fill("maria@email.com", { timeout: 20_000 })
  await page.getByRole("button", { name: "Receber código" }).click()
  await page.getByLabel("Código de 6 números").fill("123456")
  await page.getByRole("button", { name: "Confirmar" }).click()
  // Cadastro completo na loja: entra direto, sem pedir nome e WhatsApp.
  await expect(page.getByRole("button", { name: "Olá, Maria" })).toBeVisible()
  await page.getByRole("button", { name: "Adicionar Batata frita ao pedido" }).click()
  await page.getByRole("button", { name: /Ver pedido/ }).click()
  const checkout = page.getByRole("dialog", { name: "Finalizar pedido" })
  await expect(checkout.getByText("(11) 98888-7777")).toBeVisible()
  await expect(checkout.getByRole("radio", { name: /Casa.*Rua A, 10 - Centro/ })).toHaveAttribute("aria-checked", "true")
  await page.keyboard.press("Escape")

  // Sair deste celular: volta para a entrada.
  await page.getByRole("button", { name: "Olá, Maria" }).click()
  const sheet = page.getByRole("dialog", { name: "Meu cadastro" })
  await expect(sheet).toContainText("Cadastro confirmado com maria@email.com")
  await sheet.getByRole("button", { name: "Sair deste celular" }).click()
  await expect(page.getByRole("button", { name: "Receber código" })).toBeVisible()
})

test("tracking link from WhatsApp opens the order", async ({ page }) => {
  await mockPublic(page, [])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/cardapio/${organizationId}?pedido=${orderId}`)
  const mine = page.getByRole("dialog", { name: "Meus pedidos" })
  await expect(mine).toContainText("Pedido #7", { timeout: 20_000 })
  await expect(mine.getByRole("link", { name: "Falar com a loja" })).toHaveAttribute("href", /wa\.me\/5511999990000/)
})

test("closed store shows when it opens and does not take the order", async ({ page }) => {
  menu.home = { ...home, open: false, hours: [{ d: 0, open: "00:00", close: "00:01" }] } as typeof home
  try {
    await mockPublic(page, [])
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`/cardapio/${organizationId}`)
    await page.getByRole("button", { name: /Continuar sem e-mail/ }).click({ timeout: 20_000 })
    await page.getByLabel("Seu nome").fill("Maria Souza")
    await page.getByLabel(/Seu WhatsApp/).fill("11988887777")
    await page.getByRole("button", { name: "Ver o cardápio" }).click()
    await expect(page.getByText(/Fechado agora · abre/)).toBeVisible()
    await page.getByRole("button", { name: "Adicionar Batata frita ao pedido" }).click()
    await page.getByRole("button", { name: /Ver pedido/ }).click()
    const checkout = page.getByRole("dialog", { name: "Finalizar pedido" })
    await expect(checkout).toContainText("A loja está fechada agora")
    await expect(checkout.getByRole("button", { name: /Fazer pedido/ })).toHaveCount(0)
  } finally {
    menu.home = home
  }
})

// ---------------------------------------------------------------- equipe

const homeOrder = {
  id: orderId, branch_id: branchId, channel: "delivery", home_code: 7, table_id: null, table_label: "Delivery",
  customer_name: "Maria Souza", customer_phone: "11988887777", delivery_address: "Rua A, 10 - Centro",
  delivery_details: { street: "Rua A", number: "10", district: "Centro", reference: "Portão azul" }, delivery_fee: 5,
  payment: "pix", change_for: null, notes: "Interfone quebrado",
  items: [{ product_id: "p-fries", quantity: 2, notes: "bem sequinha", name: "Batata frita", option_names: [], unit_price: 18 }],
  total: 41, status: "pending", created_at: now, receipt_path: `${orderId}/comprovante-1.png`, receipt_at: now,
}

test("cashier gets the home order in the PDV, accepts it with the Pix checked and confirms on WhatsApp", async ({ page }) => {
  const calls: Record<string, unknown[]> = { accept_home_order: [], set_home_orders_paused: [] }
  await page.addInitScript(({ userId }) => {
    const t = Math.floor(Date.now() / 1000)
    const token = `${btoa("{\"alg\":\"HS256\",\"typ\":\"JWT\"}")}.${btoa(JSON.stringify({ sub: userId, aud: "authenticated", role: "authenticated", exp: t + 3600, iat: t, email: "dono@example.test", session_id: "test-session" }))}.signature`
    localStorage.setItem("sb-test-auth-token", JSON.stringify({ access_token: token, refresh_token: "test-refresh", token_type: "bearer", expires_in: 3600, expires_at: t + 3600, user: { id: userId, aud: "authenticated", role: "authenticated", email: "dono@example.test", app_metadata: {}, user_metadata: { terms_version: "2026-12-17", privacy_version: "2026-12-17" } } }))
    sessionStorage.setItem("unyx-access-mode", "system")
  }, { userId })
  await page.route("https://test.supabase.co/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    const user = { id: userId, aud: "authenticated", role: "authenticated", email: "dono@example.test", app_metadata: {}, user_metadata: { terms_version: "2026-12-17", privacy_version: "2026-12-17" } }
    if (path.endsWith("/auth/v1/user")) return route.fulfill({ json: user })
    if (path.endsWith("/rest/v1/user_profiles")) {
      return route.fulfill({ json: { id: "33333333-3333-4333-8333-333333333333", auth_user_id: userId, organization_id: organizationId, branch_id: null, name: "Dono", email: "dono@example.test", role: "owner", active: true, custom_permissions: null } })
    }
    if (path.endsWith("/rest/v1/organizations")) {
      return route.fulfill({ json: { id: organizationId, name: "Pizzaria Boa", trade_name: null, document: null, segment: "restaurant", status: "active", plan: "starter", created_at: now, updated_at: now } })
    }
    if (path.endsWith("/rest/v1/branches")) return route.fulfill({ json: [{ id: branchId, organization_id: organizationId, name: "Centro", active: true, created_at: now, updated_at: now }] })
    if (path.endsWith("/rest/v1/restaurant_settings")) {
      return route.fulfill({
        json: {
          branch_id: branchId, online_orders: "off", home_orders: true, home_paused: false, home_delivery: true, home_pickup: true,
          whatsapp: "5511999990000", delivery_fee: 0, free_delivery_over: null, delivery_zones: [{ name: "Centro", fee: 5 }], min_order: 20,
          delivery_eta_min: 45, pickup_eta_min: 20, pay_card: true, pay_cash: true, pay_pix: true, pix_key: "+5511999990000",
          pix_key_type: "phone", pix_name: "Pizzaria Boa", pix_city: "Sao Paulo", hours: [], home_notice: null,
        },
      })
    }
    if (path.endsWith("/rest/v1/restaurant_online_orders")) return route.fulfill({ json: calls.accept_home_order.length ? [] : [homeOrder] })
    if (path.endsWith("/rest/v1/cash_sessions")) {
      return route.fulfill({
        json: [{
          id: "s-1", organization_id: organizationId, branch_id: branchId, post_id: null, user_profile_id: null, employee_id: "e-1",
          opened_at: now, closed_at: null, initial_amount: 100, expected_amount: 100, final_amount: null, difference_amount: null,
          status: "open", notes: null, created_at: now, updated_at: now, operational_posts: { name: "Caixa 1", type: "cashier" },
          user_profiles: { name: "Dono" }, employees: { name: "Ana" },
        }],
      })
    }
    if (path.startsWith("/storage/v1/object/sign/home-order-receipts/")) {
      return route.fulfill({ json: { signedURL: "/object/sign/home-order-receipts/x.png?token=t" } })
    }
    if (path === "/storage/v1/object/sign/home-order-receipts/x.png") {
      return route.fulfill({ contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64") })
    }
    const rpc = path.match(/\/rest\/v1\/rpc\/(\w+)$/)?.[1]
    if (rpc === "pos_verify_operator") return route.fulfill({ json: [{ employee_id: "e-1", name: "Ana" }] })
    if (rpc && rpc in calls) {
      calls[rpc].push(route.request().postDataJSON())
      return route.fulfill({ json: rpc === "accept_home_order" ? "o-x" : null })
    }
    return route.fulfill({ json: [] })
  })

  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/pos/sell")
  const unlock = page.getByRole("dialog", { name: "Liberar PDV" })
  await unlock.getByLabel("Senha do PDV").fill("1234", { timeout: 20_000 })
  await unlock.getByRole("button", { name: "Liberar venda" }).click()
  await expect(unlock).toHaveCount(0)

  // O botão Delivery avisa o pedido novo em qualquer aba.
  await expect(page.getByRole("button", { name: /^Delivery/ })).toContainText("1 novo")
  await page.getByRole("button", { name: /^Delivery/ }).click()
  await expect(page.getByText("Online #7 · Delivery")).toBeVisible()
  await expect(page.getByText("Rua A, 10 - Centro")).toBeVisible()
  await expect(page.getByText(/confira se caiu R\$\s?41,00/)).toBeVisible()
  // Comprovante anexado pelo cliente no cardápio.
  await page.getByRole("button", { name: "Ver comprovante do Pix" }).click()
  const receipt = page.getByRole("dialog", { name: "Comprovante do Pix" })
  await expect(receipt.getByRole("img", { name: "Comprovante do Pix enviado pelo cliente" })).toBeVisible()
  await page.keyboard.press("Escape")
  const received = await page.getByRole("link", { name: /Avisar Maria Souza no WhatsApp/ }).getAttribute("href")
  expect(received).toMatch(/^https:\/\/wa\.me\/5511988887777\?text=/)
  expect(decodeURIComponent(received!.split("text=")[1])).toContain("Recebemos o seu pedido *#7* na Pizzaria Boa")

  await page.getByRole("button", { name: "Pausar pedidos online" }).click()
  await expect.poll(() => calls.set_home_orders_paused).toEqual([{ p_branch: branchId, p_paused: true }])

  await page.getByRole("button", { name: "Aceitar", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Aceitar o pedido online #7?" })
  await dialog.getByRole("checkbox").check()
  await dialog.getByRole("button", { name: "Aceitar e mandar para a cozinha" }).click()
  await expect.poll(() => calls.accept_home_order).toEqual([{ p_id: orderId, p_eta_minutes: 45, p_paid: true }])
  const accepted = page.getByRole("dialog", { name: /Pedido #7 aceito/ })
  const confirm = await accepted.getByRole("link", { name: "Enviar confirmação no WhatsApp" }).getAttribute("href")
  expect(decodeURIComponent(confirm!.split("text=")[1])).toContain("Maria, o seu pedido *#7* foi aceito")
})
