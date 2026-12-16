// App para Windows (pasta desktop/, Electron): o mesmo app web numa janela própria.
// Lá existe window.unyxDesktop e a impressão vai direto para a térmica, sem a janela de impressão.
// No navegador nada disso existe e tudo segue como antes.

interface DesktopBridge {
  printHtml(html: string, thermal: boolean): Promise<boolean>
  printPage(thermal: boolean): Promise<boolean>
  openSettings(): Promise<void>
}

export function desktopBridge(): DesktopBridge | null {
  if (typeof window === "undefined") return null
  return (window as unknown as { unyxDesktop?: DesktopBridge }).unyxDesktop ?? null
}

export const isDesktopApp = () => desktopBridge() !== null

/** Documento de bobina (80 mm): cupom, pedido da cozinha, conta. */
export const isThermalHtml = (html: string) => /size:\s*80mm/i.test(html)

/**
 * Imprime a página atual (CSS de impressão). thermal = cupom na térmica.
 * No app para Windows não há "afterprint" do navegador: ele é disparado aqui ao terminar.
 */
export function printCurrentPage(thermal: boolean) {
  const bridge = desktopBridge()
  if (!bridge) {
    window.print()
    return
  }
  void bridge
    .printPage(thermal)
    .catch(() => false)
    .finally(() => window.dispatchEvent(new Event("afterprint")))
}
