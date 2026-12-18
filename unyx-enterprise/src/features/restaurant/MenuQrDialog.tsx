import { useEffect, useState } from "react"
import QRCode from "qrcode"
import { Bike, Copy, ExternalLink, Printer, QrCode, RefreshCw, Settings2, Smartphone } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { useHomeSettings } from "@/hooks/useHomeOrders"
import {
  useOnlineOrdersMode,
  useResetTableQr,
  useRestaurantBranch,
  useSaveOnlineOrdersMode,
  useTableQrTokens,
} from "@/hooks/useTables"
import type { OnlineOrdersMode } from "@/services/tablesApi"

import { escapeHtml, printHtml } from "../frontstore/formPrint"
import { HomeOrdersSettingsDialog } from "./HomeOrdersSettingsDialog"
import { MenuBrandingSection } from "./MenuBrandingSection"
import { publicMenuUrl } from "./menuLinks"

const MODES: Array<{ value: OnlineOrdersMode; label: string; help: string }> = [
  { value: "off", label: "Desligado: só mostra o cardápio", help: "O cliente vê o cardápio e faz o pedido com o garçom." },
  {
    value: "approve",
    label: "Cliente pede, o garçom aceita",
    help: "O pedido aparece na tela Mesas e só vai para a cozinha depois que alguém aceitar.",
  },
  {
    value: "auto",
    label: "Cliente pede e vai direto para a cozinha",
    help: "A tela Mesas aceita sozinha os pedidos assim que chegam (precisa estar aberta em algum aparelho).",
  },
]

const CARD_STYLES = `
  @page { size: A6 portrait; margin: 8mm; }
  body { font-family: Arial, Helvetica, sans-serif; color: #000; text-align: center; margin: 0; }
  .card { page-break-after: always; break-after: page; }
  .card:last-child { page-break-after: auto; break-after: auto; }
  h1 { font-size: 20px; margin: 0 0 2mm; }
  h2 { font-size: 28px; margin: 2mm 0; }
  p { font-size: 14px; margin: 2mm 0; font-weight: 700; }
  img { width: 76mm; height: 76mm; }`

/** Cartões para as mesas: nome da casa, mesa (se houver), QR Code grande e a instrução. */
function qrCardsHtml(store: string, cards: Array<{ qr: string; table?: string; ordering: boolean }>) {
  const body = cards
    .map(
      (c) => `<div class="card">
    <h1>${escapeHtml(store)}</h1>
    ${c.table ? `<h2>Mesa ${escapeHtml(c.table)}</h2>` : ""}
    <p>${c.ordering ? "CARDÁPIO E PEDIDO PELO CELULAR" : "CARDÁPIO DIGITAL"}</p>
    <img src="${c.qr}" alt="QR Code" />
    <p>Aponte a câmera do celular</p>
  </div>`
    )
    .join("")
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Cardápio digital</title><style>${CARD_STYLES}</style></head><body>${body}</body></html>`
}

const toQr = (url: string) => QRCode.toDataURL(url, { width: 600, margin: 1, errorCorrectionLevel: "M" })

export function MenuQrDialog({ orgId, store, onClose }: { orgId: string; store: string; onClose: () => void }) {
  const { branchId } = useRestaurantBranch()
  const url = publicMenuUrl(orgId, branchId ? `filial=${branchId}` : "")
  const [qr, setQr] = useState<string | null>(null)
  const mode = useOnlineOrdersMode(branchId)
  const saveMode = useSaveOnlineOrdersMode()
  const ordering = mode.data === "approve" || mode.data === "auto"
  const tables = useTableQrTokens(branchId, ordering)
  const resetQr = useResetTableQr()
  const [printing, setPrinting] = useState(false)
  const [homeOpen, setHomeOpen] = useState(false)
  const homeSettings = useHomeSettings(branchId)
  const homeOn = Boolean(homeSettings.data?.home_orders)

  useEffect(() => {
    let alive = true
    void toQr(url).then((data) => alive && setQr(data))
    return () => {
      alive = false
    }
  }, [url])

  const tableUrl = (token: string) => publicMenuUrl(orgId, `mesa=${token}`)

  async function printTables(list: Array<{ label: string; qr_token: string }>) {
    setPrinting(true)
    try {
      const cards = await Promise.all(list.map(async (t) => ({ qr: await toQr(tableUrl(t.qr_token)), table: t.label, ordering: true })))
      printHtml(qrCardsHtml(store, cards))
    } finally {
      setPrinting(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <QrCode className="size-5" />
            Cardápio digital
          </DialogTitle>
          <DialogDescription>
            O cliente aponta a câmera para o QR Code e vê o cardápio com fotos e preços, sem baixar nada. Itens e seções marcados
            como "Ocultar do cardápio digital" não aparecem; o que estiver esgotado hoje aparece apagado.
          </DialogDescription>
        </DialogHeader>

        <MenuBrandingSection orgId={orgId} store={store} />

        <section className="space-y-2 rounded-lg border p-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Smartphone className="size-4" />
            Pedido pelo celular
          </h3>
          {!branchId ? (
            <p className="text-xs text-muted-foreground">Escolha a filial no topo da tela para configurar.</p>
          ) : mode.data === null ? (
            <p className="text-xs text-amber-700 dark:text-amber-300">
              Ainda não liberado: rode o script restaurant_online_orders.sql no Supabase.
            </p>
          ) : (
            <>
              <Select
                aria-label="Pedido pelo celular"
                value={mode.data ?? "off"}
                disabled={mode.isLoading || saveMode.isPending}
                onValueChange={(value) => {
                  if (!branchId) return
                  saveMode.mutate(
                    { branchId, mode: value as OnlineOrdersMode },
                    { onSuccess: () => toast.success("Configuração salva.") }
                  )
                }}
                options={MODES.map((m) => ({ value: m.value, label: m.label }))}
              />
              <p className="text-xs text-muted-foreground">{MODES.find((m) => m.value === (mode.data ?? "off"))?.help}</p>
            </>
          )}
        </section>

        <section className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center gap-2">
            <h3 className="flex flex-1 items-center gap-2 text-sm font-semibold">
              <Bike className="size-4" />
              Pedidos de casa (delivery e retirada)
            </h3>
            <span className={homeOn ? "rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800" : "rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"}>
              {homeOn ? (homeSettings.data?.home_paused ? "Pausado" : "Ligado") : "Desligado"}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            O cliente pede pelo link do cardápio (Instagram, WhatsApp, Google), escolhe entrega ou retirada e paga com cartão, dinheiro ou Pix. O pedido
            chega com som na tela Delivery do PDV e também no WhatsApp da loja.
          </p>
          {!branchId ? (
            <p className="text-xs text-muted-foreground">Escolha a filial no topo da tela para configurar.</p>
          ) : (
            <Button type="button" variant={homeOn ? "outline" : "default"} onClick={() => setHomeOpen(true)}>
              <Settings2 className="size-4" />
              {homeOn ? "Configurar pedidos de casa" : "Ligar pedidos de casa"}
            </Button>
          )}
        </section>

        {ordering ? (
          <section className="space-y-2 rounded-lg border p-3">
            <div className="flex items-center gap-2">
              <h3 className="flex-1 text-sm font-semibold">QR Code de cada mesa</h3>
              <Button
                type="button"
                size="sm"
                disabled={printing || !tables.data?.length}
                title={!tables.data?.length ? "Cadastre as mesas na tela Mesas" : undefined}
                onClick={() => void printTables(tables.data ?? [])}
              >
                <Printer className="size-4" />
                Imprimir todas
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Para pedir, o cliente precisa ler o QR da própria mesa: o pedido já chega com o número dela.
            </p>
            {tables.isError ? <p className="text-xs text-red-600">{(tables.error as Error).message}</p> : null}
            {tables.data?.length === 0 ? <p className="text-xs text-muted-foreground">Nenhuma mesa cadastrada.</p> : null}
            <div className="max-h-56 divide-y overflow-y-auto rounded-md border">
              {(tables.data ?? []).map((t) => (
                <div key={t.id} className="flex items-center gap-1 px-2 py-1 text-sm">
                  <span className="flex-1 font-medium">Mesa {t.label}</span>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Abrir o cardápio da mesa ${t.label}`} asChild>
                    <a href={tableUrl(t.qr_token)} target="_blank" rel="noreferrer">
                      <ExternalLink className="size-4" />
                    </a>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Imprimir o QR da mesa ${t.label}`}
                    disabled={printing}
                    onClick={() => void printTables([t])}
                  >
                    <Printer className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Trocar o QR da mesa ${t.label}`}
                    title="Gera um QR novo; o antigo para de funcionar (use se alguém levou o cartão)"
                    disabled={resetQr.isPending}
                    onClick={() => {
                      if (window.confirm(`Trocar o QR da mesa ${t.label}? O cartão antigo para de funcionar.`)) resetQr.mutate(t.id)
                    }}
                  >
                    <RefreshCw className="size-4" />
                  </Button>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <section className="space-y-2 rounded-lg border p-3">
          <h3 className="text-sm font-semibold">
            {homeOn ? "Link e QR do cardápio (pedidos de casa: redes sociais, panfleto, vitrine)" : ordering ? "QR geral (só ver o cardápio: balcão, vitrine, redes sociais)" : "QR do cardápio"}
          </h3>
          <div className="flex justify-center">
            {qr ? <img src={qr} alt="QR Code do cardápio" className="size-44 rounded-lg border" /> : <div className="size-44 animate-pulse rounded-lg bg-muted" />}
          </div>
          <div className="flex gap-2">
            <Input readOnly value={url} aria-label="Endereço do cardápio" onFocus={(e) => e.target.select()} />
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Copiar endereço"
              onClick={() => void navigator.clipboard.writeText(url).then(() => toast.success("Endereço copiado."))}
            >
              <Copy className="size-4" />
            </Button>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" asChild>
              <a href={url} target="_blank" rel="noreferrer">
                <ExternalLink className="size-4" />
                Ver como o cliente
              </a>
            </Button>
            <Button type="button" disabled={!qr} onClick={() => qr && printHtml(qrCardsHtml(store, [{ qr, ordering: false }]))}>
              <Printer className="size-4" />
              Imprimir para as mesas
            </Button>
          </div>
        </section>
      </DialogContent>
      {homeOpen && branchId ? <HomeOrdersSettingsDialog orgId={orgId} branchId={branchId} onClose={() => setHomeOpen(false)} /> : null}
    </Dialog>
  )
}
