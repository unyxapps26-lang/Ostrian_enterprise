import { useEffect, useState } from "react"
import { Banknote, CheckCircle2, CreditCard, MapPin, QrCode, Search, UserRound } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { findDeliveryCustomer } from "@/services/tablesApi"
import { formatCep, lookupCep, normalizeCep } from "@/services/viaCep"

import { parseDecimal } from "../erp/helpers"
import { Field, FormError } from "../erp/ui"
import {
  addressProblem,
  composeAddress,
  DELIVERY_PAYMENTS,
  EMPTY_DETAILS,
  formatPhone,
  phoneDigits,
  readDetails,
  type DeliveryDetails,
  type DeliveryPayment,
} from "./deliveryInfo"

export interface DeliveryInput {
  customerName: string
  customerPhone: string
  address: string
  details: DeliveryDetails
  deliveryFee: number
  pickupAt: string
  payment: DeliveryPayment
  changeFor: number | null
  notes: string | null
}

const PAYMENT_ICON: Record<DeliveryPayment, typeof Banknote> = {
  cash: Banknote,
  pix: QrCode,
  credit: CreditCard,
  debit: CreditCard,
  paid: CheckCircle2,
}

/** Horário padrão da entrega (45 min), no formato do campo time (HH:MM). */
function defaultTime(minutes = 45) {
  const date = new Date(Date.now() + minutes * 60000)
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`
}

/** Hoje no horário escolhido; se já passou há mais de 1 h, entende que é amanhã. */
function timeIso(time: string) {
  const [h, m] = time.split(":").map(Number)
  const date = new Date()
  date.setHours(h || 0, m || 0, 0, 0)
  if (date.getTime() < Date.now() - 60 * 60000) date.setDate(date.getDate() + 1)
  return date.toISOString()
}

/**
 * Pedido de delivery completo: cliente (busca pelo telefone), endereço em campos com CEP,
 * taxa, horário, forma de pagamento com troco e observação.
 */
export function DeliveryOrderDialog({
  branchId,
  pending,
  onCancel,
  onConfirm,
}: {
  branchId: string | null
  pending: boolean
  onCancel: () => void
  onConfirm: (input: DeliveryInput) => Promise<void>
}) {
  const [phone, setPhone] = useState("")
  const [name, setName] = useState("")
  const [details, setDetails] = useState<DeliveryDetails>(EMPTY_DETAILS)
  const [fee, setFee] = useState("")
  const [time, setTime] = useState(() => defaultTime())
  const [payment, setPayment] = useState<DeliveryPayment | null>(null)
  const [changeFor, setChangeFor] = useState("")
  const [notes, setNotes] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [found, setFound] = useState<string | null>(null)
  const [cepState, setCepState] = useState<"idle" | "loading" | "error">("idle")

  const set = (key: keyof DeliveryDetails, value: string) => setDetails((d) => ({ ...d, [key]: value }))

  // Cliente que já pediu: preenche nome e endereço pelo telefone (só o que estiver vazio).
  useEffect(() => {
    if (!branchId || phoneDigits(phone).length < 10) return
    let alive = true
    const timer = window.setTimeout(() => {
      void findDeliveryCustomer(branchId, phone).then((hit) => {
        if (!alive || !hit || (!hit.name && !hit.address)) return
        const saved = readDetails(hit.details)
        setName((current) => current || hit.name || "")
        setDetails((current) => {
          if (current.street.trim()) return current
          if (saved) return saved
          return hit.address ? { ...current, street: hit.address } : current
        })
        setFound(hit.name ? `Cliente já pediu antes: ${hit.name}. Endereço preenchido, confira.` : "Endereço do último pedido preenchido, confira.")
      })
    }, 400)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [branchId, phone])

  async function onCep(value: string) {
    set("cep", formatCep(value))
    if (normalizeCep(value).length !== 8) return
    setCepState("loading")
    try {
      const a = await lookupCep(value)
      setDetails((d) => ({
        ...d,
        cep: formatCep(value),
        street: a.logradouro || d.street,
        district: a.bairro || d.district,
        city: a.localidade ? `${a.localidade}${a.uf ? `/${a.uf}` : ""}` : d.city,
      }))
      setCepState("idle")
    } catch {
      setCepState("error")
    }
  }

  async function submit() {
    setError(null)
    if (phoneDigits(phone).length < 10) return setError("Informe o telefone com DDD.")
    if (!name.trim()) return setError("Informe o nome do cliente.")
    const problem = addressProblem(details)
    if (problem) return setError(problem)
    const feeValue = fee.trim() ? parseDecimal(fee) : 0
    if (!Number.isFinite(feeValue) || feeValue < 0) return setError("Taxa de entrega inválida.")
    if (!payment) return setError("Escolha a forma de pagamento.")
    const changeValue = payment === "cash" && changeFor.trim() ? parseDecimal(changeFor) : null
    if (changeValue !== null && (!Number.isFinite(changeValue) || changeValue <= 0)) return setError("Valor do troco inválido.")
    try {
      await onConfirm({
        customerName: name.trim(),
        customerPhone: phone,
        address: composeAddress(details),
        details: Object.fromEntries(Object.entries(details).map(([k, v]) => [k, v.trim()])) as unknown as DeliveryDetails,
        deliveryFee: feeValue,
        pickupAt: timeIso(time),
        payment,
        changeFor: changeValue,
        notes: notes.trim() || null,
      })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Pedido de delivery</DialogTitle>
          <DialogDescription>Dados da entrega e do pagamento. Depois você lança os itens e eles vão para a cozinha.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <fieldset className="space-y-2">
            <legend className="mb-1 flex items-center gap-1.5 text-sm font-semibold">
              <UserRound className="size-4" />
              Cliente
            </legend>
            <div className="grid gap-2 sm:grid-cols-[12rem_1fr]">
              <Field label="Telefone">
                <Input
                  autoFocus
                  type="tel"
                  placeholder="(11) 90000-0000"
                  value={phone}
                  onChange={(e) => {
                    setPhone(formatPhone(e.target.value))
                    setFound(null)
                  }}
                />
              </Field>
              <Field label="Nome do cliente">
                <Input placeholder="Ex.: João" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
            </div>
            {found ? <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">{found}</p> : null}
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="mb-1 flex items-center gap-1.5 text-sm font-semibold">
              <MapPin className="size-4" />
              Endereço de entrega
            </legend>
            <div className="grid gap-2 sm:grid-cols-[9rem_1fr_7rem]">
              <Field label="CEP">
                <div className="relative">
                  <Input inputMode="numeric" placeholder="00000-000" value={details.cep} onChange={(e) => void onCep(e.target.value)} />
                  {cepState === "loading" ? <Search className="absolute right-2 top-1/2 size-3.5 -translate-y-1/2 animate-pulse text-muted-foreground" /> : null}
                </div>
              </Field>
              <Field label="Rua">
                <Input placeholder="Rua, avenida..." maxLength={120} value={details.street} onChange={(e) => set("street", e.target.value)} />
              </Field>
              <Field label="Número">
                <Input placeholder="123 ou S/N" maxLength={15} value={details.number} onChange={(e) => set("number", e.target.value)} />
              </Field>
            </div>
            {cepState === "error" ? <p className="text-xs text-amber-700 dark:text-amber-300">CEP não encontrado: preencha o endereço à mão.</p> : null}
            <div className="grid gap-2 sm:grid-cols-3">
              <Field label="Complemento">
                <Input placeholder="Apto, bloco, casa 2" maxLength={60} value={details.complement} onChange={(e) => set("complement", e.target.value)} />
              </Field>
              <Field label="Bairro">
                <Input maxLength={60} value={details.district} onChange={(e) => set("district", e.target.value)} />
              </Field>
              <Field label="Cidade">
                <Input maxLength={60} value={details.city} onChange={(e) => set("city", e.target.value)} />
              </Field>
            </div>
            <Field label="Ponto de referência">
              <Input placeholder="Ex.: portão azul, ao lado da padaria" maxLength={120} value={details.reference} onChange={(e) => set("reference", e.target.value)} />
            </Field>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Taxa de entrega (R$)">
                <Input inputMode="decimal" placeholder="0,00" value={fee} onChange={(e) => setFee(e.target.value)} />
              </Field>
              <Field label="Entregar até">
                <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              </Field>
            </div>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="mb-1 flex items-center gap-1.5 text-sm font-semibold">
              <Banknote className="size-4" />
              Forma de pagamento
            </legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5" role="group" aria-label="Forma de pagamento">
              {DELIVERY_PAYMENTS.map((p) => {
                const Icon = PAYMENT_ICON[p.value]
                const on = payment === p.value
                return (
                  <button
                    key={p.value}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPayment(p.value)}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-lg border px-2 py-2 text-xs font-semibold transition-colors",
                      on ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary/60"
                    )}
                  >
                    <Icon className="size-4" />
                    {p.short}
                  </button>
                )
              })}
            </div>
            {payment === "cash" ? (
              <Field label="Troco para (R$)">
                <Input inputMode="decimal" placeholder="Vazio = não precisa de troco" value={changeFor} onChange={(e) => setChangeFor(e.target.value)} />
              </Field>
            ) : payment === "credit" || payment === "debit" ? (
              <p className="text-xs text-muted-foreground">O motoboy leva a maquininha.</p>
            ) : null}
          </fieldset>

          <Field label="Observação do pedido">
            <Input placeholder="Ex.: interfone quebrado, ligar ao chegar" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>

          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              Voltar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Abrindo..." : "Abrir pedido e lançar itens"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
