// Configurações > Fiscal: emitente da NFC-e por filial (cada filial é um emitente).
import { useState } from "react"
import type { FormEvent } from "react"
import { CheckCircle2, Eye, EyeOff, Search } from "lucide-react"

import { StateBlock } from "@/components/shared/StateBlock"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { useFiscalBranchStatus, useFiscalSettings, useSaveFiscalSettings } from "@/hooks/useFiscal"
import { formatDocument, onlyDigits } from "@/lib/document"
import type { FiscalSettingsInput } from "@/services/fiscalApi"
import { formatCep, lookupCep } from "@/services/viaCep"
import type { Branch, FiscalProvider, FiscalSettings, FiscalTaxRegime, Organization } from "@/types/domain"

import { Field, FormError, Notice, SectionCard } from "../erp/ui"

const providerLabel: Record<FiscalProvider, string> = {
  none: "Nenhum (ainda não emite)",
  enotas: "eNotas / Nota Gateway",
  focusnfe: "Focus NFe",
  plugnotas: "PlugNotas (Tecnospeed)",
  nuvemfiscal: "Nuvem Fiscal",
}

const regimeLabel: Record<FiscalTaxRegime, string> = {
  simples: "Simples Nacional",
  simples_excesso: "Simples Nacional – excesso de sublimite",
  normal: "Regime normal (Lucro Presumido / Real)",
  mei: "MEI",
}

type Form = {
  cnpj: string
  state_registration: string
  municipal_registration: string
  legal_name: string
  trade_name: string
  tax_regime: FiscalTaxRegime
  postal_code: string
  street: string
  street_number: string
  district: string
  city: string
  state: string
  ibge_city_code: string
  phone: string
  environment: "homologacao" | "producao"
  nfce_series: string
  nfce_next_number: string
  csc_id: string
  csc_token: string
  default_cfop: string
  provider: FiscalProvider
  provider_company_id: string
  certificate_expires_at: string
}

function buildForm(settings: FiscalSettings | null, organization: Organization | null | undefined, branch: Branch): Form {
  return {
    cnpj: formatDocument(settings?.cnpj ?? organization?.document ?? ""),
    state_registration: settings?.state_registration ?? "",
    municipal_registration: settings?.municipal_registration ?? "",
    legal_name: settings?.legal_name ?? organization?.name ?? "",
    trade_name: settings?.trade_name ?? organization?.trade_name ?? "",
    tax_regime: settings?.tax_regime ?? "simples",
    postal_code: formatCep(settings?.postal_code ?? ""),
    street: settings?.street ?? branch.address ?? "",
    street_number: settings?.street_number ?? "",
    district: settings?.district ?? "",
    city: settings?.city ?? branch.city ?? "",
    state: settings?.state ?? branch.state ?? "",
    ibge_city_code: settings?.ibge_city_code ?? "",
    phone: settings?.phone ?? "",
    environment: settings?.environment ?? "homologacao",
    nfce_series: String(settings?.nfce_series ?? 1),
    nfce_next_number: String(settings?.nfce_next_number ?? 1),
    csc_id: settings?.csc_id ?? "",
    csc_token: settings?.csc_token ?? "",
    default_cfop: settings?.default_cfop ?? "5102",
    provider: settings?.provider ?? "none",
    provider_company_id: settings?.provider_company_id ?? "",
    certificate_expires_at: settings?.certificate_expires_at ?? "",
  }
}

function toInput(branchId: string, form: Form): FiscalSettingsInput {
  const text = (value: string) => value.trim() || null
  const series = Math.round(Number(form.nfce_series))
  const next = Math.round(Number(form.nfce_next_number))
  if (!Number.isFinite(series) || series < 0 || series > 999) throw new Error("A série da NFC-e vai de 0 a 999.")
  if (!Number.isFinite(next) || next < 1) throw new Error("O próximo número da NFC-e deve ser 1 ou maior.")
  const cnpj = onlyDigits(form.cnpj)
  if (cnpj && cnpj.length !== 14) throw new Error("O emitente da NFC-e precisa de CNPJ (14 dígitos).")
  return {
    branch_id: branchId,
    cnpj: cnpj || null,
    state_registration: text(form.state_registration),
    municipal_registration: text(form.municipal_registration),
    legal_name: text(form.legal_name),
    trade_name: text(form.trade_name),
    tax_regime: form.tax_regime,
    postal_code: onlyDigits(form.postal_code) || null,
    street: text(form.street),
    street_number: text(form.street_number),
    district: text(form.district),
    city: text(form.city),
    state: text(form.state.toUpperCase()),
    ibge_city_code: onlyDigits(form.ibge_city_code) || null,
    phone: text(form.phone),
    environment: form.environment,
    nfce_series: series,
    nfce_next_number: next,
    csc_id: text(form.csc_id),
    csc_token: text(form.csc_token),
    default_cfop: onlyDigits(form.default_cfop) || "5102",
    provider: form.provider,
    provider_company_id: text(form.provider_company_id),
    certificate_expires_at: form.certificate_expires_at || null,
  }
}

function BranchFiscalForm({
  branch,
  settings,
  organization,
  disabled,
}: {
  branch: Branch
  settings: FiscalSettings | null
  organization: Organization | null | undefined
  disabled: boolean
}) {
  const save = useSaveFiscalSettings()
  const status = useFiscalBranchStatus(branch.id)
  const [form, setForm] = useState<Form>(() => buildForm(settings, organization, branch))
  const [error, setError] = useState<string | null>(null)
  const [showToken, setShowToken] = useState(false)
  const [cepLoading, setCepLoading] = useState(false)
  const [now] = useState(() => Date.now())
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }))

  async function fillFromCep() {
    setError(null)
    setCepLoading(true)
    try {
      const address = await lookupCep(form.postal_code)
      set({
        postal_code: formatCep(address.cep),
        street: address.logradouro || form.street,
        district: address.bairro || form.district,
        city: address.localidade,
        state: address.uf,
        ibge_city_code: address.ibge,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível consultar o CEP.")
    } finally {
      setCepLoading(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    try {
      await save.mutateAsync(toInput(branch.id, form))
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.")
    }
  }

  const missing = status.data?.missing ?? []
  const certDays = form.certificate_expires_at
    ? Math.ceil((new Date(`${form.certificate_expires_at}T12:00:00`).getTime() - now) / 86_400_000)
    : null

  return (
    <form className="space-y-4" onSubmit={(e) => void submit(e)}>
      {status.data ? (
        status.data.configured ? (
          <Notice tone="success">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="size-4" />
              Filial pronta para emitir em {status.data.environment === "producao" ? "produção" : "homologação (teste)"}.
            </span>
          </Notice>
        ) : (
          <Notice>Para emitir NFC-e nesta filial falta: {missing.join(", ")}.</Notice>
        )
      ) : null}
      {certDays != null && certDays <= 30 ? (
        <Notice tone={certDays < 0 ? "danger" : "warning"}>
          {certDays < 0
            ? "O certificado digital venceu. Renove e envie o novo ao provedor: sem ele nenhuma nota é autorizada."
            : `O certificado digital vence em ${certDays} dia(s). Renove antes para não parar a emissão.`}
        </Notice>
      ) : null}

      <SectionCard title="Emitente">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="CNPJ *">
            <Input
              disabled={disabled}
              inputMode="numeric"
              value={form.cnpj}
              onChange={(e) => set({ cnpj: e.target.value })}
              onBlur={() => set({ cnpj: formatDocument(form.cnpj) })}
            />
          </Field>
          <Field label="Inscrição estadual *">
            <Input disabled={disabled} value={form.state_registration} onChange={(e) => set({ state_registration: e.target.value })} />
          </Field>
          <Field label="Inscrição municipal">
            <Input disabled={disabled} placeholder="Só para NFS-e" value={form.municipal_registration} onChange={(e) => set({ municipal_registration: e.target.value })} />
          </Field>
          <Field label="Razão social *" className="sm:col-span-2">
            <Input disabled={disabled} value={form.legal_name} onChange={(e) => set({ legal_name: e.target.value })} />
          </Field>
          <Field label="Nome fantasia">
            <Input disabled={disabled} value={form.trade_name} onChange={(e) => set({ trade_name: e.target.value })} />
          </Field>
          <Field label="Regime tributário *" className="sm:col-span-2">
            <Select
              aria-label="Regime tributário"
              disabled={disabled}
              value={form.tax_regime}
              onValueChange={(value) => set({ tax_regime: value as FiscalTaxRegime })}
              options={Object.entries(regimeLabel).map(([value, label]) => ({ value, label }))}
            />
          </Field>
          <Field label="Telefone">
            <Input disabled={disabled} value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
          </Field>
        </div>
      </SectionCard>

      <SectionCard title="Endereço do emitente">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="CEP *">
            <div className="flex gap-2">
              <Input
                disabled={disabled}
                inputMode="numeric"
                value={form.postal_code}
                onChange={(e) => set({ postal_code: formatCep(e.target.value) })}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                title="Buscar endereço pelo CEP"
                disabled={disabled || cepLoading}
                onClick={() => void fillFromCep()}
              >
                <Search className="size-4" />
              </Button>
            </div>
          </Field>
          <Field label="Logradouro *" className="sm:col-span-2">
            <Input disabled={disabled} value={form.street} onChange={(e) => set({ street: e.target.value })} />
          </Field>
          <Field label="Número *">
            <Input disabled={disabled} value={form.street_number} onChange={(e) => set({ street_number: e.target.value })} />
          </Field>
          <Field label="Bairro *">
            <Input disabled={disabled} value={form.district} onChange={(e) => set({ district: e.target.value })} />
          </Field>
          <Field label="Cidade *">
            <Input disabled={disabled} value={form.city} onChange={(e) => set({ city: e.target.value })} />
          </Field>
          <Field label="UF *">
            <Input disabled={disabled} maxLength={2} value={form.state} onChange={(e) => set({ state: e.target.value.toUpperCase() })} />
          </Field>
          <Field label="Código IBGE da cidade *">
            <Input disabled={disabled} inputMode="numeric" placeholder="Vem pelo CEP" value={form.ibge_city_code} onChange={(e) => set({ ibge_city_code: onlyDigits(e.target.value).slice(0, 7) })} />
          </Field>
        </div>
      </SectionCard>

      <SectionCard title="NFC-e">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Ambiente">
            <Select
              aria-label="Ambiente"
              disabled={disabled}
              value={form.environment}
              onValueChange={(value) => set({ environment: value as Form["environment"] })}
              options={[
                { value: "homologacao", label: "Homologação (teste, sem valor fiscal)" },
                { value: "producao", label: "Produção (nota válida)" },
              ]}
            />
          </Field>
          <Field label="Série">
            <Input disabled={disabled} type="number" min="0" max="999" value={form.nfce_series} onChange={(e) => set({ nfce_series: e.target.value })} />
          </Field>
          <Field label="Próximo número">
            <Input disabled={disabled} type="number" min="1" value={form.nfce_next_number} onChange={(e) => set({ nfce_next_number: e.target.value })} />
          </Field>
          <Field label="CFOP padrão">
            <Input disabled={disabled} inputMode="numeric" value={form.default_cfop} onChange={(e) => set({ default_cfop: onlyDigits(e.target.value).slice(0, 4) })} />
          </Field>
          <Field label="ID do CSC *">
            <Input disabled={disabled} placeholder="Ex.: 000001" value={form.csc_id} onChange={(e) => set({ csc_id: e.target.value })} />
          </Field>
          <Field label="Código CSC (token) *" className="sm:col-span-3">
            <div className="flex gap-2">
              <Input
                disabled={disabled}
                type={showToken ? "text" : "password"}
                autoComplete="off"
                value={form.csc_token}
                onChange={(e) => set({ csc_token: e.target.value })}
              />
              <Button type="button" variant="outline" size="icon" title={showToken ? "Ocultar" : "Mostrar"} onClick={() => setShowToken((v) => !v)}>
                {showToken ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </Button>
            </div>
          </Field>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          O CSC é gerado no portal da SEFAZ do seu estado e serve para o QR Code da NFC-e. Se a filial já emitia por
          outro sistema, continue a numeração de onde parou.
        </p>
      </SectionCard>

      <SectionCard title="Provedor de emissão">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Provedor">
            <Select
              aria-label="Provedor"
              disabled={disabled}
              value={form.provider}
              onValueChange={(value) => set({ provider: value as FiscalProvider })}
              options={Object.entries(providerLabel).map(([value, label]) => ({ value, label }))}
            />
          </Field>
          <Field label="ID da empresa no provedor">
            <Input disabled={disabled || form.provider === "none"} placeholder={form.provider === "none" ? "Escolha o provedor" : ""} value={form.provider_company_id} onChange={(e) => set({ provider_company_id: e.target.value })} />
          </Field>
          <Field label="Validade do certificado A1">
            <Input disabled={disabled} type="date" value={form.certificate_expires_at} onChange={(e) => set({ certificate_expires_at: e.target.value })} />
          </Field>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Cada filial escolhe o provedor que contratou. O certificado digital A1 (.pfx) é enviado direto ao provedor e
          não fica guardado no Ostrian; aqui fica só a validade, para avisar antes de vencer. A emissão pelo provedor
          está em implantação: com os dados completos, a filial já fica pronta.
        </p>
      </SectionCard>

      <FormError message={error} />
      {disabled ? null : (
        <div className="flex justify-end">
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? "Salvando..." : "Salvar configuração fiscal"}
          </Button>
        </div>
      )}
    </form>
  )
}

export function FiscalSettingsTab({
  branches,
  organization,
  disabled,
}: {
  branches: Branch[]
  organization: Organization | null | undefined
  disabled: boolean
}) {
  const active = branches.filter((b) => b.active)
  const [branchId, setBranchId] = useState<string>(active[0]?.id ?? "")
  const current = active.find((b) => b.id === branchId) ?? active[0] ?? null
  const settings = useFiscalSettings(current?.id ?? null)

  if (active.length === 0) {
    return <StateBlock title="Nenhuma filial ativa" description="Cadastre uma filial para configurar a emissão de NFC-e." />
  }

  return (
    <div className="space-y-4">
      {disabled ? (
        <Notice>Somente proprietário ou administrador vê e altera a configuração fiscal.</Notice>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-medium">Filial</span>
          <div className="w-64">
            <Select
              aria-label="Filial"
              value={current?.id ?? ""}
              onValueChange={setBranchId}
              options={active.map((b) => ({ value: b.id, label: b.name }))}
            />
          </div>
          <span className="text-xs text-muted-foreground">Cada filial é um emitente, com CNPJ e numeração próprios.</span>
        </div>
      )}
      {disabled || !current ? null : settings.isLoading ? (
        <StateBlock type="loading" title="Carregando configuração fiscal" />
      ) : settings.isError ? (
        <StateBlock type="error" title="Configuração fiscal indisponível" description={settings.error.message} />
      ) : (
        <BranchFiscalForm
          key={`${current.id}:${settings.data?.updated_at ?? "new"}`}
          branch={current}
          settings={settings.data ?? null}
          organization={organization}
          disabled={disabled}
        />
      )}
    </div>
  )
}
