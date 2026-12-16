// Ponte entre o app web e o Windows. O app web só usa isto se existir (no navegador não existe).
const { contextBridge, ipcRenderer } = require("electron")

contextBridge.exposeInMainWorld("unyxDesktop", {
  /** Imprime um documento HTML; thermal = direto na térmica, sem janela. */
  printHtml: (html, thermal) => ipcRenderer.invoke("unyx:print-html", html, Boolean(thermal)),
  /** Imprime a página atual (usa o CSS de impressão dela). */
  printPage: (thermal) => ipcRenderer.invoke("unyx:print-page", Boolean(thermal)),
  openSettings: () => ipcRenderer.invoke("unyx:open-settings"),
})
