import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react"
import {
  Bike,
  Check,
  ChefHat,
  Clock,
  Copy,
  MapPin,
  MessageCircle,
  PackageCheck,
  Paperclip,
  Pencil,
  Plus,
  Receipt,
  ShoppingBag,
  Store,
  Trash2,
  UserRound,
  X,
} from "lucide-react"

import { cn } from "@/lib/utils"
import {
  cancelHomeOrder,
  type HomeOrderType,
  type HomePayment,
  type PublicHome,
  type PublicHomeOrder,
} from "@/services/homeOrdersApi"
import { requestMenuCode, uploadHomeReceipt, verifyMenuCode } from "@/services/homeOrdersApi"
import { formatCep, lookupCep, normalizeCep } from "@/services/viaCep"

import { EMPTY_DETAILS, formatPhone, type DeliveryDetails } from "./deliveryInfo"
import {
  addressSummary,
  checkoutProblem,
  deliveryFee,
  hasProfile,
  paymentOptions,
  pixTxid,
  removeAddress,
  type HomeProfile,
} from "./homeCheckout"
import { nextOpening, weekLines } from "./homeHours"
import { buildPixPayload } from "./pix"
import { BottomSheet, QtyStepper } from "./PublicMenuOrdering"
import { cartTotal, money, type CartLine } from "./publicCart"
import type { PlaceInput, PlacedOrder } from "./useHomeOrdering"
import { paymentText, receiptMessage, waLink } from "./whatsapp"

const field =
  "mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-base text-stone-900 outline-none placeholder:text-stone-400 focus:border-[var(--m-accent)] focus:ring-2 focus:ring-[var(--m-accent)]/30"

function Label({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <span className="flex items-baseline justify-between gap-2 text-sm font-semibold text-stone-800">
      {children}
      {hint ? <span className="text-xs font-normal text-stone-400">{hint}</span> : null}
    </span>
  )
}

function SectionTitle({ n, children }: { n: number; children: ReactNode }) {
  return (
    <h4 className="flex items-center gap-2 text-base font-extrabold text-stone-900">
      <span className="flex size-6 items-center justify-center rounded-full bg-[var(--m-accent)] text-xs text-[var(--m-ink)]">{n}</span>
      {children}
    </h4>
  )
}

// ---------------------------------------------------------------- barra da loja (aberto, entrega, horários)

export function HomeInfoBar({
  home,
  ordersCount,
  profileName,
  onOrders,
  onProfile,
}: {
  home: PublicHome
  ordersCount: number
  profileName: string | null
  onOrders: () => void
  onProfile: () => void
}) {
  const [showHours, setShowHours] = useState(false)
  const next = home.open ? null : nextOpening(home.hours, new Date())
  const fee =
    home.zones.length > 0
      ? `Entrega de ${money(Math.min(...home.zones.map((z) => Number(z.fee))))} a ${money(Math.max(...home.zones.map((z) => Number(z.fee))))}`
      : Number(home.delivery_fee) > 0
        ? `Entrega ${money(Number(home.delivery_fee))}`
        : "Entrega grátis"
  const contact = waLink(home.whatsapp, "Olá! Vim pelo cardápio digital.")
  const chip = "inline-flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-1 text-xs font-semibold text-stone-700"

  return (
    <div className="menu-pop rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200">
      <div className="flex flex-wrap items-center gap-2">
        {home.open ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">
            <span className="size-2 animate-pulse rounded-full bg-emerald-500" />
            Aberto para pedidos
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold text-red-700">
            <span className="size-2 rounded-full bg-red-500" />
            {home.paused ? "Pedidos pausados por alguns minutos" : `Fechado agora${next ? ` · abre ${next}` : ""}`}
          </span>
        )}
        {home.delivery ? (
          <span className={chip}>
            <Bike className="size-3.5" />
            {fee} · ~{home.delivery_eta} min
          </span>
        ) : null}
        {home.pickup ? (
          <span className={chip}>
            <ShoppingBag className="size-3.5" />
            Retirada ~{home.pickup_eta} min
          </span>
        ) : null}
        {Number(home.min_order) > 0 ? <span className={chip}>Pedido mínimo {money(Number(home.min_order))}</span> : null}
        {home.free_delivery_over != null && home.delivery ? (
          <span className={cn(chip, "bg-[var(--m-soft)] text-[var(--m-price)]")}>Entrega grátis acima de {money(Number(home.free_delivery_over))}</span>
        ) : null}
      </div>
      {home.notice ? <p className="mt-2 text-sm text-stone-600">{home.notice}</p> : null}

      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={onProfile} className="inline-flex items-center gap-1.5 rounded-full bg-stone-100 px-3 py-1.5 text-sm font-semibold text-stone-800 hover:bg-stone-200">
          <UserRound className="size-4 text-[var(--m-accent)]" />
          {profileName ? `Olá, ${profileName.split(" ")[0]}` : "Meu cadastro"}
        </button>
        {ordersCount > 0 ? (
          <button type="button" onClick={onOrders} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--m-accent)] px-3 py-1.5 text-sm font-bold text-[var(--m-ink)]">
            <Receipt className="size-4" />
            Meus pedidos ({ordersCount})
          </button>
        ) : null}
        {home.hours.length > 0 ? (
          <button
            type="button"
            aria-expanded={showHours}
            onClick={() => setShowHours((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-full bg-stone-100 px-3 py-1.5 text-sm font-semibold text-stone-800 hover:bg-stone-200"
          >
            <Clock className="size-4 text-[var(--m-accent)]" />
            Horários
          </button>
        ) : null}
        {contact ? (
          <a href={contact} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-500">
            <MessageCircle className="size-4" />
            WhatsApp da loja
          </a>
        ) : null}
      </div>

      {showHours ? (
        <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 rounded-xl bg-stone-50 p-3 text-sm sm:grid-cols-4">
          {weekLines(home.hours).map((line) => (
            <li key={line.day} className="flex justify-between gap-2">
              <span className="font-semibold text-stone-700">{line.label}</span>
              <span className={line.text === "Fechado" ? "text-stone-400" : "tabular-nums text-stone-700"}>{line.text}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

/** Mais de uma unidade recebendo pedidos: o cliente escolhe de qual quer pedir. */
export function HomeBranchPicker({ branches, onPick }: { branches: Array<{ id: string; name: string }>; onPick: (id: string) => void }) {
  return (
    <div className="menu-pop rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200">
      <p className="flex items-center gap-2 font-bold text-stone-900">
        <Store className="size-5 text-[var(--m-accent)]" />
        De qual unidade você quer pedir?
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {branches.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => onPick(b.id)}
            className="rounded-xl bg-stone-100 px-4 py-3 text-left font-semibold text-stone-800 ring-[var(--m-accent)] hover:ring-2"
          >
            {b.name}
          </button>
        ))}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- finalizar o pedido

export function HomeCheckoutSheet({
  home,
  cart,
  profile,
  sending,
  error,
  onQty,
  onPlace,
  onClose,
}: {
  home: PublicHome
  cart: CartLine[]
  profile: HomeProfile
  sending: boolean
  error: string | null
  onQty: (key: string, qty: number) => void
  onPlace: (input: PlaceInput) => void
  onClose: () => void
}) {
  const [type, setType] = useState<HomeOrderType>(home.delivery ? "delivery" : "pickup")
  const known = hasProfile(profile)
  const [editingContact, setEditingContact] = useState(!known)
  const [name, setName] = useState(profile.name)
  const [phone, setPhone] = useState(formatPhone(profile.phone))
  const [addressId, setAddressId] = useState<string>(profile.addresses[0]?.id ?? "new")
  const [draft, setDraft] = useState<DeliveryDetails>({ ...EMPTY_DETAILS })
  const [label, setLabel] = useState("")
  const [cepState, setCepState] = useState<"idle" | "loading" | "error">("idle")
  const options = paymentOptions(home, type)
  const [payment, setPayment] = useState<HomePayment | null>(options.length === 1 ? options[0].value : null)
  const [needChange, setNeedChange] = useState(false)
  const [changeFor, setChangeFor] = useState("")
  const [notes, setNotes] = useState("")
  const [problem, setProblem] = useState<string | null>(null)

  const address = addressId === "new" ? draft : (profile.addresses.find((a) => a.id === addressId)?.address ?? draft)
  const subtotal = cartTotal(cart)
  const fee = type === "delivery" ? deliveryFee(home, address.district, subtotal) : 0
  const total = subtotal + (fee ?? 0)
  const change = needChange ? Number(changeFor.replace(/\./g, "").replace(",", ".")) || null : null

  const setD = (key: keyof DeliveryDetails, value: string) => setDraft((d) => ({ ...d, [key]: value }))

  async function onCep(value: string) {
    setD("cep", formatCep(value))
    if (normalizeCep(value).length !== 8) return
    setCepState("loading")
    try {
      const a = await lookupCep(value)
      setDraft((d) => ({
        ...d,
        cep: formatCep(value),
        street: a.logradouro || d.street,
        district: home.zones.length > 0 ? (home.zones.find((z) => fold(z.name) === fold(a.bairro))?.name ?? d.district) : a.bairro || d.district,
        city: a.localidade || d.city,
      }))
      setCepState("idle")
    } catch {
      setCepState("error")
    }
  }

  function submit() {
    const found = checkoutProblem(home, { type, customer: { name, phone, address }, payment, changeFor: change }, subtotal)
    setProblem(found)
    if (found || !payment) return
    onPlace({
      type,
      name,
      phone: phone.replace(/\D/g, ""),
      address: type === "delivery" ? address : null,
      addressLabel: addressId === "new" ? label : undefined,
      payment,
      changeFor: payment === "cash" ? change : null,
      notes: notes.trim() || null,
    })
  }

  const message = problem ?? error

  return (
    <BottomSheet
      label="Finalizar pedido"
      onClose={onClose}
      footer={
        home.open ? (
          <div className="space-y-2">
            {message ? <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-center text-sm font-medium text-red-700">{message}</p> : null}
            <button
              type="button"
              disabled={sending || cart.length === 0}
              onClick={submit}
              className="flex h-12 w-full items-center justify-between rounded-2xl bg-[var(--m-accent)] px-5 font-bold text-[var(--m-ink)] disabled:opacity-60"
            >
              <span>{sending ? "Enviando..." : "Fazer pedido"}</span>
              <span className="tabular-nums">{money(total)}</span>
            </button>
          </div>
        ) : (
          <p className="rounded-xl bg-red-50 px-3 py-3 text-center text-sm font-semibold text-red-700">
            {home.paused ? "A loja pausou os pedidos por alguns minutos. Tente de novo daqui a pouco." : `A loja está fechada agora${nextOpening(home.hours, new Date()) ? `: abre ${nextOpening(home.hours, new Date())}` : ""}.`}
          </p>
        )
      }
    >
      <div className="space-y-6 px-5 pb-6 pt-6">
        <div>
          <h3 className="text-2xl font-bold text-stone-900">Seu pedido</h3>
          {cart.length === 0 ? <p className="py-6 text-center text-stone-500">Seu pedido está vazio.</p> : null}
          <ul className="mt-2 divide-y divide-stone-100">
            {cart.map((line) => (
              <li key={line.key} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-stone-900">{line.name}</p>
                  {line.option_names.length ? <p className="text-sm text-stone-500">{line.option_names.join(", ")}</p> : null}
                  {line.notes ? <p className="text-sm italic text-[var(--m-price)]">“{line.notes}”</p> : null}
                  <p className="mt-0.5 text-sm font-semibold tabular-nums text-stone-700">{money(line.unit_price * line.quantity)}</p>
                </div>
                <QtyStepper small value={line.quantity} onChange={(v) => onQty(line.key, v)} label={line.name} />
              </li>
            ))}
          </ul>
        </div>

        <section className="space-y-3">
          <SectionTitle n={1}>Como você quer receber?</SectionTitle>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Entrega ou retirada">
            {home.delivery ? (
              <TypeButton active={type === "delivery"} onClick={() => setType("delivery")} icon={<Bike className="size-5" />} title="Entrega" text={`~${home.delivery_eta} min`} />
            ) : null}
            {home.pickup ? (
              <TypeButton active={type === "pickup"} onClick={() => setType("pickup")} icon={<ShoppingBag className="size-5" />} title="Retirar na loja" text={`~${home.pickup_eta} min`} />
            ) : null}
          </div>
        </section>

        <section className="space-y-3">
          <SectionTitle n={2}>Seus dados</SectionTitle>
          {!editingContact ? (
            <div className="flex items-center gap-3 rounded-2xl bg-stone-50 p-3 ring-1 ring-stone-200">
              <UserRound className="size-5 shrink-0 text-[var(--m-accent)]" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-stone-900">{name}</p>
                <p className="text-sm tabular-nums text-stone-500">{phone}</p>
              </div>
              <button type="button" onClick={() => setEditingContact(true)} className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--m-price)]">
                <Pencil className="size-3.5" />
                Alterar
              </button>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <Label>Seu nome</Label>
                <input value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} autoComplete="name" placeholder="Como te chamamos" className={field} />
              </label>
              <label className="block">
                <Label hint="a loja confirma por aqui">Seu WhatsApp</Label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(formatPhone(e.target.value))}
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="(11) 99999-0000"
                  className={field}
                />
              </label>
              {!known ? <p className="text-xs text-stone-500 sm:col-span-2">Fica salvo neste celular para os próximos pedidos.</p> : null}
            </div>
          )}
        </section>

        {type === "delivery" ? (
          <section className="space-y-3">
            <SectionTitle n={3}>Endereço de entrega</SectionTitle>
            {profile.addresses.length > 0 ? (
              <div className="space-y-2" role="radiogroup" aria-label="Endereço">
                {profile.addresses.map((a) => (
                  <ChoiceRow key={a.id} active={addressId === a.id} onClick={() => setAddressId(a.id)} icon={<MapPin className="size-5" />} title={a.label} text={addressSummary(a.address)} />
                ))}
                <ChoiceRow active={addressId === "new"} onClick={() => setAddressId("new")} icon={<Plus className="size-5" />} title="Outro endereço" text="Entregar em outro lugar" />
              </div>
            ) : null}
            {addressId === "new" ? (
              <div className="grid grid-cols-6 gap-3">
                <label className="col-span-3 block">
                  <Label hint={cepState === "loading" ? "buscando..." : cepState === "error" ? "não achamos" : "preenche sozinho"}>CEP</Label>
                  <input value={draft.cep} onChange={(e) => void onCep(e.target.value)} inputMode="numeric" placeholder="00000-000" className={field} />
                </label>
                <label className="col-span-3 block">
                  <Label hint="opcional">Nome do endereço</Label>
                  <input value={label} onChange={(e) => setLabel(e.target.value.slice(0, 20))} placeholder="Casa, Trabalho" className={field} />
                </label>
                <label className="col-span-4 block">
                  <Label>Rua</Label>
                  <input value={draft.street} onChange={(e) => setD("street", e.target.value.slice(0, 120))} autoComplete="address-line1" className={field} />
                </label>
                <label className="col-span-2 block">
                  <Label>Número</Label>
                  <input value={draft.number} onChange={(e) => setD("number", e.target.value.slice(0, 12))} placeholder="S/N" className={field} />
                </label>
                <label className="col-span-6 block sm:col-span-3">
                  <Label hint="opcional">Complemento</Label>
                  <input value={draft.complement} onChange={(e) => setD("complement", e.target.value.slice(0, 60))} placeholder="Apto, bloco" className={field} />
                </label>
                <label className="col-span-6 block sm:col-span-3">
                  <Label>Bairro</Label>
                  {home.zones.length > 0 ? (
                    <select value={draft.district} onChange={(e) => setD("district", e.target.value)} className={field}>
                      <option value="">Escolha o bairro</option>
                      {home.zones.map((z) => (
                        <option key={z.name} value={z.name}>
                          {z.name} · {Number(z.fee) > 0 ? money(Number(z.fee)) : "grátis"}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input value={draft.district} onChange={(e) => setD("district", e.target.value.slice(0, 60))} className={field} />
                  )}
                </label>
                <label className="col-span-6 block sm:col-span-3">
                  <Label>Cidade</Label>
                  <input value={draft.city} onChange={(e) => setD("city", e.target.value.slice(0, 60))} autoComplete="address-level2" className={field} />
                </label>
                <label className="col-span-6 block sm:col-span-3">
                  <Label hint="opcional">Ponto de referência</Label>
                  <input value={draft.reference} onChange={(e) => setD("reference", e.target.value.slice(0, 120))} placeholder="Perto de..." className={field} />
                </label>
                {home.zones.length > 0 ? (
                  <p className="col-span-6 text-xs text-stone-500">Entregamos só nos bairros da lista.</p>
                ) : null}
              </div>
            ) : null}
          </section>
        ) : (
          <section className="space-y-2">
            <SectionTitle n={3}>Retirada</SectionTitle>
            <p className="rounded-2xl bg-stone-50 p-3 text-sm text-stone-600 ring-1 ring-stone-200">
              Você busca na loja. Avisamos no WhatsApp quando estiver pronto (cerca de {home.pickup_eta} min depois do aceite).
            </p>
          </section>
        )}

        <section className="space-y-3">
          <SectionTitle n={4}>Pagamento</SectionTitle>
          <div className="space-y-2" role="radiogroup" aria-label="Forma de pagamento">
            {options.map((o) => (
              <ChoiceRow key={o.value} active={payment === o.value} onClick={() => setPayment(o.value)} title={o.label} text={o.help} />
            ))}
          </div>
          {payment === "cash" ? (
            <div className="rounded-2xl bg-stone-50 p-3 ring-1 ring-stone-200">
              <label className="flex items-center gap-2 text-sm font-semibold text-stone-800">
                <input type="checkbox" checked={needChange} onChange={(e) => setNeedChange(e.target.checked)} className="size-5 accent-[var(--m-accent)]" />
                Preciso de troco
              </label>
              {needChange ? (
                <label className="mt-2 block">
                  <Label>Troco para quanto?</Label>
                  <input value={changeFor} onChange={(e) => setChangeFor(e.target.value.replace(/[^\d,.]/g, "").slice(0, 9))} inputMode="decimal" placeholder="Ex.: 100" className={field} />
                </label>
              ) : null}
            </div>
          ) : null}
          {payment === "pix" ? (
            <p className="rounded-2xl bg-[var(--m-soft)] p-3 text-sm text-stone-700">
              Ao fazer o pedido, mostramos o código Pix com o valor certo. A loja confere o pagamento e confirma no WhatsApp.
            </p>
          ) : null}
        </section>

        <label className="block">
          <Label hint="opcional">Alguma observação para a loja?</Label>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 300))} rows={2} placeholder="Ex.: interfone quebrado, mandar sachê de ketchup" className={cn(field, "resize-none")} />
        </label>

        <dl className="space-y-1 rounded-2xl bg-stone-50 p-4 text-sm ring-1 ring-stone-200">
          <div className="flex justify-between">
            <dt className="text-stone-600">Subtotal</dt>
            <dd className="tabular-nums text-stone-800">{money(subtotal)}</dd>
          </div>
          {type === "delivery" ? (
            <div className="flex justify-between">
              <dt className="text-stone-600">Taxa de entrega</dt>
              <dd className="tabular-nums text-stone-800">{fee === null ? (address.district ? "não entrega" : "escolha o bairro") : fee > 0 ? money(fee) : "grátis"}</dd>
            </div>
          ) : null}
          <div className="flex justify-between pt-1 text-base font-extrabold">
            <dt className="text-stone-900">Total</dt>
            <dd className="tabular-nums text-stone-900">{money(total)}</dd>
          </div>
        </dl>
      </div>
    </BottomSheet>
  )
}

function TypeButton({ active, onClick, icon, title, text }: { active: boolean; onClick: () => void; icon: ReactNode; title: string; text: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        "flex flex-col items-center gap-1 rounded-2xl p-3 text-center ring-1 transition",
        active ? "bg-[var(--m-accent)] text-[var(--m-ink)] ring-transparent shadow-md" : "bg-white text-stone-700 ring-stone-200 hover:ring-[var(--m-accent)]"
      )}
    >
      {icon}
      <span className="font-bold">{title}</span>
      <span className="text-xs opacity-80">{text}</span>
    </button>
  )
}

function ChoiceRow({ active, onClick, icon, title, text }: { active: boolean; onClick: () => void; icon?: ReactNode; title: string; text: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3 rounded-2xl p-3 text-left ring-1 transition",
        active ? "bg-[var(--m-soft)] ring-2 ring-[var(--m-accent)]" : "bg-white ring-stone-200 hover:ring-stone-300"
      )}
    >
      {icon ? <span className={active ? "text-[var(--m-accent)]" : "text-stone-400"}>{icon}</span> : null}
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-stone-900">{title}</span>
        <span className="block truncate text-sm text-stone-500">{text}</span>
      </span>
      <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full border-2", active ? "border-[var(--m-accent)] bg-[var(--m-accent)] text-[var(--m-ink)]" : "border-stone-300")}>
        {active ? <Check className="size-3" /> : null}
      </span>
    </button>
  )
}

const fold = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase()

// ---------------------------------------------------------------- pedido feito: WhatsApp e Pix

export function HomePlacedSheet({ placed, home, onTrack, onClose }: { placed: PlacedOrder; home: PublicHome; onTrack: () => void; onClose: () => void }) {
  const whatsapp = waLink(home.whatsapp, placed.whatsappText)
  return (
    <BottomSheet label="Pedido enviado" onClose={onClose}>
      <div className="space-y-5 px-5 pb-6 pt-8 text-center">
        <div className="menu-pop mx-auto flex size-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
          <Check className="size-9" />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[var(--m-price)]">Pedido #{placed.code}</p>
          <h3 className="text-2xl font-bold text-stone-900">A loja já recebeu!</h3>
          <p className="mt-1 text-sm text-stone-600">Assim que a loja aceitar, você recebe a confirmação no WhatsApp.</p>
        </div>

        {whatsapp ? (
          <div className="rounded-2xl bg-emerald-50 p-4 text-left ring-1 ring-emerald-200">
            <p className="text-sm font-semibold text-emerald-900">Mande também pelo WhatsApp</p>
            <p className="text-sm text-emerald-800">Assim você fica com a conversa aberta com a loja e o resumo do pedido.</p>
            <a
              href={whatsapp}
              target="_blank"
              rel="noreferrer"
              className="mt-3 flex h-12 items-center justify-center gap-2 rounded-2xl bg-emerald-600 font-bold text-white shadow-md hover:bg-emerald-500"
            >
              <MessageCircle className="size-5" />
              Enviar pedido no WhatsApp
            </a>
          </div>
        ) : null}

        {placed.payment === "pix" && home.pix ? (
          <PixBox home={home} amount={placed.total} code={placed.code} orderId={placed.id} customerName={placed.customerName} storeWhatsapp={home.whatsapp} />
        ) : null}

        <button type="button" onClick={onTrack} className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--m-accent)] font-bold text-[var(--m-ink)]">
          <Receipt className="size-5" />
          Acompanhar o pedido
        </button>
      </div>
    </BottomSheet>
  )
}

/** Código Pix (QR + copia e cola) com o valor do pedido, gerado a partir da chave da loja. */
function PixBox({
  home,
  amount,
  code,
  orderId,
  customerName,
  storeWhatsapp,
  receiptSent,
  onReceipt,
}: {
  home: PublicHome
  amount: number
  code: number
  orderId: string
  customerName: string
  storeWhatsapp: string | null
  receiptSent?: boolean
  onReceipt?: () => void
}) {
  const payload = useMemo(
    () => (home.pix ? buildPixPayload({ key: home.pix.key, name: home.pix.name, city: home.pix.city, amount, txid: pixTxid(code) }) : ""),
    [home.pix, amount, code]
  )
  const [qr, setQr] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let alive = true
    void import("qrcode").then((QRCode) => QRCode.toDataURL(payload, { width: 480, margin: 1 })).then((data) => alive && setQr(data))
    return () => {
      alive = false
    }
  }, [payload])

  function copy() {
    void navigator.clipboard?.writeText(payload).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    })
  }

  return (
    <div className="rounded-2xl bg-white p-4 text-left ring-1 ring-stone-200">
      <p className="text-sm font-bold text-stone-900">Pague com Pix: {money(amount)}</p>
      <p className="text-sm text-stone-600">Abra o app do seu banco e leia o QR Code ou use o "copia e cola". Recebedor: {home.pix?.name}.</p>
      <div className="mt-3 flex justify-center">
        {qr ? <img src={qr} alt="QR Code do Pix" className="size-48 rounded-xl ring-1 ring-stone-200" /> : <div className="size-48 animate-pulse rounded-xl bg-stone-100" />}
      </div>
      <p className="mt-3 break-all rounded-xl bg-stone-50 p-2 font-mono text-[11px] leading-snug text-stone-600">{payload}</p>
      <button type="button" onClick={copy} className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-stone-900 font-semibold text-white">
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        {copied ? "Código copiado!" : "Copiar código Pix"}
      </button>
      <ReceiptBox
        orderId={orderId}
        whatsapp={waLink(storeWhatsapp, receiptMessage({ code, customerName, total: amount }))}
        sent={receiptSent}
        onSent={onReceipt}
      />
    </div>
  )
}

/** Depois de pagar: anexa o comprovante aqui (a loja vê no PDV) ou manda no WhatsApp da loja. */
function ReceiptBox({ orderId, whatsapp, sent, onSent }: { orderId: string; whatsapp: string | null; sent?: boolean; onSent?: () => void }) {
  const [state, setState] = useState<"idle" | "sending" | "sent">(sent ? "sent" : "idle")
  const [error, setError] = useState<string | null>(null)

  async function pick(file: File | undefined) {
    if (!file) return
    setState("sending")
    setError(null)
    try {
      await uploadHomeReceipt(orderId, await shrinkImage(file))
      setState("sent")
      onSent?.()
    } catch (e) {
      setError((e as Error).message)
      setState("idle")
    }
  }

  return (
    <div className="mt-4 border-t border-stone-100 pt-3">
      <p className="text-sm font-semibold text-stone-900">Já pagou? Envie o comprovante</p>
      {state === "sent" ? (
        <p role="status" className="mt-2 flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">
          <Check className="size-4" />
          Comprovante enviado. A loja confere e aceita o pedido.
        </p>
      ) : (
        <label
          className={cn(
            "mt-2 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--m-accent)] font-semibold text-[var(--m-ink)]",
            state === "sending" && "pointer-events-none opacity-70"
          )}
        >
          <Paperclip className="size-4" />
          {state === "sending" ? "Enviando..." : "Anexar comprovante"}
          <input
            type="file"
            accept="image/*,application/pdf"
            className="sr-only"
            onChange={(e) => {
              void pick(e.target.files?.[0])
              e.target.value = ""
            }}
          />
        </label>
      )}
      {error ? <p role="alert" className="mt-2 text-sm text-red-700">{error}</p> : null}
      {whatsapp ? (
        <a
          href={whatsapp}
          target="_blank"
          rel="noreferrer"
          className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 font-semibold text-white hover:bg-emerald-500"
        >
          <MessageCircle className="size-4" />
          Enviar comprovante no WhatsApp
        </a>
      ) : null}
    </div>
  )
}

/** Foto grande do celular vira JPEG menor (até 1600 px) antes de subir; PDF e imagens pequenas vão como estão. */
async function shrinkImage(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size <= 1_500_000) return file
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85))
    return blob ? new File([blob], "comprovante.jpg", { type: "image/jpeg" }) : file
  } catch {
    return file
  }
}

// ---------------------------------------------------------------- acompanhar

const STEPS: Record<HomeOrderType, Array<{ key: string; label: string; icon: ReactNode }>> = {
  delivery: [
    { key: "received", label: "Recebido", icon: <Receipt className="size-4" /> },
    { key: "preparing", label: "Em preparo", icon: <ChefHat className="size-4" /> },
    { key: "dispatched", label: "Saiu para entrega", icon: <Bike className="size-4" /> },
    { key: "done", label: "Entregue", icon: <PackageCheck className="size-4" /> },
  ],
  pickup: [
    { key: "received", label: "Recebido", icon: <Receipt className="size-4" /> },
    { key: "preparing", label: "Em preparo", icon: <ChefHat className="size-4" /> },
    { key: "ready", label: "Pronto para retirar", icon: <ShoppingBag className="size-4" /> },
    { key: "done", label: "Retirado", icon: <PackageCheck className="size-4" /> },
  ],
}

function stepIndex(order: PublicHomeOrder) {
  const order_ = { received: 0, preparing: 1, ready: order.type === "pickup" ? 2 : 1, dispatched: 2, done: 3 } as Record<string, number>
  return order_[order.step] ?? 0
}

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })

export function HomeOrdersSheet({
  orders,
  loading,
  home,
  onChanged,
  onClose,
}: {
  orders: PublicHomeOrder[]
  loading: boolean
  home: PublicHome | null
  onChanged: () => void
  onClose: () => void
}) {
  return (
    <BottomSheet label="Meus pedidos" onClose={onClose}>
      <div className="px-5 pb-6 pt-6">
        <h3 className="text-2xl font-bold text-stone-900">Meus pedidos</h3>
        <p className="text-sm text-stone-500">Atualiza sozinho.</p>
        {loading && orders.length === 0 ? <p className="py-10 text-center text-stone-500">Carregando...</p> : null}
        {!loading && orders.length === 0 ? <p className="py-10 text-center text-stone-500">Nenhum pedido feito deste celular nos últimos 2 dias.</p> : null}
        <div className="mt-4 space-y-3">
          {orders.map((order) => (
            <HomeOrderCard key={order.id} order={order} home={home} onChanged={onChanged} />
          ))}
        </div>
      </div>
    </BottomSheet>
  )
}

function HomeOrderCard({ order, home, onChanged }: { order: PublicHomeOrder; home: PublicHome | null; onChanged: () => void }) {
  const [cancelling, setCancelling] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showPix, setShowPix] = useState(false)
  const failed = order.step === "rejected" || order.step === "cancelled"
  const steps = STEPS[order.type]
  const current = stepIndex(order)
  const contact = waLink(order.whatsapp, `Olá! Sobre o meu pedido #${order.code}.`)

  async function cancel() {
    if (!window.confirm(`Cancelar o pedido #${order.code}?`)) return
    setCancelling(true)
    setError(null)
    try {
      await cancelHomeOrder(order.id)
      onChanged()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setCancelling(false)
    }
  }

  return (
    <article className="rounded-2xl border border-stone-200 p-4">
      <header className="flex items-center justify-between gap-2">
        <span className="font-bold text-stone-900">
          Pedido #{order.code} <span className="font-normal text-stone-500">· {order.type === "delivery" ? "Entrega" : "Retirada"}</span>
        </span>
        <span className="text-sm text-stone-500">{hhmm(order.created_at)}</span>
      </header>

      {failed ? (
        <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
          {order.step === "cancelled" ? "Pedido cancelado pela loja." : order.reject_reason === "Cancelado pelo cliente" ? "Você cancelou este pedido." : "A loja não pôde aceitar este pedido."}
          {order.reject_reason && order.reject_reason !== "Cancelado pelo cliente" ? <span className="block">Motivo: {order.reject_reason}</span> : null}
        </p>
      ) : (
        <>
          <ol className="mt-4 grid grid-cols-4 gap-1">
            {steps.map((s, i) => (
              <li key={s.key} className="flex flex-col items-center gap-1 text-center">
                <span
                  className={cn(
                    "flex size-8 items-center justify-center rounded-full",
                    i < current ? "bg-emerald-500 text-white" : i === current ? "bg-[var(--m-accent)] text-[var(--m-ink)] ring-4 ring-[var(--m-soft)]" : "bg-stone-100 text-stone-400"
                  )}
                >
                  {i < current ? <Check className="size-4" /> : s.icon}
                </span>
                <span className={cn("text-[11px] leading-tight", i <= current ? "font-semibold text-stone-800" : "text-stone-400")}>{s.label}</span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-center text-sm text-stone-600">
            {order.step === "received"
              ? order.payment === "pix" && !order.paid
                ? "Aguardando a loja conferir o Pix e aceitar."
                : "Aguardando a loja aceitar."
              : order.step === "ready" && order.type === "delivery"
                ? "Pronto! Aguardando o entregador sair."
                : order.step === "done"
                  ? order.type === "delivery"
                    ? "Pedido entregue. Bom apetite!"
                    : "Pedido retirado. Bom apetite!"
                  : order.eta_at
                    ? `${order.type === "delivery" ? "Previsão de entrega" : "Pronto para retirar"} por volta das ${hhmm(order.eta_at)}.`
                    : null}
          </p>
        </>
      )}

      <ul className="mt-3 space-y-1 text-[15px]">
        {order.items.map((item, i) => (
          <li key={i} className="flex justify-between gap-2">
            <span className="text-stone-800">
              <b className="tabular-nums">{item.quantity}×</b> {item.name}
            </span>
            <span className="shrink-0 tabular-nums text-stone-500">{money(item.unit_price * item.quantity)}</span>
          </li>
        ))}
        {order.type === "delivery" ? (
          <li className="flex justify-between gap-2 text-stone-500">
            <span>Taxa de entrega</span>
            <span className="tabular-nums">{order.fee > 0 ? money(order.fee) : "grátis"}</span>
          </li>
        ) : null}
      </ul>
      <p className="mt-2 flex justify-between border-t border-stone-100 pt-2 text-sm">
        <span className="text-stone-600">{paymentText(order.payment, order.type)}{order.paid ? " · pago" : order.receipt ? " · comprovante enviado" : ""}</span>
        <b className="tabular-nums text-stone-900">{money(order.total)}</b>
      </p>

      {order.payment === "pix" && !order.paid && order.status === "pending" && home?.pix ? (
        showPix ? (
          <div className="mt-3">
            <PixBox
              home={home}
              amount={order.total}
              code={order.code}
              orderId={order.id}
              customerName={order.customer_name}
              storeWhatsapp={order.whatsapp}
              receiptSent={order.receipt}
              onReceipt={onChanged}
            />
          </div>
        ) : (
          <button type="button" onClick={() => setShowPix(true)} className="mt-3 w-full rounded-xl bg-stone-900 py-2.5 text-sm font-semibold text-white">
            Ver o código Pix de novo
          </button>
        )
      ) : null}

      {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {contact ? (
          <a href={contact} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white">
            <MessageCircle className="size-4" />
            Falar com a loja
          </a>
        ) : null}
        {order.status === "pending" ? (
          <button type="button" disabled={cancelling} onClick={() => void cancel()} className="inline-flex items-center gap-1.5 rounded-full bg-stone-100 px-3 py-1.5 text-sm font-semibold text-stone-700 disabled:opacity-60">
            <X className="size-4" />
            {cancelling ? "Cancelando..." : "Cancelar pedido"}
          </button>
        ) : null}
      </div>
    </article>
  )
}

// ---------------------------------------------------------------- meu cadastro

export function HomeProfileSheet({
  orgId,
  profile,
  signedIn,
  onSave,
  onSignIn,
  onSignOut,
  onClose,
}: {
  orgId: string
  profile: HomeProfile
  signedIn: boolean
  onSave: (p: HomeProfile) => void
  onSignIn: (result: SignInResult, local: HomeProfile) => HomeProfile
  onSignOut: () => void
  onClose: () => void
}) {
  const [name, setName] = useState(profile.name)
  const [phone, setPhone] = useState(formatPhone(profile.phone))
  const [addresses, setAddresses] = useState(profile.addresses)
  const [saved, setSaved] = useState(false)

  function save() {
    onSave({ ...profile, name: name.trim(), phone: phone.replace(/\D/g, ""), addresses })
    setSaved(true)
    window.setTimeout(onClose, 700)
  }

  return (
    <BottomSheet
      label="Meu cadastro"
      onClose={onClose}
      footer={
        <button type="button" onClick={save} className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--m-accent)] font-bold text-[var(--m-ink)]">
          {saved ? <Check className="size-5" /> : null}
          {saved ? "Salvo!" : "Salvar"}
        </button>
      }
    >
      <div className="space-y-5 px-5 pb-6 pt-6">
        <div>
          <h3 className="text-2xl font-bold text-stone-900">Meu cadastro</h3>
          <p className="text-sm text-stone-500">
            Preencha uma vez e use sempre. Ninguém mais vê os seus dados. O endereço é guardado no primeiro pedido com entrega.
          </p>
        </div>
        <ProfileAccount
          orgId={orgId}
          profile={profile}
          signedIn={signedIn}
          onSignIn={(result, local) => {
            const merged = onSignIn(result, local)
            setName(merged.name)
            setPhone(formatPhone(merged.phone))
            setAddresses(merged.addresses)
            return merged
          }}
          onSignOut={() => {
            onSignOut()
            onClose()
          }}
        />
        <label className="block">
          <Label>Seu nome</Label>
          <input value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} autoComplete="name" className={field} />
        </label>
        <label className="block">
          <Label>Seu WhatsApp</Label>
          <input value={phone} onChange={(e) => setPhone(formatPhone(e.target.value))} inputMode="tel" autoComplete="tel" placeholder="(11) 99999-0000" className={field} />
        </label>
        <div>
          <Label>Endereços salvos</Label>
          {addresses.length === 0 ? <p className="mt-1 text-sm text-stone-500">Nenhum ainda.</p> : null}
          <ul className="mt-2 space-y-2">
            {addresses.map((a) => (
              <li key={a.id} className="flex items-center gap-2 rounded-2xl bg-stone-50 p-3 ring-1 ring-stone-200">
                <MapPin className="size-5 shrink-0 text-[var(--m-accent)]" />
                <div className="min-w-0 flex-1">
                  <input
                    value={a.label}
                    aria-label="Nome do endereço"
                    onChange={(e) => setAddresses((list) => list.map((x) => (x.id === a.id ? { ...x, label: e.target.value.slice(0, 20) } : x)))}
                    className="w-full bg-transparent font-semibold text-stone-900 outline-none"
                  />
                  <p className="truncate text-sm text-stone-500">{addressSummary(a.address)}</p>
                </div>
                <button
                  type="button"
                  aria-label={`Apagar o endereço ${a.label}`}
                  onClick={() => setAddresses(removeAddress({ ...profile, addresses }, a.id).addresses)}
                  className="flex size-9 items-center justify-center rounded-full text-stone-400 hover:bg-white hover:text-red-600"
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </BottomSheet>
  )
}

// ---------------------------------------------------------------- cadastro (antes do cardápio)

type SignInResult = Awaited<ReturnType<typeof verifyMenuCode>>

/** E-mail e código de 6 dígitos: confirma o cadastro para usar em qualquer celular. */
function EmailVerify({ orgId, onVerified, onSkip }: { orgId: string; onVerified: (result: SignInResult, email: string) => void; onSkip?: () => void }) {
  const [email, setEmail] = useState("")
  const [code, setCode] = useState("")
  const [step, setStep] = useState<"email" | "code">("email")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Segundos até poder pedir outro código. */
  const [wait, setWait] = useState(0)

  useEffect(() => {
    if (wait === 0) return
    const id = window.setTimeout(() => setWait((s) => Math.max(0, s - 1)), 1000)
    return () => window.clearTimeout(id)
  }, [wait])

  async function send() {
    const clean = email.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) return setError("Confira o e-mail.")
    setBusy(true)
    setError(null)
    try {
      await requestMenuCode(orgId, clean)
      setStep("code")
      setCode("")
      setWait(30)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function confirm() {
    if (code.replace(/\D/g, "").length !== 6) return setError("O código tem 6 números.")
    setBusy(true)
    setError(null)
    try {
      onVerified(await verifyMenuCode(orgId, email, code.replace(/\D/g, "")), email.trim().toLowerCase())
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void (step === "email" ? send() : confirm())
      }}
      className="space-y-4"
    >
      {step === "email" ? (
        <label className="block">
          <Label>Seu e-mail</Label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value.slice(0, 120))}
            autoComplete="email"
            inputMode="email"
            placeholder="voce@email.com"
            className={field}
          />
        </label>
      ) : (
        <label className="block">
          <Label>Código de 6 números</Label>
          <span className="mb-1 block text-sm text-stone-500">Mandamos para {email.trim().toLowerCase()}. Confira também o spam.</span>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            autoComplete="one-time-code"
            inputMode="numeric"
            autoFocus
            placeholder="000000"
            className={cn(field, "text-center font-mono text-2xl tracking-[0.5em]")}
          />
        </label>
      )}
      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={busy}
        className="flex h-12 w-full items-center justify-center rounded-2xl bg-[var(--m-accent)] font-bold text-[var(--m-ink)] disabled:opacity-60"
      >
        {busy ? "Aguarde..." : step === "email" ? "Receber código" : "Confirmar"}
      </button>
      {step === "code" ? (
        <div className="flex justify-between text-sm">
          <button type="button" onClick={() => setStep("email")} className="font-semibold text-stone-600 underline">
            Trocar e-mail
          </button>
          <button type="button" onClick={() => void send()} disabled={busy || wait > 0} className="font-semibold text-stone-600 underline disabled:no-underline disabled:opacity-50">
            {wait > 0 ? `Reenviar em ${wait}s` : "Reenviar código"}
          </button>
        </div>
      ) : onSkip ? (
        <button type="button" onClick={onSkip} className="w-full text-center text-sm font-semibold text-stone-500 underline">
          Continuar sem e-mail (fica salvo só neste celular)
        </button>
      ) : null}
    </form>
  )
}

/**
 * Primeira visita pelo link de casa. Com e-mail confirmado por código, o cadastro fica guardado na
 * loja e volta em qualquer celular; sem e-mail, só nome e WhatsApp neste celular. Endereço e
 * pagamento ficam para o fechamento do pedido.
 */
export function HomeWelcome({
  orgId,
  profile,
  onSave,
  onSignIn,
}: {
  orgId: string
  profile: HomeProfile
  onSave: (p: HomeProfile) => void
  onSignIn: (result: SignInResult, local: HomeProfile) => HomeProfile
}) {
  const [step, setStep] = useState<"email" | "details">("email")
  const [emailOnly, setEmailOnly] = useState<string | null>(null)
  const [name, setName] = useState(profile.name)
  const [phone, setPhone] = useState(formatPhone(profile.phone))
  const [tried, setTried] = useState(false)
  const next: HomeProfile = { ...profile, name: name.trim(), phone: phone.replace(/\D/g, "") }
  const nameOk = next.name.length >= 2
  const phoneOk = next.phone.length >= 10 && next.phone.length <= 11

  function submit(event: FormEvent) {
    event.preventDefault()
    setTried(true)
    if (hasProfile(next)) onSave(emailOnly ? { ...next, email: emailOnly } : next)
  }

  return (
    <div className="menu-pop mx-auto mt-6 max-w-md space-y-4 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-stone-200">
      <div>
        <span className="flex size-12 items-center justify-center rounded-2xl bg-[var(--m-soft)]">
          <UserRound className="size-6 text-[var(--m-accent)]" />
        </span>
        <h2 className="mt-3 text-2xl font-bold text-stone-900">{step === "email" ? "Olá! Vamos começar" : emailOnly ? "E-mail confirmado!" : "Seus dados"}</h2>
        <p className="text-sm text-stone-500">
          {step === "email"
            ? "Entre com o seu e-mail: mandamos um código para confirmar. Assim o seu cadastro vale em qualquer celular."
            : "Agora o seu nome e WhatsApp. Endereço e pagamento você escolhe quando for finalizar o pedido."}
        </p>
      </div>
      {step === "email" ? (
        <EmailVerify
          orgId={orgId}
          onSkip={() => setStep("details")}
          onVerified={(result, email) => {
            const merged = onSignIn(result, profile)
            if (!hasProfile(merged)) {
              setEmailOnly(email)
              setName(merged.name)
              setPhone(formatPhone(merged.phone))
              setStep("details")
            }
          }}
        />
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <label className="block">
            <Label>Seu nome</Label>
            <input value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} autoComplete="name" autoFocus className={field} />
            {tried && !nameOk ? <span className="mt-1 block text-sm text-red-600">Escreva o seu nome.</span> : null}
          </label>
          <label className="block">
            <Label>Seu WhatsApp</Label>
            <input value={phone} onChange={(e) => setPhone(formatPhone(e.target.value))} inputMode="tel" autoComplete="tel" placeholder="(11) 99999-0000" className={field} />
            {tried && !phoneOk ? <span className="mt-1 block text-sm text-red-600">Informe o WhatsApp com DDD.</span> : null}
          </label>
          <button type="submit" className="flex h-12 w-full items-center justify-center rounded-2xl bg-[var(--m-accent)] font-bold text-[var(--m-ink)]">
            Ver o cardápio
          </button>
          {emailOnly ? null : (
            <p className="text-center text-xs text-stone-400">
              Fica salvo só neste celular.{" "}
              <button type="button" onClick={() => setStep("email")} className="font-semibold underline">
                Usar e-mail
              </button>
            </p>
          )}
        </form>
      )}
    </div>
  )
}

/** Dentro de "Meu cadastro": confirmar o e-mail depois, ou sair deste celular. */
function ProfileAccount({
  orgId,
  profile,
  signedIn,
  onSignIn,
  onSignOut,
}: {
  orgId: string
  profile: HomeProfile
  signedIn: boolean
  onSignIn: (result: SignInResult, local: HomeProfile) => HomeProfile
  onSignOut: () => void
}) {
  const [open, setOpen] = useState(false)
  if (signedIn) {
    return (
      <div className="rounded-2xl bg-emerald-50 p-3 ring-1 ring-emerald-200">
        <p className="text-sm text-emerald-900">
          <Check className="mr-1 inline size-4" />
          Cadastro confirmado{profile.email ? ` com ${profile.email}` : ""}: vale em qualquer celular.
        </p>
        <button type="button" onClick={onSignOut} className="mt-2 text-sm font-semibold text-emerald-900 underline">
          Sair deste celular
        </button>
      </div>
    )
  }
  return (
    <div className="rounded-2xl bg-stone-50 p-3 ring-1 ring-stone-200">
      <p className="text-sm text-stone-700">O seu cadastro está só neste celular.</p>
      {open ? (
        <div className="mt-3">
          <EmailVerify orgId={orgId} onVerified={(result) => void onSignIn(result, profile)} />
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="mt-2 text-sm font-semibold text-stone-900 underline">
          Confirmar e-mail para usar em outro celular
        </button>
      )}
    </div>
  )
}
