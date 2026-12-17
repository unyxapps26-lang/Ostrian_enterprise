// Abas de cadastro da ficha do fornecedor: Cadastro, Comercial, Financeiro e Fiscal.
// O mesmo campo serve para ler (texto) e para editar (input), conforme `editing`.

import { useState, type ReactNode } from "react"
import { Loader2, Search } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { formatDocument, onlyDigits } from "@/lib/document"
import { formatDateBR } from "@/lib/format"
import { cn } from "@/lib/utils"
import { formatCep, lookupCep } from "@/services/viaCep"
import { lookupCnpj } from "@/services/suppliersApi"

import { formatBRL } from "../erp/helpers"
import { textareaClass } from "../erp/ui"
import {
  IE_INDICATORS,
  PAYMENT_METHODS,
  STATUS_LABEL,
  SUPPLY_TYPES,
  TAX_REGIMES,
  WEEK_DAYS,
  type FinanceForm,
  type SupplierForm,
} from "./supplierModel"

type Options = ReadonlyArray<readonly [string, string]>

interface Ctx<F> {
  form: F
  set: <K extends keyof F>(key: K, value: F[K]) => void
  editing: boolean
  errors: Record<string, string>
}

function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border bg-white p-4 shadow-sm dark:bg-[color:var(--bg-surface)]">
      <header className="mb-3">
        <h3 className="text-sm font-semibold text-[color:var(--text-primary)]">{title}</h3>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </header>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
    </section>
  )
}

function Slot({ label, error, span = 1, children }: { label: string; error?: string; span?: 1 | 2 | 4; children: ReactNode }) {
  return (
    <div className={cn("min-w-0 space-y-1 text-sm", span === 2 && "sm:col-span-2", span === 4 && "sm:col-span-2 lg:col-span-4")}>
      <span className="block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
      {error ? <span className="block text-xs text-rose-600 dark:text-rose-300">{error}</span> : null}
    </div>
  )
}

function Value({ children }: { children: ReactNode }) {
  const empty = children === null || children === undefined || children === ""
  return <p className={cn("break-words", empty ? "text-muted-foreground" : "text-[color:var(--text-primary)]")}>{empty ? "—" : children}</p>
}

function makeFields<F extends Record<string, unknown>>(ctx: Ctx<F>) {
  const { form, set, editing, errors } = ctx
  const text = (key: keyof F & string) => String(form[key] ?? "")

  return {
    Text({ k, label, span, placeholder, type, display }: {
      k: keyof F & string; label: string; span?: 1 | 2 | 4; placeholder?: string; type?: string; display?: (v: string) => ReactNode
    }) {
      return (
        <Slot label={label} error={errors[k]} span={span}>
          {editing ? (
            <Input
              type={type}
              value={text(k)}
              placeholder={placeholder}
              aria-invalid={Boolean(errors[k])}
              onChange={(e) => set(k, e.target.value as F[typeof k])}
            />
          ) : (
            <Value>{text(k) ? (display ? display(text(k)) : text(k)) : ""}</Value>
          )}
        </Slot>
      )
    },
    Area({ k, label, placeholder }: { k: keyof F & string; label: string; placeholder?: string }) {
      return (
        <Slot label={label} error={errors[k]} span={4}>
          {editing ? (
            <textarea className={textareaClass} value={text(k)} placeholder={placeholder} onChange={(e) => set(k, e.target.value as F[typeof k])} />
          ) : (
            <Value>{text(k) ? <span className="whitespace-pre-line">{text(k)}</span> : ""}</Value>
          )}
        </Slot>
      )
    },
    Choice({ k, label, options, span }: { k: keyof F & string; label: string; options: Options; span?: 1 | 2 | 4 }) {
      return (
        <Slot label={label} error={errors[k]} span={span}>
          {editing ? (
            <Select
              aria-label={label}
              value={text(k)}
              onValueChange={(value) => set(k, value as F[typeof k])}
              options={[{ value: "", label: "Não informado" }, ...options.map(([value, name]) => ({ value, label: name }))]}
            />
          ) : (
            <Value>{options.find(([value]) => value === text(k))?.[1] ?? ""}</Value>
          )}
        </Slot>
      )
    },
    Chips({ k, label, options, span = 2 }: { k: keyof F & string; label: string; options: Options; span?: 1 | 2 | 4 }) {
      const selected = (form[k] as string[]) ?? []
      if (!editing) {
        return (
          <Slot label={label} span={span}>
            <Value>{options.filter(([value]) => selected.includes(value)).map(([, name]) => name).join(", ")}</Value>
          </Slot>
        )
      }
      return (
        <Slot label={label} span={span}>
          <div className="flex flex-wrap gap-1.5">
            {options.map(([value, name]) => {
              const on = selected.includes(value)
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set(k, (on ? selected.filter((v) => v !== value) : [...selected, value]) as F[typeof k])}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs transition",
                    on
                      ? "border-[color:var(--primary)] bg-[color:var(--primary)] text-[color:var(--primary-foreground)]"
                      : "hover:border-[color:var(--primary)]/50"
                  )}
                >
                  {name}
                </button>
              )
            })}
          </div>
        </Slot>
      )
    },
    Check({ k, label, hint }: { k: keyof F & string; label: string; hint?: string }) {
      const on = Boolean(form[k])
      if (!editing) {
        return (
          <Slot label={label}>
            <Value>{on ? "Sim" : "Não"}</Value>
          </Slot>
        )
      }
      return (
        <label className="flex items-start gap-2 rounded-lg border px-3 py-2 text-sm" title={hint}>
          <input type="checkbox" className="mt-0.5" checked={on} onChange={(e) => set(k, e.target.checked as F[typeof k])} />
          <span>
            {label}
            {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
          </span>
        </label>
      )
    },
  }
}

// ---------------------------------------------------------------- Cadastro

export function CadastroTab({ ctx, onError }: { ctx: Ctx<SupplierForm>; onError: (message: string | null) => void }) {
  const F = makeFields(ctx)
  const { form, set, editing } = ctx
  const [loading, setLoading] = useState<"cnpj" | "cep" | null>(null)
  const pj = form.person_type === "pj"

  async function fillFromCnpj() {
    setLoading("cnpj")
    onError(null)
    try {
      const d = await lookupCnpj(form.document)
      if (d.situation && d.situation.toUpperCase() !== "ATIVA") onError(`Atenção: na Receita, este CNPJ está ${d.situation.toLowerCase()}.`)
      const keep = (current: string, next: string) => current.trim() || next
      set("legal_name", d.legal_name)
      set("name", keep(form.name, d.trade_name || d.legal_name))
      if (d.founded_on) set("founded_on", d.founded_on)
      set("postal_code", keep(form.postal_code, d.postal_code))
      set("address_line", keep(form.address_line, d.address_line))
      set("address_number", keep(form.address_number, d.address_number))
      set("complement", keep(form.complement, d.complement))
      set("neighborhood", keep(form.neighborhood, d.neighborhood))
      set("city", keep(form.city, d.city))
      set("state", keep(form.state, d.state))
      set("ibge_code", keep(form.ibge_code, d.ibge_code))
      set("phone", keep(form.phone, d.phone))
      set("email", keep(form.email, d.email))
      set("cnae_main", keep(form.cnae_main, d.cnae_main))
      if (d.tax_regime && !form.tax_regime) set("tax_regime", d.tax_regime)
    } catch (error) {
      onError(error instanceof Error ? error.message : "Não foi possível consultar o CNPJ.")
    } finally {
      setLoading(null)
    }
  }

  async function fillFromCep() {
    setLoading("cep")
    onError(null)
    try {
      const a = await lookupCep(form.postal_code)
      set("postal_code", a.cep)
      set("address_line", a.logradouro || form.address_line)
      set("neighborhood", a.bairro || form.neighborhood)
      set("city", a.localidade)
      set("state", a.uf)
      set("ibge_code", a.ibge)
    } catch (error) {
      onError(error instanceof Error ? error.message : "Não foi possível buscar o CEP.")
    } finally {
      setLoading(null)
    }
  }

  return (
    <div className="space-y-3">
      <Group title="Identificação">
        <Slot label="Tipo de pessoa">
          {editing ? (
            <div className="flex gap-1 rounded-lg border p-1">
              {(["pj", "pf"] as const).map((type) => (
                <Button
                  key={type}
                  type="button"
                  size="sm"
                  variant={form.person_type === type ? "default" : "ghost"}
                  className="h-7 flex-1 text-xs"
                  onClick={() => set("person_type", type)}
                >
                  {type === "pj" ? "Pessoa jurídica" : "Pessoa física"}
                </Button>
              ))}
            </div>
          ) : (
            <Value>{pj ? "Pessoa jurídica" : "Pessoa física"}</Value>
          )}
        </Slot>
        <Slot label={pj ? "CNPJ" : "CPF"} error={ctx.errors.document}>
          {editing ? (
            <div className="flex gap-1.5">
              <Input
                value={form.document}
                inputMode="numeric"
                placeholder={pj ? "00.000.000/0000-00" : "000.000.000-00"}
                aria-invalid={Boolean(ctx.errors.document)}
                onChange={(e) => set("document", e.target.value)}
                onBlur={() => set("document", formatDocument(form.document))}
              />
              {pj ? (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  title="Buscar dados na Receita"
                  aria-label="Buscar dados do CNPJ na Receita"
                  disabled={loading !== null || onlyDigits(form.document).length !== 14}
                  onClick={() => void fillFromCnpj()}
                >
                  {loading === "cnpj" ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
                </Button>
              ) : null}
            </div>
          ) : (
            <Value>{form.document ? formatDocument(form.document) : ""}</Value>
          )}
        </Slot>
        {pj ? F.Text({ k: "legal_name", label: "Razão social", span: 2 }) : null}
        {F.Text({ k: "name", label: pj ? "Nome fantasia *" : "Nome completo *", span: 2 })}
        {pj ? (
          F.Text({ k: "founded_on", label: "Data de abertura", type: "date", display: (v) => formatDateBR(v) })
        ) : (
          F.Text({ k: "birth_date", label: "Data de nascimento", type: "date", display: (v) => formatDateBR(v) })
        )}
        {editing && pj ? (
          <p className="self-end text-xs text-muted-foreground sm:col-span-2 lg:col-span-1">
            Digite o CNPJ e toque na lupa para trazer razão social, endereço e CNAE da Receita.
          </p>
        ) : null}
      </Group>

      <Group title="Endereço">
        <Slot label="CEP" error={ctx.errors.postal_code}>
          {editing ? (
            <div className="flex gap-1.5">
              <Input value={form.postal_code} inputMode="numeric" placeholder="00000-000" onChange={(e) => set("postal_code", formatCep(e.target.value))} />
              <Button
                type="button"
                variant="outline"
                size="icon"
                title="Buscar endereço pelo CEP"
                aria-label="Buscar endereço pelo CEP"
                disabled={loading !== null || onlyDigits(form.postal_code).length !== 8}
                onClick={() => void fillFromCep()}
              >
                {loading === "cep" ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
              </Button>
            </div>
          ) : (
            <Value>{form.postal_code ? formatCep(form.postal_code) : ""}</Value>
          )}
        </Slot>
        {F.Text({ k: "address_line", label: "Logradouro", span: 2 })}
        {F.Text({ k: "address_number", label: "Número" })}
        {F.Text({ k: "complement", label: "Complemento" })}
        {F.Text({ k: "neighborhood", label: "Bairro" })}
        {F.Text({ k: "city", label: "Cidade" })}
        {F.Text({ k: "state", label: "UF", placeholder: "SP" })}
        {F.Text({ k: "country", label: "País" })}
        {F.Text({ k: "ibge_code", label: "Código IBGE do município" })}
      </Group>

      <Group title="Contatos">
        {F.Text({ k: "contact_name", label: "Contato principal" })}
        {F.Text({ k: "contact_role", label: "Cargo / departamento" })}
        {F.Text({ k: "sales_rep", label: "Representante comercial" })}
        {F.Text({ k: "website", label: "Site", placeholder: "www..." })}
        {F.Text({ k: "phone", label: "Telefone" })}
        {F.Text({ k: "phone2", label: "Telefone 2" })}
        {F.Text({ k: "whatsapp", label: "WhatsApp" })}
        {F.Text({ k: "email", label: "E-mail comercial", type: "email" })}
        {F.Text({ k: "email_orders", label: "E-mail para pedidos", type: "email" })}
        {F.Text({ k: "email_invoices", label: "E-mail para notas fiscais", type: "email" })}
        {F.Text({ k: "email_financial", label: "E-mail financeiro", type: "email" })}
      </Group>

      <Group title="Classificação">
        {F.Text({ k: "category", label: "Categoria", placeholder: "Carnes, bebidas, hortifrúti..." })}
        {F.Text({ k: "service_region", label: "Região de atendimento", placeholder: "Grande SP" })}
        {F.Chips({ k: "supply_types", label: "Tipo de fornecimento", options: SUPPLY_TYPES })}
        {F.Text({ k: "brands", label: "Marcas comercializadas", span: 2 })}
        <Slot label="Etiquetas (separe por vírgula)" span={2}>
          {editing ? (
            <Input value={form.tags.join(", ")} placeholder="orgânico, entrega rápida" onChange={(e) => set("tags", e.target.value.split(","))} />
          ) : (
            <Value>{form.tags.filter(Boolean).join(", ")}</Value>
          )}
        </Slot>
        {F.Check({ k: "exclusive", label: "Fornecedor exclusivo", hint: "Só ele fornece algum item" })}
        {F.Check({ k: "international", label: "Fornecedor internacional" })}
      </Group>

      <Group title="Controle" hint="Bloqueado, inativo ou sem permissão de compras não recebe pedido de compra.">
        <Slot label="Situação">
          {editing ? (
            <Select
              aria-label="Situação"
              value={form.status}
              onValueChange={(value) => set("status", value as SupplierForm["status"])}
              options={(Object.keys(STATUS_LABEL) as Array<keyof typeof STATUS_LABEL>).map((value) => ({ value, label: STATUS_LABEL[value] }))}
            />
          ) : (
            <Value>{STATUS_LABEL[form.status]}</Value>
          )}
        </Slot>
        {form.status === "inactive" || form.status === "blocked" ? (
          F.Text({ k: "status_reason", label: "Motivo *", span: 2, placeholder: "Ex.: atrasos seguidos na entrega" })
        ) : null}
        {F.Check({ k: "allow_purchases", label: "Permitir compras" })}
        {F.Check({ k: "preferred", label: "Preferencial", hint: "Aparece primeiro na comparação de preços" })}
        {F.Check({ k: "homologated", label: "Homologado", hint: "Documentos e qualidade conferidos" })}
        {F.Check({ k: "strategic", label: "Estratégico" })}
        {F.Check({ k: "temporary", label: "Temporário" })}
        {F.Check({ k: "requires_approval", label: "Compra precisa de aprovação" })}
        {F.Area({ k: "notes", label: "Observações gerais" })}
      </Group>
    </div>
  )
}

// ---------------------------------------------------------------- Comercial

export function ComercialTab({ ctx }: { ctx: Ctx<SupplierForm> }) {
  const F = makeFields(ctx)
  const money = (v: string) => formatBRL(Number(v.replace(/\./g, "").replace(",", ".")))
  return (
    <div className="space-y-3">
      <Group title="Pagamento">
        {F.Text({ k: "payment_terms", label: "Condições de pagamento", placeholder: "28 dias, 30/60...", span: 2 })}
        {F.Text({ k: "payment_days", label: "Prazo de pagamento (dias)", display: (v) => `${v} dias` })}
        {F.Chips({ k: "payment_methods", label: "Formas aceitas", options: PAYMENT_METHODS, span: 4 })}
      </Group>
      <Group title="Entrega e frete">
        {F.Text({ k: "lead_time_days", label: "Prazo médio de entrega (dias)", display: (v) => `${v} dia(s)` })}
        {F.Text({ k: "min_order", label: "Pedido mínimo (R$)", display: money })}
        {F.Text({ k: "free_freight_from", label: "Frete grátis a partir de (R$)", display: money })}
        {F.Choice({ k: "freight_policy", label: "Frete", options: [["cif", "CIF (por conta do fornecedor)"], ["fob", "FOB (por nossa conta)"], ["outro", "Outro"]] })}
        {F.Chips({ k: "delivery_days", label: "Dias de entrega", options: WEEK_DAYS })}
        {F.Text({ k: "receiving_hours", label: "Horário de recebimento", placeholder: "7h às 10h", span: 2 })}
      </Group>
      <Group title="Negociação">
        {F.Area({ k: "discount_notes", label: "Descontos (comerciais e por volume)", placeholder: "5% acima de 20 caixas..." })}
        {F.Area({ k: "return_policy", label: "Troca, devolução e garantia" })}
        {F.Area({ k: "commercial_notes", label: "Condições especiais e observações comerciais" })}
      </Group>
    </div>
  )
}

// ---------------------------------------------------------------- Financeiro (dados bancários)

export function FinanceiroFields({ ctx }: { ctx: Ctx<FinanceForm> }) {
  const F = makeFields(ctx)
  return (
    <div className="space-y-3">
      <Group title="Dados bancários" hint="Visível só para quem acessa o Financeiro. Toda alteração fica no histórico.">
        {F.Text({ k: "bank_name", label: "Banco" })}
        {F.Text({ k: "bank_code", label: "Código do banco", placeholder: "341" })}
        {F.Text({ k: "agency", label: "Agência" })}
        {F.Text({ k: "agency_digit", label: "Dígito da agência" })}
        {F.Text({ k: "account", label: "Conta" })}
        {F.Text({ k: "account_digit", label: "Dígito da conta" })}
        {F.Choice({ k: "account_type", label: "Tipo de conta", options: [["corrente", "Corrente"], ["poupanca", "Poupança"], ["pagamento", "Pagamento"]] })}
        {F.Text({ k: "holder_name", label: "Titular" })}
        {F.Text({ k: "holder_document", label: "CPF/CNPJ do titular", display: (v) => formatDocument(v) })}
        {F.Choice({ k: "pix_key_type", label: "Tipo de chave PIX", options: [["cnpj", "CNPJ"], ["cpf", "CPF"], ["email", "E-mail"], ["telefone", "Telefone"], ["aleatoria", "Aleatória"]] })}
        {F.Text({ k: "pix_key", label: "Chave PIX", span: 2 })}
      </Group>
      <Group title="Condições financeiras">
        {F.Text({ k: "payment_condition", label: "Condição de pagamento padrão", span: 2 })}
        {F.Text({ k: "credit_limit", label: "Limite de crédito (R$)", display: (v) => formatBRL(Number(v)) })}
        {F.Text({ k: "max_payment_days", label: "Prazo máximo (dias)" })}
        {F.Area({ k: "financial_notes", label: "Observações financeiras" })}
      </Group>
    </div>
  )
}

// ---------------------------------------------------------------- Fiscal

export function FiscalTab({ ctx }: { ctx: Ctx<SupplierForm> }) {
  const F = makeFields(ctx)
  return (
    <div className="space-y-3">
      <Group title="Inscrições">
        {F.Text({ k: "state_registration", label: "Inscrição estadual" })}
        {F.Choice({ k: "ie_indicator", label: "Indicador de IE", options: IE_INDICATORS })}
        {F.Text({ k: "municipal_registration", label: "Inscrição municipal" })}
      </Group>
      <Group title="Tributação">
        {F.Choice({ k: "tax_regime", label: "Regime tributário", options: TAX_REGIMES })}
        {F.Choice({ k: "crt", label: "CRT", options: [["1", "1 - Simples Nacional"], ["2", "2 - Simples (excesso de sublimite)"], ["3", "3 - Regime normal"], ["4", "4 - MEI"]] })}
        {F.Text({ k: "cnae_main", label: "CNAE principal", span: 2 })}
        {F.Area({ k: "cnaes_secondary", label: "CNAEs secundários" })}
        {F.Area({ k: "fiscal_notes", label: "Retenções e informações fiscais complementares" })}
      </Group>
    </div>
  )
}

export type { Ctx }
