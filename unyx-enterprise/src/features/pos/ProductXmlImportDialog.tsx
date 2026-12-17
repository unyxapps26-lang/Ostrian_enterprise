import { useMemo, useRef, useState } from "react"
import { FileCode2, Upload } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useImportProductCatalog } from "@/hooks/useUnyxData"
import { formatCurrency } from "@/lib/format"
import type { ProductCatalogImportInput } from "@/services/unyxApi"
import type { Product } from "@/types/domain"

import { isFractionalUnit, normalizeUnit, parseNfeXml, type NfeDocument } from "./nfeXml"

type Row = {
  key: string
  selected: boolean
  name: string
  barcode: string | null
  /** NCM da nota (vira o NCM do produto cadastrado). */
  ncm: string | null
  unit: string
  cost: number
  price: string
  existing: Product | null
  source: string
  /** Insumo: quanto vem em 1 unidade da nota (1 cx = 12 un) e a unidade usada nas fichas. */
  content: string
  useUnit: string
}

const USE_UNITS = ["kg", "g", "L", "ml", "un"] as const
const PACK_UNITS = new Set(["cx", "pct", "fd"])

/** Unidade de uso sugerida para o insumo: caixa/pacote/fardo vira unidade; litro vira "L". */
function defaultUseUnit(unit: string) {
  if (PACK_UNITS.has(unit)) return "un"
  if (unit === "l") return "L"
  return (USE_UNITS as readonly string[]).includes(unit) ? unit : "un"
}

function money(value: number) {
  return value.toFixed(2).replace(".", ",")
}

function parseMoney(value: string) {
  const text = value.trim()
  if (!text) return Number.NaN
  return Number(text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : text)
}

const normalizeName = (name: string) =>
  name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim()

/** Lê o XML de NF-e/NFC-e e cadastra os produtos da nota (sem estoque nem financeiro). */
export function ProductXmlImportDialog({
  products,
  branchId,
  asIngredients = false,
}: {
  products: Product[]
  branchId: string | null
  /** Restaurante: os itens da nota entram como insumos (fora do cardápio, sem preço de venda). */
  asIngredients?: boolean
}) {
  const importCatalog = useImportProductCatalog()
  const fileRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [docs, setDocs] = useState<NfeDocument[]>([])
  const [rows, setRows] = useState<Row[]>([])
  const [errors, setErrors] = useState<string[]>([])
  const [margin, setMargin] = useState("")

  const byBarcode = useMemo(() => {
    const map = new Map<string, Product>()
    for (const p of products) if (p.barcode) map.set(p.barcode.replace(/\D/g, ""), p)
    return map
  }, [products])
  const byName = useMemo(() => new Map(products.map((p) => [normalizeName(p.name), p])), [products])

  async function readFiles(files: FileList | null) {
    if (!files?.length) return
    const nextDocs: NfeDocument[] = []
    const nextErrors: string[] = []
    const merged = new Map<string, Row>()
    for (const row of rows) merged.set(row.key, row)

    for (const file of Array.from(files)) {
      try {
        const doc = parseNfeXml(await file.text())
        nextDocs.push(doc)
        for (const item of doc.items) {
          const key = item.barcode ?? `nome:${normalizeName(item.name)}`
          const existing = (item.barcode && byBarcode.get(item.barcode)) || byName.get(normalizeName(item.name)) || null
          merged.set(key, {
            key,
            selected: !existing,
            name: item.name,
            barcode: item.barcode,
            ncm: item.ncm && /^\d{8}$/.test(item.ncm) ? item.ncm : null,
            unit: normalizeUnit(item.unit),
            cost: item.unitPrice,
            price: money(item.unitPrice),
            existing,
            source: doc.number ? `Nota ${doc.number}` : file.name,
            content: "1",
            useUnit: defaultUseUnit(normalizeUnit(item.unit)),
          })
        }
      } catch (error) {
        nextErrors.push(`${file.name}: ${error instanceof Error ? error.message : "não foi possível ler."}`)
      }
    }
    setDocs((current) => [...current, ...nextDocs])
    setRows(Array.from(merged.values()))
    setErrors(nextErrors)
  }

  function reset() {
    setDocs([])
    setRows([])
    setErrors([])
    setMargin("")
  }

  function applyMargin() {
    const pct = parseMoney(margin)
    if (Number.isNaN(pct)) return
    setRows((current) => current.map((row) => ({ ...row, price: money(row.cost * (1 + pct / 100)) })))
  }

  function update(key: string, patch: Partial<Row>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)))
  }

  const selected = rows.filter((row) => row.selected)
  const invalid = selected.filter((row) =>
    asIngredients ? !(parseMoney(row.content) > 0) : !(parseMoney(row.price) >= 0)
  )
  /** Custo por unidade de uso (custo da nota / conteúdo da embalagem). */
  const costPerUseUnit = (row: Row) => {
    const content = parseMoney(row.content)
    return content > 0 ? Math.round((row.cost / content) * 10000) / 10000 : row.cost
  }
  const allNewSelected = rows.filter((r) => !r.existing).every((r) => r.selected)

  async function submit() {
    const input: ProductCatalogImportInput[] = selected.map((row) => ({
      branch_id: branchId,
      segment: "all",
      category_name: null,
      category_description: null,
      name: row.name,
      description: null,
      barcode: row.barcode,
      sku: null,
      brand: null,
      product_kind: "retail",
      size_label: null,
      dosage: null,
      unit: asIngredients ? row.useUnit : row.unit,
      price: asIngredients ? 0 : Math.max(0, parseMoney(row.price)),
      cost_price: asIngredients ? costPerUseUnit(row) : row.cost,
      stock_quantity: 0,
      min_stock_quantity: 0,
      track_inventory: true,
      allow_fractional_quantity: isFractionalUnit(asIngredients ? row.useUnit : row.unit),
      ...(asIngredients ? { menu_item: false } : {}),
      perishable: false,
      prescription_required: false,
      controlled_substance: false,
      preparation_time_minutes: null,
      ncm: row.ncm,
      active: true,
      variant_name: null,
      variant_barcode: null,
      variant_sku: null,
      variant_price: null,
      variant_cost_price: null,
      variant_stock_quantity: null,
      variant_sort_order: 0,
      variant_active: false,
    }))
    await importCatalog.mutateAsync({ rows: input, options: { update_existing: false } })
    setOpen(false)
    reset()
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) reset()
      }}
    >
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <FileCode2 className="size-4" />
        Importar XML
      </Button>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{asIngredients ? "Importar insumos do XML da nota" : "Importar produtos do XML da nota"}</DialogTitle>
          <DialogDescription>
            {asIngredients
              ? "Envie o XML de NF-e do fornecedor. Os itens entram como insumos (fora do cardápio), com o custo convertido para a unidade usada nas fichas. Não mexe no estoque nem no financeiro."
              : "Envie o XML de NF-e ou NFC-e. O app lista os produtos da nota para você cadastrar. Não mexe no estoque nem no financeiro."}
          </DialogDescription>
        </DialogHeader>

        <input
          ref={fileRef}
          type="file"
          accept=".xml,text/xml,application/xml"
          multiple
          className="hidden"
          onChange={(event) => {
            void readFiles(event.target.files)
            event.target.value = ""
          }}
        />

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" onClick={() => fileRef.current?.click()}>
            <Upload className="size-4" />
            {rows.length ? "Adicionar outra nota" : "Escolher arquivo(s) XML"}
          </Button>
          {docs.length ? (
            <span className="text-xs text-muted-foreground">
              {docs
                .map((d) => `${d.model === "65" ? "NFC-e" : "NF-e"} ${d.number ?? ""} · ${d.issuerName ?? "emitente"}`)
                .join(" | ")}
            </span>
          ) : null}
        </div>

        {errors.length ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            {errors.map((e) => (
              <div key={e}>{e}</div>
            ))}
          </div>
        ) : null}

        {rows.length ? (
          <>
            {asIngredients ? (
              <p className="rounded-lg border bg-slate-50 px-3 py-2 text-sm text-muted-foreground dark:bg-slate-800/60">
                Veio em caixa, pacote ou fardo? Diga quanto vem em cada um (ex.: 1 cx = 12 un, 1 fd = 5 kg). O custo vira o
                custo por unidade de uso, que é o que a ficha técnica usa.
              </p>
            ) : (
            <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-slate-50 px-3 py-2 text-sm dark:bg-slate-800/60">
              <span className="text-muted-foreground">
                A nota traz só o custo. O preço de venda começa igual ao custo:
              </span>
              <label className="flex items-center gap-2">
                <span>Margem (%)</span>
                <Input className="w-20" inputMode="decimal" placeholder="30" value={margin} onChange={(e) => setMargin(e.target.value)} />
              </label>
              <Button type="button" size="sm" variant="outline" disabled={!margin.trim()} onClick={applyMargin}>
                Aplicar a todos
              </Button>
            </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="px-2 py-2">
                      <input
                        type="checkbox"
                        aria-label="Selecionar todos os novos"
                        checked={allNewSelected}
                        onChange={(e) =>
                          setRows((current) => current.map((r) => (r.existing ? r : { ...r, selected: e.target.checked })))
                        }
                      />
                    </th>
                    <th className="px-2 py-2 font-medium">Produto</th>
                    <th className="px-2 py-2 font-medium">Código de barras</th>
                    <th className="px-2 py-2 font-medium">Un.</th>
                    <th className="px-2 py-2 font-medium">Custo</th>
                    {asIngredients ? (
                      <>
                        <th className="px-2 py-2 font-medium">Vem em cada um</th>
                        <th className="px-2 py-2 font-medium">Custo por unidade</th>
                      </>
                    ) : (
                      <th className="px-2 py-2 font-medium">Preço de venda</th>
                    )}
                    <th className="px-2 py-2 font-medium">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.key} className="border-b last:border-0">
                      <td className="px-2 py-2">
                        <input
                          type="checkbox"
                          aria-label={`Cadastrar ${row.name}`}
                          checked={row.selected}
                          disabled={Boolean(row.existing)}
                          onChange={(e) => update(row.key, { selected: e.target.checked })}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <Input className="min-w-56" value={row.name} disabled={Boolean(row.existing)} onChange={(e) => update(row.key, { name: e.target.value })} />
                        <div className="pt-0.5 text-[10px] text-muted-foreground">{row.source}</div>
                      </td>
                      <td className="px-2 py-2 font-mono text-xs">{row.barcode ?? <span className="text-muted-foreground">sem código</span>}</td>
                      <td className="px-2 py-2">{row.unit}</td>
                      <td className="px-2 py-2 whitespace-nowrap">{formatCurrency(row.cost)}</td>
                      {asIngredients ? (
                        <>
                          <td className="px-2 py-2">
                            <div className="flex items-center gap-1">
                              <Input
                                aria-label={`Quanto vem em 1 ${row.unit} de ${row.name}`}
                                className="w-20"
                                inputMode="decimal"
                                value={row.content}
                                disabled={Boolean(row.existing)}
                                onChange={(e) => update(row.key, { content: e.target.value })}
                              />
                              <select
                                aria-label={`Unidade de uso de ${row.name}`}
                                className="h-8 rounded-lg border bg-transparent px-1 text-sm"
                                value={row.useUnit}
                                disabled={Boolean(row.existing)}
                                onChange={(e) => update(row.key, { useUnit: e.target.value })}
                              >
                                {USE_UNITS.map((u) => (
                                  <option key={u} value={u}>
                                    {u}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </td>
                          <td className="px-2 py-2 whitespace-nowrap tabular-nums">
                            {formatCurrency(costPerUseUnit(row))} / {row.useUnit}
                          </td>
                        </>
                      ) : (
                        <td className="px-2 py-2">
                          <Input className="w-24" inputMode="decimal" value={row.price} disabled={Boolean(row.existing)} onChange={(e) => update(row.key, { price: e.target.value })} />
                        </td>
                      )}
                      <td className="px-2 py-2">
                        {row.existing ? <Badge variant="secondary">Já cadastrado</Badge> : <Badge variant="outline">Novo</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground">
              Produtos já cadastrados (mesmo código de barras ou nome) ficam de fora. O estoque dos novos começa em zero.
            </p>
          </>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button type="button" disabled={selected.length === 0 || invalid.length > 0 || importCatalog.isPending} onClick={() => void submit()}>
            {importCatalog.isPending ? "Cadastrando..." : `Cadastrar ${selected.length} ${asIngredients ? "insumo(s)" : "produto(s)"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
