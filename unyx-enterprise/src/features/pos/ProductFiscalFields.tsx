// Dados fiscais do produto (NFC-e). Valem para qualquer provedor de emissão.
import { FileText } from "lucide-react"

import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"

import { fiscalGaps, type ProductFiscalForm } from "./productFiscal"

const ORIGINS = [
  ["0", "0 – Nacional"],
  ["1", "1 – Estrangeira, importação direta"],
  ["2", "2 – Estrangeira, adquirida no mercado interno"],
  ["3", "3 – Nacional, conteúdo importado > 40% e ≤ 70%"],
  ["4", "4 – Nacional, processo produtivo básico"],
  ["5", "5 – Nacional, conteúdo importado ≤ 40%"],
  ["6", "6 – Estrangeira, importação direta, sem similar (CAMEX)"],
  ["7", "7 – Estrangeira, mercado interno, sem similar (CAMEX)"],
  ["8", "8 – Nacional, conteúdo importado > 70%"],
] as const

const ICMS_CODES = [
  ["102", "CSOSN 102 – Simples, sem crédito"],
  ["103", "CSOSN 103 – Simples, isento por faixa"],
  ["101", "CSOSN 101 – Simples, com crédito"],
  ["500", "CSOSN 500 – Simples, ICMS já retido (ST)"],
  ["300", "CSOSN 300 – Simples, imune"],
  ["400", "CSOSN 400 – Simples, não tributada"],
  ["900", "CSOSN 900 – Simples, outros"],
  ["00", "CST 00 – Tributada integralmente"],
  ["20", "CST 20 – Com redução de base"],
  ["40", "CST 40 – Isenta"],
  ["41", "CST 41 – Não tributada"],
  ["60", "CST 60 – ICMS já retido (ST)"],
  ["90", "CST 90 – Outras"],
] as const

export function ProductFiscalFields({
  form,
  onChange,
}: {
  form: ProductFiscalForm
  onChange: (patch: Partial<ProductFiscalForm>) => void
}) {
  const digits = (value: string, max: number) => value.replace(/\D/g, "").slice(0, max)
  const gaps = fiscalGaps({
    ncm: form.ncm || null,
    icms_code: form.icms_code || null,
    tax_origin: form.tax_origin === "" ? null : Number(form.tax_origin),
  })
  return (
    <details className="rounded-lg border px-3 py-2 text-sm">
      <summary className="flex cursor-pointer items-center gap-2 font-medium">
        <FileText className="size-4 text-muted-foreground" />
        Dados fiscais (NFC-e)
        <span className="ml-auto text-xs font-normal text-muted-foreground">
          {gaps.length === 0 ? "Completo" : `Falta: ${gaps.join(", ")}`}
        </span>
      </summary>
      <p className="mt-2 text-xs text-muted-foreground">
        Usados na emissão da nota. Confirme os códigos com o seu contador. O NCM vem preenchido quando o produto
        entra pelo XML da nota de compra.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-4">
        <label className="space-y-1">
          <span className="font-medium">NCM</span>
          <Input inputMode="numeric" placeholder="8 dígitos" value={form.ncm} onChange={(e) => onChange({ ncm: digits(e.target.value, 8) })} />
        </label>
        <label className="space-y-1">
          <span className="font-medium">CEST</span>
          <Input inputMode="numeric" placeholder="Só com ST" value={form.cest} onChange={(e) => onChange({ cest: digits(e.target.value, 7) })} />
        </label>
        <label className="space-y-1">
          <span className="font-medium">CFOP</span>
          <Input inputMode="numeric" placeholder="Padrão da filial" value={form.cfop} onChange={(e) => onChange({ cfop: digits(e.target.value, 4) })} />
        </label>
        <label className="space-y-1">
          <span className="font-medium">Alíquota ICMS (%)</span>
          <Input inputMode="decimal" placeholder="Só regime normal" value={form.icms_rate} onChange={(e) => onChange({ icms_rate: e.target.value.replace(/[^\d.,]/g, "") })} />
        </label>
        <label className="space-y-1 sm:col-span-2">
          <span className="font-medium">Origem</span>
          <Select
            aria-label="Origem"
            value={form.tax_origin}
            onValueChange={(value) => onChange({ tax_origin: value })}
            options={[{ value: "", label: "Não informada" }, ...ORIGINS.map(([value, label]) => ({ value, label }))]}
          />
        </label>
        <label className="space-y-1">
          <span className="font-medium">CSOSN / CST ICMS</span>
          <Select
            aria-label="CSOSN / CST ICMS"
            value={form.icms_code}
            onValueChange={(value) => onChange({ icms_code: value })}
            options={[{ value: "", label: "Não informado" }, ...ICMS_CODES.map(([value, label]) => ({ value, label }))]}
          />
        </label>
        <label className="space-y-1">
          <span className="font-medium">CST PIS/COFINS</span>
          <Input inputMode="numeric" placeholder="Ex.: 49, 04, 01" value={form.pis_cofins_cst} onChange={(e) => onChange({ pis_cofins_cst: digits(e.target.value, 2) })} />
        </label>
      </div>
    </details>
  )
}
