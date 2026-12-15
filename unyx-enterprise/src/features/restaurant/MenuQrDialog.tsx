import { useEffect, useState } from "react"
import QRCode from "qrcode"
import { Copy, ExternalLink, Printer, QrCode } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"

import { escapeHtml, printHtml } from "../frontstore/formPrint"

/** Endereço público do cardápio (abre sem login). */
function publicMenuUrl(orgId: string, branchId: string | null) {
  const base = `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, "")}`
  return `${base}/cardapio/${orgId}${branchId ? `?filial=${branchId}` : ""}`
}

/** Cartão para a mesa: nome da casa, QR Code grande e a instrução. */
function qrCardHtml(store: string, qr: string) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Cardápio digital</title><style>
    @page { size: A6 portrait; margin: 8mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #000; text-align: center; margin: 0; }
    h1 { font-size: 20px; margin: 0 0 2mm; }
    p { font-size: 14px; margin: 2mm 0; font-weight: 700; }
    img { width: 80mm; height: 80mm; }
  </style></head><body>
    <h1>${escapeHtml(store)}</h1>
    <p>CARDÁPIO DIGITAL</p>
    <img src="${qr}" alt="QR Code do cardápio" />
    <p>Aponte a câmera do celular</p>
  </body></html>`
}

export function MenuQrDialog({ orgId, branchId, store, onClose }: { orgId: string; branchId: string | null; store: string; onClose: () => void }) {
  const url = publicMenuUrl(orgId, branchId)
  const [qr, setQr] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void QRCode.toDataURL(url, { width: 600, margin: 1, errorCorrectionLevel: "M" }).then((data) => alive && setQr(data))
    return () => {
      alive = false
    }
  }, [url])

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <QrCode className="size-5" />
            Cardápio digital
          </DialogTitle>
          <DialogDescription>
            O cliente aponta a câmera para o QR Code da mesa e vê o cardápio com fotos e preços, sem baixar nada. O que estiver
            esgotado hoje aparece riscado.
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-center">
          {qr ? <img src={qr} alt="QR Code do cardápio" className="size-56 rounded-lg border" /> : <div className="size-56 animate-pulse rounded-lg bg-muted" />}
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
          <Button type="button" disabled={!qr} onClick={() => qr && printHtml(qrCardHtml(store, qr))}>
            <Printer className="size-4" />
            Imprimir para as mesas
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
