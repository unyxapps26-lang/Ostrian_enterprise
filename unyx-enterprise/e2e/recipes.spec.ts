import { expect, test } from "@playwright/test"

const userId = "11111111-1111-4111-8111-111111111111"
const organizationId = "22222222-2222-4222-8222-222222222222"
const now = "2026-12-12T12:00:00Z"

function product(id: string, name: string, extra: Record<string, unknown>) {
  return {
    id, organization_id: organizationId, branch_id: null, category_id: null, name, description: null, barcode: null,
    sku: null, category: null, brand: null, product_kind: "food", size_label: null, dosage: null, unit: "un", price: 0,
    cost_price: null, stock_quantity: 0, min_stock_quantity: 0, track_inventory: true, allow_fractional_quantity: true,
    perishable: false, prescription_required: false, controlled_substance: false, preparation_time_minutes: null,
    active: true, created_at: now, updated_at: now, ...extra,
  }
}

const products = [
  product("p-burger", "X-Burguer", { price: 30, track_inventory: false }),
  product("p-fries", "Batata frita", { price: 18, track_inventory: false }),
  product("p-meat", "Carne moída", { unit: "kg", cost_price: 40, stock_quantity: 10 }),
  product("p-bread", "Pão de hambúrguer", { cost_price: 1.5, stock_quantity: 100 }),
  product("p-potato", "Batata congelada", { unit: "kg", cost_price: 12, stock_quantity: 20 }),
  product("p-tomato", "Tomate pelado", { unit: "kg", cost_price: 8, stock_quantity: 10, menu_item: false }),
  product("p-sauce", "Molho da casa", { unit: "kg", cost_price: 4, stock_quantity: 2, menu_item: false, product_kind: "retail" }),
]

const recipes = [
  {
    id: "r-burger", product_id: "p-burger", yield_portions: 2, instructions: null, version: 1, active: true, updated_at: now,
    recipe_items: [
      { id: "ri-1", recipe_id: "r-burger", ingredient_id: "p-meat", quantity: 0.3, waste_pct: 10, sort: 10 },
      { id: "ri-2", recipe_id: "r-burger", ingredient_id: "p-bread", quantity: 2, waste_pct: 0, sort: 20 },
    ],
  },
  {
    id: "r-sauce", product_id: "p-sauce", yield_portions: 5, instructions: null, version: 1, active: true, updated_at: now,
    recipe_items: [{ id: "ri-3", recipe_id: "r-sauce", ingredient_id: "p-tomato", quantity: 2.5, waste_pct: 0, sort: 10 }],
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

let saved: Record<string, unknown> | null = null
let posted: Record<string, unknown> | null = null
let produced: Record<string, unknown> | null = null

async function mockRecipes(page: import("@playwright/test").Page) {
  saved = null
  posted = null
  produced = null
  await page.route("https://test.supabase.co/**", async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname
    if (path.endsWith("/auth/v1/user")) {
      return route.fulfill({ json: { id: userId, aud: "authenticated", role: "authenticated", email: "dono@example.test", app_metadata: {}, user_metadata: { terms_version: "2026-12-11", privacy_version: "2026-12-11" } } })
    }
    if (path.endsWith("/rest/v1/user_profiles")) {
      return route.fulfill({ json: { id: "33333333-3333-4333-8333-333333333333", auth_user_id: userId, organization_id: organizationId, branch_id: null, name: "Dono", email: "dono@example.test", role: "owner", active: true, custom_permissions: null } })
    }
    if (path.endsWith("/rest/v1/organizations")) {
      return route.fulfill({ json: { id: organizationId, name: "Restaurante Teste", trade_name: null, document: null, segment: "restaurant", status: "active", plan: "starter", created_at: now, updated_at: now } })
    }
    if (path.endsWith("/rest/v1/products")) {
      if (route.request().method() === "POST") {
        posted = route.request().postDataJSON()
        return route.fulfill({ json: product("p-new", "Novo", posted ?? {}) })
      }
      return route.fulfill({ json: products })
    }
    if (path.endsWith("/rest/v1/recipes")) return route.fulfill({ json: recipes })
    if (path.endsWith("/rest/v1/rpc/produce_preparation")) {
      produced = route.request().postDataJSON()
      return route.fulfill({ json: "batch-1" })
    }
    if (path.endsWith("/rest/v1/rpc/save_recipe")) {
      saved = route.request().postDataJSON()
      return route.fulfill({ json: "r-fries" })
    }
    return route.fulfill({ json: [] })
  })
}

test("restaurant builds a recipe with live cost and sends it to the database", async ({ page }) => {
  await mockRecipes(page)
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/recipes")
  await expect(page.getByRole("heading", { name: "Fichas técnicas" }).first()).toBeVisible({ timeout: 20_000 })

  // Ficha existente: custo da porção R$ 8,10, CMV 27% sobre o preço de R$ 30.
  const burgerRow = page.getByRole("row", { name: /X-Burguer/ })
  await expect(burgerRow).toContainText("R$ 8,10")
  await expect(burgerRow).toContainText("27,0%")
  // Batata frita tem preço e ainda não tem ficha.
  await expect(page.getByText("Pratos sem ficha")).toBeVisible()

  await page.getByRole("button", { name: "Nova ficha" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByPlaceholder("Busque o prato do cardápio").fill("Batata fr")
  await page.getByRole("button", { name: "Batata frita", exact: true }).click()
  await dialog.getByPlaceholder("Ingrediente 1: digite e escolha").fill("congel")
  await page.getByRole("button", { name: "Batata congelada · kg" }).click()
  await dialog.getByLabel("Quantidade do ingrediente 1").fill("0,25")
  await dialog.getByLabel("Perda do ingrediente 1").fill("20")
  // 0,25 kg x 1,2 x R$ 12 = R$ 3,60 por porção; CMV 20% sobre R$ 18.
  await expect(dialog.getByLabel("CMV", { exact: true })).toHaveText("20,0%")
  await expect(dialog.getByLabel("Custo por porção")).toHaveText("R$ 3,60")
  await dialog.getByRole("button", { name: "Salvar ficha" }).click()

  await expect.poll(() => saved).not.toBeNull()
  expect(saved).toMatchObject({
    p_product: "p-fries",
    p_yield: 1,
    p_items: [{ ingredient_id: "p-potato", quantity: 0.25, waste_pct: 20 }],
  })
})

test("recipe comes before the dish: the new dish is registered with the recipe cost and the chosen price", async ({ page }) => {
  await mockRecipes(page)
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/recipes")
  await page.getByRole("button", { name: "Nova ficha" }).click({ timeout: 20_000 })
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("radio", { name: "Prato novo" }).click()
  await dialog.getByPlaceholder("Ex.: Parmegiana da casa").fill("Burger duplo")
  await dialog.getByPlaceholder("Ingrediente 1: digite e escolha").fill("Carne")
  await page.getByRole("button", { name: "Carne moída · kg" }).click()
  await dialog.getByLabel("Quantidade do ingrediente 1").fill("0,3")
  // 0,3 kg x R$ 40 = R$ 12 por porção; CMV alvo 30% → R$ 40,00.
  await expect(dialog.getByText("Preço sugerido: R$ 40,00")).toBeVisible()
  await dialog.getByRole("button", { name: "Usar" }).click()
  await expect(dialog.getByLabel("Preço de venda")).toHaveValue("40")
  await expect(dialog.getByLabel("CMV", { exact: true })).toHaveText("30,0%")
  await dialog.getByRole("button", { name: "Salvar prato e ficha" }).click()

  await expect.poll(() => saved).not.toBeNull()
  expect(posted).toMatchObject({ name: "Burger duplo", price: 40, cost_price: 12, product_kind: "food", menu_item: true })
  expect(saved).toMatchObject({ p_product: "p-new", p_yield: 1, p_items: [{ ingredient_id: "p-meat", quantity: 0.3, waste_pct: 0 }] })
})

test("kitchen preparation: new sauce in grams, used in dishes, and a batch is produced", async ({ page }) => {
  await mockRecipes(page)
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/recipes")

  // Preparo existente: marcado na lista, rende em kg e tem "Produzir".
  const sauceRow = page.getByRole("row", { name: /Molho da casa/ })
  await expect(sauceRow).toContainText("preparo")
  await expect(sauceRow).toContainText("5 kg")
  await sauceRow.getByRole("button", { name: "Produzir" }).click()
  const produce = page.getByRole("dialog", { name: "Produzir Molho da casa" })
  await produce.getByLabel("Quantidade produzida").fill("10")
  // 10 kg = 2 receitas: 5 kg de tomate saem do estoque.
  await expect(produce.getByText("Tomate pelado")).toBeVisible()
  await expect(produce.locator("li", { hasText: "Tomate pelado" })).toContainText("5 kg")
  await produce.getByRole("button", { name: "Registrar produção" }).click()
  await expect.poll(() => produced).toEqual({ p_product: "p-sauce", p_quantity: 10, p_note: null })

  // Preparo novo, com quantidade digitada em gramas.
  await page.getByRole("button", { name: "Nova ficha" }).click()
  const dialog = page.getByRole("dialog", { name: "Nova ficha técnica" })
  await dialog.getByRole("radio", { name: "Preparo novo" }).click()
  await dialog.getByPlaceholder("Ex.: Molho de tomate, Massa de pizza").fill("Massa de pizza")
  await dialog.getByLabel("Rende (kg)").fill("2")
  await dialog.getByPlaceholder("Ingrediente 1: digite e escolha").fill("Tomate")
  await page.getByRole("button", { name: "Tomate pelado · kg" }).click()
  await dialog.getByLabel("Trocar unidade do ingrediente 1").click()
  await dialog.getByLabel("Quantidade do ingrediente 1").fill("500")
  // 0,5 kg x R$ 8 = R$ 4 a receita; rende 2 kg → R$ 2 por kg.
  await expect(dialog.getByText("Custo do preparo:")).toContainText("R$ 2,00")
  await dialog.getByRole("button", { name: "Salvar preparo" }).click()
  await expect.poll(() => saved).not.toBeNull()
  expect(posted).toMatchObject({ name: "Massa de pizza", unit: "kg", menu_item: false, price: 0, track_inventory: true, cost_price: 2 })
  expect(saved).toMatchObject({ p_product: "p-new", p_yield: 2, p_items: [{ ingredient_id: "p-tomato", quantity: 0.5, waste_pct: 0 }] })
})

test("a dish can use a preparation as ingredient", async ({ page }) => {
  await mockRecipes(page)
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto("/app/recipes")
  await page.getByRole("button", { name: "Nova ficha" }).click({ timeout: 20_000 })
  const dialog = page.getByRole("dialog")
  await dialog.getByPlaceholder("Busque o prato do cardápio").fill("Batata fr")
  await page.getByRole("button", { name: "Batata frita", exact: true }).click()
  await dialog.getByPlaceholder("Ingrediente 1: digite e escolha").fill("Molho")
  await page.getByRole("button", { name: "Molho da casa · preparo · kg" }).click()
  await dialog.getByLabel("Quantidade do ingrediente 1").fill("0,1")
  await expect(dialog.getByLabel("Custo por porção")).toHaveText("R$ 0,40")
})
