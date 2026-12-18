import { useState } from "react"
import { toast } from "sonner"
import { Bike, Check, Clock, FileText, MapPin, MessageCircle, Phone, ShoppingBag, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useAcceptHomeOrder, useRejectHomeOrder } from "@/hooks/useHomeOrders"
import { cn } from "@/lib/utils"
import { homeReceiptUrl, type HomeOrder } from "@/services/homeOrdersApi"

import { formatBRL } from "../erp/helpers"
import { formatPhone, readDetails } from "./deliveryInfo"
import { homeTrackUrl } from "./menuLinks"
import { useNow } from "./useNow"
import { acceptedMessage, paymentText, receivedMessage, rejectedMessage, waLink } from "./whatsapp"

function minutesAgo(iso: string, now: number) {
  const min = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000))
  return min === 0 ? "agora" : `há ${min} min`
}

const waButton =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"

/**
 * Pedidos feitos pelo cardápio de casa (delivery / retirada) aguardando alguém aceitar.
 * O som e o aviso de pedido novo ficam no PDV (tocam em qualquer aba); aqui é só a fila.
 */
export function HomeOrdersInbox({
  orders,
  orgId,
  store,
  now,
  etaDefaults,
}: {
  orders: HomeOrder[]
  orgId: string
  store: string
  now: number
  etaDefaults: { delivery: number; pickup: number }
}) {
  const [accepting, setAccepting] = useState<HomeOrder | null>(null)
  const [rejecting, setRejecting] = useState<HomeOrder | null>(null)
  // As janelas ficam abertas mesmo depois que o pedido sai da fila (falta mandar o WhatsApp).
  if (orders.length === 0 && !accepting && !rejecting) return null

  return (
    <>
      {orders.length > 0 ? (
        <section className="space-y-2 border-b border-gray-800 bg-violet-950/40 p-3">
          <h2 className="inline-flex items-center gap-2 text-sm font-bold text-violet-200">
            <span className="size-2 animate-pulse rounded-full bg-violet-400" />
            Pedidos online aguardando · {orders.length}
          </h2>
          <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {orders.map((order) => (
              <InboxCard
                key={order.id}
                order={order}
                orgId={orgId}
                store={store}
                now={now}
                onAccept={() => setAccepting(order)}
                onReject={() => setRejecting(order)}
              />
            ))}
          </div>
        </section>
      ) : null}

      {accepting ? (
        <AcceptDialog
          order={accepting}
          orgId={orgId}
          store={store}
          defaultEta={accepting.channel === "delivery" ? etaDefaults.delivery : etaDefaults.pickup}
          onClose={() => setAccepting(null)}
        />
      ) : null}
      {rejecting ? <RejectDialog order={rejecting} store={store} onClose={() => setRejecting(null)} /> : null}
    </>
  )
}

function InboxCard({
  order,
  orgId,
  store,
  now,
  onAccept,
  onReject,
}: {
  order: HomeOrder
  orgId: string
  store: string
  now: number
  onAccept: () => void
  onReject: () => void
}) {
  const isDelivery = order.channel === "delivery"
  const reference = readDetails(order.delivery_details)?.reference
  const subtotal = order.total - order.delivery_fee
  const received = waLink(
    order.customer_phone,
    receivedMessage({
      code: order.home_code,
      store,
      customerName: order.customer_name,
      total: order.total,
      payment: order.payment,
      trackUrl: homeTrackUrl(orgId, order.id),
    }),
  )
  const minutes = Math.floor((now - new Date(order.created_at).getTime()) / 60_000)

  return (
    <article className={cn("flex flex-col gap-2 rounded-xl border-2 bg-gray-900 p-3 text-sm", minutes >= 5 ? "border-red-500" : "border-violet-500")}>
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-violet-300">
            {isDelivery ? <Bike className="size-3.5" /> : <ShoppingBag className="size-3.5" />}
            Online #{order.home_code} · {isDelivery ? "Delivery" : "Retirada"}
          </div>
          <div className="truncate text-base font-bold">{order.customer_name}</div>
        </div>
        <span className={cn("inline-flex shrink-0 items-center gap-1 text-xs", minutes >= 5 ? "font-bold text-red-400" : "text-gray-400")}>
          <Clock className="size-3.5" />
          {minutesAgo(order.created_at, now)}
        </span>
      </header>

      <a href={`tel:${order.customer_phone}`} className="inline-flex items-center gap-1.5 text-gray-300 hover:underline">
        <Phone className="size-3.5" />
        {formatPhone(order.customer_phone)}
      </a>
      {order.delivery_address ? (
        <p className="flex items-start gap-1.5 text-gray-300">
          <MapPin className="mt-0.5 size-3.5 shrink-0" />
          <span>
            {order.delivery_address}
            {reference ? <span className="text-gray-500"> · Ref.: {reference}</span> : null}
          </span>
        </p>
      ) : null}

      <ul className="space-y-0.5 rounded-lg bg-gray-950/60 px-2 py-1.5 text-gray-200">
        {order.items.map((item, i) => (
          <li key={i}>
            <span className="font-semibold tabular-nums">{item.quantity}×</span> {item.name}
            {item.option_names.length ? <span className="text-gray-400"> ({item.option_names.join(", ")})</span> : null}
            {item.notes ? <div className="pl-5 text-xs italic text-yellow-300">Obs.: {item.notes}</div> : null}
          </li>
        ))}
      </ul>
      {order.notes ? <p className="text-xs italic text-yellow-300">Obs. do pedido: {order.notes}</p> : null}

      <div className="space-y-0.5 text-xs text-gray-400">
        <p className="flex justify-between">
          <span>Itens</span>
          <span className="tabular-nums">{formatBRL(subtotal)}</span>
        </p>
        {isDelivery ? (
          <p className="flex justify-between">
            <span>Taxa de entrega</span>
            <span className="tabular-nums">{order.delivery_fee > 0 ? formatBRL(order.delivery_fee) : "grátis"}</span>
          </p>
        ) : null}
        <p className="flex justify-between text-base font-bold text-white">
          <span>Total</span>
          <span className="tabular-nums">{formatBRL(order.total)}</span>
        </p>
      </div>
      <p
        className={cn("rounded-lg px-2 py-1.5 text-xs font-semibold", order.payment === "pix" ? "bg-amber-500/15 text-amber-300" : "bg-gray-800 text-gray-200")}
      >
        {order.payment === "pix"
          ? `Pix pago no pedido: confira se caiu ${formatBRL(order.total)} na conta antes de aceitar.`
          : paymentText(order.payment, order.channel, order.change_for)}
      </p>
      {order.payment === "pix" ? <ReceiptLink path={order.receipt_path ?? null} dark /> : null}

      <div className="mt-auto grid grid-cols-3 gap-1.5 pt-1">
        {received ? (
          <a
            href={received}
            target="_blank"
            rel="noreferrer"
            className={cn(waButton, "px-2")}
            aria-label={`Avisar ${order.customer_name} no WhatsApp que o pedido chegou`}
          >
            <MessageCircle className="size-4" />
            Recebido
          </a>
        ) : (
          <span />
        )}
        <Button type="button" size="sm" variant="outline" className="h-8" onClick={onReject}>
          <X className="size-4" />
          Recusar
        </Button>
        <Button type="button" size="sm" className="h-8 bg-violet-600 hover:bg-violet-500" onClick={onAccept}>
          <Check className="size-4" />
          Aceitar
        </Button>
      </div>
    </article>
  )
}

const ETA_OPTIONS = [10, 15, 20, 25, 30, 40, 45, 50, 60, 75, 90, 120]

function AcceptDialog({
  order,
  orgId,
  store,
  defaultEta,
  onClose,
}: {
  order: HomeOrder
  orgId: string
  store: string
  defaultEta: number
  onClose: () => void
}) {
  const accept = useAcceptHomeOrder()
  const clock = useNow()
  const [eta, setEta] = useState(defaultEta)
  const [pixOk, setPixOk] = useState(false)
  const [etaAt, setEtaAt] = useState<Date | null>(null)
  const [error, setError] = useState<string | null>(null)
  const isPix = order.payment === "pix"
  const options = [...new Set([...ETA_OPTIONS, defaultEta])].sort((a, b) => a - b)

  async function confirm() {
    setError(null)
    try {
      await accept.mutateAsync({
        id: order.id,
        etaMinutes: eta,
        paid: isPix && pixOk,
      })
      setEtaAt(new Date(Date.now() + eta * 60_000))
      toast.success(`Pedido online #${order.home_code} foi para a cozinha.`)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const whatsapp = etaAt
    ? waLink(
        order.customer_phone,
        acceptedMessage(
          {
            code: order.home_code,
            store,
            customerName: order.customer_name,
            type: order.channel,
            total: order.total,
            payment: order.payment,
            trackUrl: homeTrackUrl(orgId, order.id),
          },
          etaAt,
        ),
      )
    : null

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        {etaAt ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Check className="size-5 text-emerald-600" />
                Pedido #{order.home_code} aceito
              </DialogTitle>
              <DialogDescription>Já está na cozinha e na tela Delivery. Agora avise o cliente: o WhatsApp abre com a mensagem pronta.</DialogDescription>
            </DialogHeader>
            {whatsapp ? (
              <a href={whatsapp} target="_blank" rel="noreferrer" onClick={() => window.setTimeout(onClose, 300)} className={cn(waButton, "h-11 text-base")}>
                <MessageCircle className="size-5" />
                Enviar confirmação no WhatsApp
              </a>
            ) : (
              <p className="text-sm text-muted-foreground">O telefone do cliente não serve para WhatsApp. Ligue para {formatPhone(order.customer_phone)}.</p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Fechar
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Aceitar o pedido online #{order.home_code}?</DialogTitle>
              <DialogDescription>
                {order.customer_name} · {order.channel === "delivery" ? "Delivery" : "Retirada"} · {formatBRL(order.total)}. O pedido vai para a cozinha e para
                a impressora.
              </DialogDescription>
            </DialogHeader>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">{order.channel === "delivery" ? "Previsão de entrega" : "Pronto para retirar em"}</span>
              <select
                value={eta}
                onChange={(e) => setEta(Number(e.target.value))}
                className="h-9 w-full rounded-lg border bg-[color:var(--bg-surface)] px-2 text-sm"
              >
                {options.map((m) => (
                  <option key={m} value={m}>
                    {m} minutos (por volta das{" "}
                    {new Date(clock + m * 60_000).toLocaleTimeString("pt-BR", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    )
                  </option>
                ))}
              </select>
            </label>
            {isPix ? <ReceiptLink path={order.receipt_path ?? null} /> : null}
            {isPix ? (
              <label className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
                <input type="checkbox" checked={pixOk} onChange={(e) => setPixOk(e.target.checked)} className="mt-0.5 size-4" />
                <span>
                  Conferi: o Pix de <b>{formatBRL(order.total)}</b> caiu na conta. O pedido fica marcado como <b>já pago</b>.
                  <span className="block text-xs opacity-80">Sem marcar, o pedido segue com o Pix a conferir, para cobrar na entrega.</span>
                </span>
              </label>
            ) : null}
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Voltar
              </Button>
              <Button type="button" disabled={accept.isPending} onClick={() => void confirm()}>
                <Check className="size-4" />
                {accept.isPending ? "Aceitando..." : "Aceitar e mandar para a cozinha"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

const REASONS = ["Fora da área de entrega", "Item esgotado", "Cozinha lotada no momento", "Já vamos fechar", "Pix não identificado"]

function RejectDialog({ order, store, onClose }: { order: HomeOrder; store: string; onClose: () => void }) {
  const reject = useRejectHomeOrder()
  const [reason, setReason] = useState("")
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function confirm() {
    setError(null)
    try {
      await reject.mutateAsync({ id: order.id, reason: reason.trim() || null })
      setDone(true)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const whatsapp = done
    ? waLink(order.customer_phone, rejectedMessage({ code: order.home_code, store, customerName: order.customer_name }, reason.trim() || null))
    : null

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{done ? `Pedido #${order.home_code} recusado` : `Recusar o pedido online #${order.home_code}?`}</DialogTitle>
          <DialogDescription>
            {done ? "O cliente vê no acompanhamento do pedido. Avise também pelo WhatsApp." : "O cliente vê o motivo no acompanhamento do pedido."}
          </DialogDescription>
        </DialogHeader>
        {done ? (
          whatsapp ? (
            <a href={whatsapp} target="_blank" rel="noreferrer" onClick={() => window.setTimeout(onClose, 300)} className={cn(waButton, "h-11 text-base")}>
              <MessageCircle className="size-5" />
              Avisar o cliente no WhatsApp
            </a>
          ) : null
        ) : (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs",
                    reason === r ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
                  )}
                >
                  {r}
                </button>
              ))}
            </div>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value.slice(0, 200))}
              placeholder="Motivo (o cliente vê)"
              aria-label="Motivo da recusa"
              className="h-9 w-full rounded-lg border bg-[color:var(--bg-surface)] px-2.5 text-sm"
            />
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {done ? "Fechar" : "Voltar"}
          </Button>
          {!done ? (
            <Button type="button" variant="destructive" disabled={reject.isPending} onClick={() => void confirm()}>
              {reject.isPending ? "Recusando..." : "Recusar pedido"}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Comprovante do Pix que o cliente anexou no cardápio: abre numa janela com a imagem (ou o PDF). */
function ReceiptLink({ path, dark }: { path: string | null; dark?: boolean }) {
  const [url, setUrl] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  if (!path) {
    return <p className={cn("text-xs", dark ? "text-gray-400" : "text-gray-500")}>Comprovante: ainda não enviado pelo cardápio (pode chegar pelo WhatsApp).</p>
  }
  const pdf = path.toLowerCase().endsWith(".pdf")

  async function show() {
    setLoading(true)
    try {
      setUrl(await homeReceiptUrl(path as string))
      setOpen(true)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void show()}
        disabled={loading}
        className={cn(
          "inline-flex h-8 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-semibold",
          dark ? "bg-amber-500/15 text-amber-200 hover:bg-amber-500/25" : "border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
        )}
      >
        <FileText className="size-4" />
        {loading ? "Abrindo..." : "Ver comprovante do Pix"}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Comprovante do Pix</DialogTitle>
            <DialogDescription>Enviado pelo cliente no cardápio. Confira o valor e o recebedor antes de aceitar.</DialogDescription>
          </DialogHeader>
          {url ? (
            pdf ? (
              <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 font-semibold text-sky-600 underline">
                <FileText className="size-4" />
                Abrir o PDF do comprovante
              </a>
            ) : (
              <img src={url} alt="Comprovante do Pix enviado pelo cliente" className="max-h-[70vh] w-full rounded-lg object-contain" />
            )
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  )
}
