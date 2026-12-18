import { useState, type ReactNode } from "react"
import { toast } from "sonner"
import { Bike, Clock, Copy, CreditCard, ExternalLink, MessageCircle, Plus, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { useHomeSettings, useSaveHomeSettings } from "@/hooks/useHomeOrders"
import { DEFAULT_HOME_SETTINGS, type HomeSettings } from "@/services/homeOrdersApi"

import { formatPhone } from "./deliveryInfo"
import { WEEKDAYS, type HomeHour } from "./homeHours"
import { publicMenuUrl } from "./menuLinks"
import { normalizePixKey, PIX_KEY_TYPES, pixKeyProblem, type PixKeyType } from "./pix"

const toNumber = (v: string) => {
  const n = Number(v.replace(/\./g, "").replace(",", "."))
  return Number.isFinite(n) ? n : 0
}
const money = (n: number) => (n ? String(n).replace(".", ",") : "")

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="space-y-2 rounded-lg border p-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  )
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4" />
      {children}
    </label>
  )
}

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium">{label}</span>
      {children}
      {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  )
}

/** Configuração do pedido de casa (delivery / retirada) da filial. Só para quem cuida do cardápio. */
export function HomeOrdersSettingsDialog({ orgId, branchId, onClose }: { orgId: string; branchId: string; onClose: () => void }) {
  const settings = useHomeSettings(branchId)
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Bike className="size-5" />
            Pedidos de casa (delivery e retirada)
          </DialogTitle>
          <DialogDescription>
            O cliente abre o link do cardápio, monta o pedido e escolhe entregar ou retirar. O pedido chega na tela Delivery do PDV (com som) e o
            cliente manda também pelo WhatsApp da loja.
          </DialogDescription>
        </DialogHeader>
        {settings.isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Carregando...</p>
        ) : settings.data === null ? (
          <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
            Ainda não liberado: rode o script restaurant_home_orders.sql no Supabase.
          </p>
        ) : (
          <SettingsForm key={branchId} orgId={orgId} branchId={branchId} initial={settings.data ?? DEFAULT_HOME_SETTINGS} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  )
}

function SettingsForm({ orgId, branchId, initial, onClose }: { orgId: string; branchId: string; initial: HomeSettings; onClose: () => void }) {
  const save = useSaveHomeSettings()
  const [s, setS] = useState<HomeSettings>(initial)
  const [whats, setWhats] = useState(formatPhone((initial.whatsapp ?? "").replace(/^55/, "")))
  const [byZone, setByZone] = useState(initial.delivery_zones.length > 0)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof HomeSettings>(key: K, value: HomeSettings[K]) => setS((cur) => ({ ...cur, [key]: value }))
  const url = publicMenuUrl(orgId, `filial=${branchId}`)
  const pixType = (s.pix_key_type ?? "cnpj") as PixKeyType

  async function submit() {
    setError(null)
    if (s.pay_pix) {
      const problem = pixKeyProblem(pixType, s.pix_key ?? "")
      if (problem) return setError(`Pix: ${problem}`)
    }
    const zones = byZone ? s.delivery_zones.filter((z) => z.name.trim()) : []
    if (byZone && s.home_delivery && zones.length === 0) return setError("Cadastre pelo menos um bairro com a taxa, ou use a taxa única.")
    try {
      await save.mutateAsync({
        branchId,
        settings: {
          ...s,
          whatsapp: whats.replace(/\D/g, "") || null,
          delivery_zones: zones,
          pix_key: s.pay_pix ? normalizePixKey(pixType, s.pix_key ?? "") : s.pix_key,
          pix_key_type: s.pay_pix ? pixType : s.pix_key_type,
        },
      })
      toast.success(s.home_orders ? "Pedidos de casa ligados. Divulgue o link!" : "Configuração salva.")
      onClose()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="space-y-3">
      <label className="flex items-start gap-3 rounded-lg border-2 border-primary/40 bg-primary/5 p-3">
        <input type="checkbox" checked={s.home_orders} onChange={(e) => set("home_orders", e.target.checked)} className="mt-0.5 size-5" />
        <span>
          <span className="block font-semibold">Receber pedidos de casa pelo cardápio</span>
          <span className="block text-xs text-muted-foreground">Desligado, o link só mostra o cardápio, sem pedir.</span>
        </span>
      </label>

      <Section icon={<MessageCircle className="size-4" />} title="WhatsApp da loja">
        <Field label="Número que recebe os pedidos" hint="O cliente manda o pedido para este número e fala com a loja por ele.">
          <Input value={whats} onChange={(e) => setWhats(formatPhone(e.target.value))} inputMode="tel" placeholder="(11) 99999-0000" />
        </Field>
      </Section>

      <Section icon={<Bike className="size-4" />} title="Entrega e retirada">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Check checked={s.home_delivery} onChange={(v) => set("home_delivery", v)}>
              Faz entrega
            </Check>
            {s.home_delivery ? (
              <Field label="Tempo médio de entrega (min)">
                <Input type="number" min={5} max={300} value={s.delivery_eta_min} onChange={(e) => set("delivery_eta_min", Math.round(toNumber(e.target.value)))} />
              </Field>
            ) : null}
          </div>
          <div className="space-y-2">
            <Check checked={s.home_pickup} onChange={(v) => set("home_pickup", v)}>
              Cliente pode retirar na loja
            </Check>
            {s.home_pickup ? (
              <Field label="Tempo médio para ficar pronto (min)">
                <Input type="number" min={5} max={300} value={s.pickup_eta_min} onChange={(e) => set("pickup_eta_min", Math.round(toNumber(e.target.value)))} />
              </Field>
            ) : null}
          </div>
        </div>

        {s.home_delivery ? (
          <div className="space-y-2 border-t pt-2">
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input type="radio" checked={!byZone} onChange={() => setByZone(false)} />
                Taxa única
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" checked={byZone} onChange={() => setByZone(true)} />
                Taxa por bairro (entrega só nos bairros da lista)
              </label>
            </div>
            {!byZone ? (
              <Field label="Taxa de entrega (R$)">
                <Input inputMode="decimal" value={money(s.delivery_fee)} placeholder="0 = grátis" onChange={(e) => set("delivery_fee", toNumber(e.target.value))} />
              </Field>
            ) : (
              <div className="space-y-1.5">
                {s.delivery_zones.map((z, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Input
                      aria-label={`Bairro ${i + 1}`}
                      value={z.name}
                      placeholder="Bairro"
                      onChange={(e) => set("delivery_zones", s.delivery_zones.map((x, j) => (j === i ? { ...x, name: e.target.value.slice(0, 60) } : x)))}
                    />
                    <Input
                      aria-label={`Taxa do bairro ${i + 1}`}
                      className="w-28"
                      inputMode="decimal"
                      value={money(z.fee)}
                      placeholder="Taxa"
                      onChange={(e) => set("delivery_zones", s.delivery_zones.map((x, j) => (j === i ? { ...x, fee: toNumber(e.target.value) } : x)))}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Tirar o bairro ${z.name || i + 1}`}
                      onClick={() => set("delivery_zones", s.delivery_zones.filter((_, j) => j !== i))}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" onClick={() => set("delivery_zones", [...s.delivery_zones, { name: "", fee: 0 }])}>
                  <Plus className="size-4" />
                  Adicionar bairro
                </Button>
              </div>
            )}
            <Field label="Entrega grátis a partir de (R$)" hint="Deixe vazio para sempre cobrar a taxa.">
              <Input inputMode="decimal" value={money(s.free_delivery_over ?? 0)} onChange={(e) => set("free_delivery_over", toNumber(e.target.value) || null)} />
            </Field>
          </div>
        ) : null}
        <Field label="Pedido mínimo (R$)" hint="Vale para entrega e retirada. Vazio = sem mínimo.">
          <Input inputMode="decimal" value={money(s.min_order)} onChange={(e) => set("min_order", toNumber(e.target.value))} />
        </Field>
      </Section>

      <Section icon={<CreditCard className="size-4" />} title="Formas de pagamento">
        <div className="flex flex-wrap gap-4">
          <Check checked={s.pay_card} onChange={(v) => set("pay_card", v)}>
            Cartão na entrega/retirada
          </Check>
          <Check checked={s.pay_cash} onChange={(v) => set("pay_cash", v)}>
            Dinheiro (com troco)
          </Check>
          <Check checked={s.pay_pix} onChange={(v) => set("pay_pix", v)}>
            Pix na hora do pedido
          </Check>
        </div>
        {s.pay_pix ? (
          <div className="grid gap-2 rounded-lg bg-muted/50 p-2 sm:grid-cols-2">
            <p className="text-xs text-muted-foreground sm:col-span-2">
              O cliente recebe o QR Code e o "copia e cola" com o valor exato do pedido. O dinheiro cai direto na sua conta: confira antes de aceitar.
            </p>
            <Field label="Tipo da chave">
              <Select value={pixType} onValueChange={(v) => set("pix_key_type", v as PixKeyType)} options={PIX_KEY_TYPES.map((t) => ({ value: t.value, label: t.label }))} />
            </Field>
            <Field label="Chave Pix">
              <Input
                value={s.pix_key ?? ""}
                placeholder={PIX_KEY_TYPES.find((t) => t.value === pixType)?.placeholder}
                onChange={(e) => set("pix_key", e.target.value.slice(0, 77))}
              />
            </Field>
            <Field label="Nome do recebedor" hint="Como aparece no banco (até 25 letras).">
              <Input value={s.pix_name ?? ""} onChange={(e) => set("pix_name", e.target.value.slice(0, 25))} />
            </Field>
            <Field label="Cidade do recebedor">
              <Input value={s.pix_city ?? ""} onChange={(e) => set("pix_city", e.target.value.slice(0, 15))} />
            </Field>
          </div>
        ) : null}
      </Section>

      <Section icon={<Clock className="size-4" />} title="Horário para receber pedidos">
        <HoursEditor hours={s.hours} onChange={(hours) => set("hours", hours)} />
        <Field label="Aviso para o cliente (opcional)" hint='Ex.: "Entregamos só até as 23h" ou "Domingo fazemos só retirada".'>
          <Input value={s.home_notice ?? ""} onChange={(e) => set("home_notice", e.target.value.slice(0, 200))} />
        </Field>
      </Section>

      <Section icon={<ExternalLink className="size-4" />} title="Link para divulgar (Instagram, WhatsApp, Google)">
        <div className="flex gap-2">
          <Input readOnly value={url} aria-label="Link dos pedidos de casa" onFocus={(e) => e.target.select()} />
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Copiar link"
            onClick={() => void navigator.clipboard.writeText(url).then(() => toast.success("Link copiado."))}
          >
            <Copy className="size-4" />
          </Button>
          <Button type="button" variant="outline" size="icon" aria-label="Abrir como o cliente" asChild>
            <a href={url} target="_blank" rel="noreferrer">
              <ExternalLink className="size-4" />
            </a>
          </Button>
        </div>
      </Section>

      {error ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</p> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="button" disabled={save.isPending} onClick={() => void submit()}>
          {save.isPending ? "Salvando..." : "Salvar"}
        </Button>
      </DialogFooter>
    </div>
  )
}

/** Um ou dois turnos por dia (ex.: almoço e jantar). Sem nenhum horário = recebe a qualquer hora. */
function HoursEditor({ hours, onChange }: { hours: HomeHour[]; onChange: (hours: HomeHour[]) => void }) {
  const byDay = (d: number) => hours.filter((h) => h.d === d)
  const replaceDay = (d: number, list: HomeHour[]) => onChange([...hours.filter((h) => h.d !== d), ...list].sort((a, b) => a.d - b.d || a.open.localeCompare(b.open)))

  return (
    <div className="space-y-1.5">
      <p className="text-xs text-muted-foreground">
        {hours.length === 0 ? "Sem horário: recebe pedidos a qualquer hora (use “Pausar pedidos online” no PDV quando fechar)." : "Fora destes horários o cardápio mostra “Fechado” e quando abre."}
        {" "}Fechar depois da meia-noite? Ex.: 18:00 às 02:00.
      </p>
      {WEEKDAYS.map((label, d) => {
        const list = byDay(d)
        return (
          <div key={d} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="w-20 font-medium">{label}</span>
            {list.length === 0 ? <span className="text-muted-foreground">Fechado</span> : null}
            {list.map((h, i) => (
              <span key={i} className="inline-flex items-center gap-1">
                <input
                  type="time"
                  aria-label={`${label}: abre`}
                  value={h.open}
                  onChange={(e) => replaceDay(d, list.map((x, j) => (j === i ? { ...x, open: e.target.value } : x)))}
                  className="h-8 rounded-md border bg-[color:var(--bg-surface)] px-1.5"
                />
                às
                <input
                  type="time"
                  aria-label={`${label}: fecha`}
                  value={h.close}
                  onChange={(e) => replaceDay(d, list.map((x, j) => (j === i ? { ...x, close: e.target.value } : x)))}
                  className="h-8 rounded-md border bg-[color:var(--bg-surface)] px-1.5"
                />
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`${label}: tirar o turno`} onClick={() => replaceDay(d, list.filter((_, j) => j !== i))}>
                  <Trash2 className="size-3.5" />
                </Button>
              </span>
            ))}
            {list.length < 2 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => replaceDay(d, [...list, list.length === 0 ? { d, open: "18:00", close: "23:00" } : { d, open: "11:00", close: "15:00" }])}
              >
                <Plus className="size-3.5" />
                {list.length === 0 ? "Abrir" : "Outro turno"}
              </Button>
            ) : null}
            {d === 1 && list.length > 0 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                title="Copia o horário de segunda para os outros dias"
                onClick={() => onChange([0, 1, 2, 3, 4, 5, 6].flatMap((day) => list.map((x) => ({ ...x, d: day }))))}
              >
                Repetir em todos os dias
              </Button>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
