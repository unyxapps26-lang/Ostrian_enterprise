// Ostrian Enterprise para Windows (Electron).
// Abre o MESMO app web publicado (atualiza sozinho a cada deploy) numa janela própria e
// acrescenta o que o navegador não faz: impressão direta na térmica, abrir com o Windows
// e abrir direto numa tela (PDV, Mesas, Cozinha).

const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require("electron")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")

const DEFAULT_URL = "https://ostrian.com.br/"
const OLD_URLS = ["https://unyxapps26-lang.github.io/unyx_enterprise/", "https://unyxapps26-lang.github.io/Ostrian_enterprise/"]

const PAGES = {
  inicio: { label: "Início", path: "app" },
  pdv: { label: "PDV", path: "app/pos/sell" },
  mesas: { label: "Mesas", path: "app/pos/tables" },
  cozinha: { label: "Cozinha", path: "app/pos/kitchen" },
}

// ---------------------------------------------------------------- configuração (fica na pasta do usuário)

const configFile = () => path.join(app.getPath("userData"), "config.json")
const DEFAULT_CONFIG = { url: DEFAULT_URL, startPage: "inicio", thermalPrinter: "", silentThermal: true, fullscreen: false }

/** O app se chamava "Unyx Enterprise": traz a configuração antiga (impressora etc.) na primeira abertura. */
function migrateOldConfig() {
  const old = path.join(app.getPath("appData"), "Unyx Enterprise", "config.json")
  if (fs.existsSync(configFile()) || !fs.existsSync(old)) return
  try {
    fs.mkdirSync(path.dirname(configFile()), { recursive: true })
    fs.copyFileSync(old, configFile())
  } catch {
    // sem a configuração antiga, segue com a padrão
  }
}

function readConfig() {
  migrateOldConfig()
  try {
    const saved = { ...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(configFile(), "utf8")) }
    // Endereços antigos (github.io) passam para o domínio próprio.
    if (OLD_URLS.includes(saved.url)) saved.url = DEFAULT_URL
    return saved
  } catch {
    return { ...DEFAULT_CONFIG }
  }
}

function writeConfig(next) {
  fs.mkdirSync(path.dirname(configFile()), { recursive: true })
  fs.writeFileSync(configFile(), JSON.stringify(next, null, 2))
}

let config = DEFAULT_CONFIG

/** --url=... (desenvolvimento) vence a configuração. */
function baseUrl() {
  const arg = process.argv.find((a) => a.startsWith("--url="))
  const url = arg ? arg.slice(6) : config.url || DEFAULT_URL
  return url.endsWith("/") ? url : `${url}/`
}

/** --pagina=cozinha abre direto na Cozinha (bom para atalhos: um para o caixa, outro para a cozinha). */
function pageFromArgs(argv) {
  const arg = argv.find((a) => a.startsWith("--pagina="))
  const key = arg ? arg.slice(9).toLowerCase() : null
  return key && PAGES[key] ? key : null
}

const pageUrl = (key) => new URL(PAGES[key]?.path ?? PAGES.inicio.path, baseUrl()).toString()
const sameApp = (url) => {
  try {
    return new URL(url).origin === new URL(baseUrl()).origin
  } catch {
    return false
  }
}

// ---------------------------------------------------------------- janelas

function createWindow(pageKey) {
  const win = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 1024,
    minHeight: 640,
    title: "Ostrian Enterprise",
    icon: path.join(__dirname, "build", "icon.png"),
    autoHideMenuBar: true,
    fullscreen: Boolean(config.fullscreen),
    backgroundColor: "#ffffff",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  })

  win.loadURL(pageUrl(pageKey || config.startPage))

  // Sem internet ou site fora do ar: mostra uma tela para tentar de novo.
  win.webContents.on("did-fail-load", (_event, code, description, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return // -3 = navegação cancelada
    win.loadFile(path.join(__dirname, "offline.html"), { query: { retry: url || pageUrl(config.startPage), error: description } })
  })

  // Links de fora do app (WhatsApp, mapas, tel:) abrem no navegador do Windows.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url === "about:blank" || sameApp(url)) {
      return { action: "allow", overrideBrowserWindowOptions: { autoHideMenuBar: true, icon: path.join(__dirname, "build", "icon.png") } }
    }
    if (/^(https?|mailto|tel|whatsapp):/i.test(url)) void shell.openExternal(url)
    return { action: "deny" }
  })
  win.webContents.on("will-navigate", (event, url) => {
    if (sameApp(url) || url.startsWith("file:")) return
    event.preventDefault()
    if (/^(https?|mailto|tel|whatsapp):/i.test(url)) void shell.openExternal(url)
  })

  return win
}

function focusedOrFirst() {
  return BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w !== settingsWindow) ?? null
}

let settingsWindow = null
function openSettings() {
  if (settingsWindow && !settingsWindow.isDestroyed()) return settingsWindow.focus()
  settingsWindow = new BrowserWindow({
    width: 560,
    height: 620,
    resizable: false,
    minimizable: false,
    title: "Configurações · Ostrian Enterprise",
    icon: path.join(__dirname, "build", "icon.png"),
    autoHideMenuBar: true,
    parent: focusedOrFirst() ?? undefined,
    webPreferences: { preload: path.join(__dirname, "settings-preload.js"), contextIsolation: true, sandbox: true },
  })
  settingsWindow.setMenu(null)
  settingsWindow.loadFile(path.join(__dirname, "settings.html"))
  settingsWindow.on("closed", () => (settingsWindow = null))
}

// ---------------------------------------------------------------- impressão

/** Térmica: silenciosa na impressora escolhida (ou na padrão do Windows); o resto abre a janela de impressão. */
function printOptions(thermal) {
  if (!thermal) return { silent: false, printBackground: true }
  return {
    silent: Boolean(config.silentThermal),
    deviceName: config.thermalPrinter || undefined,
    printBackground: true,
    margins: { marginType: "none" },
  }
}

function print(webContents, thermal) {
  return new Promise((resolve) => {
    webContents.print(printOptions(thermal), (success, reason) => {
      if (!success && reason && reason !== "cancelled") console.error("Falha ao imprimir:", reason)
      resolve(success)
    })
  })
}

ipcMain.handle("unyx:print-html", async (_event, html, thermal) => {
  if (typeof html !== "string" || html.length > 20_000_000) return false
  // Arquivo temporário: aguenta páginas grandes (ex.: QR de todas as mesas) melhor que data: URL.
  const file = path.join(os.tmpdir(), `unyx-print-${process.pid}-${Date.now()}.html`)
  fs.writeFileSync(file, html, "utf8")
  const win = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } })
  try {
    await win.loadFile(file)
    return await print(win.webContents, Boolean(thermal))
  } finally {
    win.destroy()
    fs.rm(file, { force: true }, () => undefined)
  }
})

ipcMain.handle("unyx:print-page", (event, thermal) => print(event.sender, Boolean(thermal)))
ipcMain.handle("unyx:open-settings", () => openSettings())

// ---------------------------------------------------------------- tela de configurações

ipcMain.handle("settings:load", async () => {
  const win = focusedOrFirst() ?? settingsWindow
  const printers = win ? await win.webContents.getPrintersAsync() : []
  return {
    config,
    defaultUrl: DEFAULT_URL,
    pages: Object.entries(PAGES).map(([key, p]) => ({ key, label: p.label })),
    printers: printers.map((p) => ({ name: p.name, label: p.displayName || p.name, isDefault: p.isDefault })),
    openAtLogin: app.getLoginItemSettings().openAtLogin,
    version: app.getVersion(),
  }
})

ipcMain.handle("settings:save", (_event, next) => {
  const urlChanged = next.url !== config.url
  config = {
    url: typeof next.url === "string" && /^https?:\/\//.test(next.url) ? next.url : DEFAULT_URL,
    startPage: PAGES[next.startPage] ? next.startPage : "inicio",
    thermalPrinter: typeof next.thermalPrinter === "string" ? next.thermalPrinter : "",
    silentThermal: next.silentThermal !== false,
    fullscreen: Boolean(next.fullscreen),
  }
  writeConfig(config)
  app.setLoginItemSettings({ openAtLogin: Boolean(next.openAtLogin) })
  if (urlChanged) for (const w of BrowserWindow.getAllWindows()) if (w !== settingsWindow) w.loadURL(pageUrl(config.startPage))
  return true
})

ipcMain.handle("settings:test-print", async () => {
  const now = new Date().toLocaleString("pt-BR")
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: 80mm auto; margin: 0; }
    body { font-family: Arial, sans-serif; font-weight: 700; width: 72mm; padding: 0 2mm 8mm; font-size: 14px; }
    h1 { font-size: 18px; text-align: center; }
  </style></head><body><h1>OSTRIAN ENTERPRISE</h1><p>Teste de impressão</p><p>${now}</p><p>Impressora: ${config.thermalPrinter || "padrão do Windows"}</p></body></html>`
  const win = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } })
  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    return await print(win.webContents, true)
  } finally {
    win.destroy()
  }
})

// ---------------------------------------------------------------- menu (Alt mostra a barra)

function buildMenu() {
  const openIn = (key, newWindow) => () => {
    if (newWindow) return createWindow(key)
    const win = focusedOrFirst()
    if (win) win.loadURL(pageUrl(key))
    else createWindow(key)
  }
  const template = [
    {
      label: "Ostrian",
      submenu: [
        { label: "Ir para", submenu: Object.entries(PAGES).map(([key, p]) => ({ label: p.label, click: openIn(key, false) })) },
        { label: "Nova janela", submenu: Object.entries(PAGES).map(([key, p]) => ({ label: p.label, click: openIn(key, true) })) },
        { type: "separator" },
        { label: "Configurações e impressora...", accelerator: "CmdOrCtrl+,", click: openSettings },
        { type: "separator" },
        { role: "quit", label: "Sair" },
      ],
    },
    {
      label: "Exibir",
      submenu: [
        { role: "reload", label: "Recarregar" },
        { role: "forceReload", label: "Recarregar sem cache" },
        { type: "separator" },
        { role: "zoomIn", label: "Aumentar" },
        { role: "zoomOut", label: "Diminuir" },
        { role: "resetZoom", label: "Tamanho normal" },
        { type: "separator" },
        { role: "togglefullscreen", label: "Tela cheia" },
        { role: "toggleDevTools", label: "Ferramentas do desenvolvedor" },
      ],
    },
    {
      label: "Ajuda",
      submenu: [
        {
          label: "Sobre",
          click: () =>
            dialog.showMessageBox({
              type: "info",
              title: "Ostrian Enterprise",
              message: `Ostrian Enterprise ${app.getVersion()}`,
              detail: `Endereço: ${baseUrl()}\nConfigurações: ${configFile()}`,
            }),
        },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

// ---------------------------------------------------------------- início

// Uma instância só: abrir o atalho de novo (ex.: "--pagina=cozinha") abre outra janela nela.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on("second-instance", (_event, argv) => {
    const key = pageFromArgs(argv)
    if (key) return createWindow(key)
    const win = focusedOrFirst()
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    } else createWindow(null)
  })

  app.whenReady().then(() => {
    config = readConfig()
    buildMenu()
    createWindow(pageFromArgs(process.argv))
    app.on("activate", () => BrowserWindow.getAllWindows().length === 0 && createWindow(null))
  })

  app.on("window-all-closed", () => app.quit())
}
