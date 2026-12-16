import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import type { RestaurantTable, TableServiceType } from "@/services/tablesApi"

import { Field, FormError } from "../erp/ui"
/** Horário padrão da retirada (30 min) ou da entrega (45 min), no formato do campo time (HH:MM). */
function defaultPickupTime(minutes = 30) {
  const date = new Date(Date.now() + minutes * 60000)
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`
}

/** Hoje no horário escolhido; se o horário já passou há mais de 1 h, entende que é amanhã. */
function pickupIso(time: string) {
  const [h, m] = time.split(":").map(Number)
  const date = new Date()
  date.setHours(h || 0, m || 0, 0, 0)
  if (date.getTime() < Date.now() - 60 * 60000) date.setDate(date.getDate() + 1)
  return date.toISOString()
}

export type OpenInput = {
  guests: number
  customerName: string | null
  customerPhone: string | null
  pickupAt: string | null
  address?: string | null
  deliveryFee?: number
}

export function OpenOrderDialog({
  type,
  table,
  pending,
  onCancel,
  onConfirm,
}: {
  type: TableServiceType
  table: RestaurantTable | null
  pending: boolean
  onCancel: () => void
  onConfirm: (input: OpenInput) => Promise<void>
}) {
  const isDelivery = type === "delivery"
  const [address, setAddress] = useState("")
  const [fee, setFee] = useState("")
  const [guests, setGuests] = useState(table ? Math.min(table.seats, 2) : 1)
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [time, setTime] = useState(() => defaultPickupTime(type === "delivery" ? 45 : 30))
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    setError(null)
    if ((type === "pickup" || isDelivery) && (!name.trim() || !phone.trim())) {
      setError(isDelivery ? "Informe o nome e o telefone do cliente." : "Informe o nome e o telefone de quem vai retirar.")
      return
    }
    if (isDelivery && address.trim().length < 5) {
      setError("Informe o endereço de entrega.")
      return
    }
    const feeValue = fee.trim() ? Number(fee.replace(",", ".")) : 0
    if (isDelivery && (!Number.isFinite(feeValue) || feeValue < 0)) {
      setError("Taxa de entrega inválida.")
      return
    }
    try {
      await onConfirm({
        guests: type === "table" ? Math.max(1, guests) : 1,
        customerName: name.trim() || null,
        customerPhone: type === "pickup" || isDelivery ? phone.trim() : null,
        pickupAt: type === "pickup" || isDelivery ? pickupIso(time) : null,
        address: isDelivery ? address.trim() : null,
        deliveryFee: isDelivery ? feeValue : 0,
      })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const title =
    type === "table"
      ? `Abrir mesa ${table?.label ?? ""}`
      : type === "pickup"
        ? "Pedido para retirada"
        : isDelivery
          ? "Pedido de delivery"
          : "Pedido de balcão"
  const description =
    type === "table"
      ? "Abre a comanda da mesa para lançar os pedidos."
      : type === "pickup"
        ? "Cliente encomenda agora e passa para buscar no horário combinado."
        : isDelivery
          ? "Entrega no endereço do cliente. A taxa de entrega já entra na conta."
          : "Gera uma senha do dia. Quando ficar pronto, chame a senha no balcão."

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          {type === "table" ? (
            <Field label="Pessoas">
              <Input autoFocus type="number" min={1} max={99} value={guests} onChange={(e) => setGuests(Number(e.target.value) || 1)} />
            </Field>
          ) : (
            <Field label={type === "pickup" || isDelivery ? "Nome do cliente" : "Nome do cliente (opcional)"}>
              <Input autoFocus placeholder="Ex.: João" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
          )}
          {type === "pickup" || isDelivery ? (
            <>
              <Field label="Telefone">
                <Input type="tel" placeholder="(11) 90000-0000" maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} />
              </Field>
              {isDelivery ? (
                <>
                  <Field label="Endereço de entrega">
                    <Input
                      placeholder="Rua, número, bairro, complemento"
                      maxLength={300}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                    />
                  </Field>
                  <Field label="Taxa de entrega (R$)">
                    <Input inputMode="decimal" placeholder="0,00" value={fee} onChange={(e) => setFee(e.target.value)} />
                  </Field>
                </>
              ) : null}
              <Field label={isDelivery ? "Entregar até" : "Horário da retirada"}>
                <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              </Field>
            </>
          ) : null}
          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              Voltar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Abrindo..." : type === "table" ? "Abrir comanda" : "Abrir pedido"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
