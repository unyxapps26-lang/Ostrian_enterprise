import { useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { AlertTriangle, PackageSearch, PackageX, ShoppingBag, Truck } from "lucide-react"

import { StateBlock } from "@/components/shared/StateBlock"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { localDateKey } from "@/features/operational/utils"
import { useReportQuery } from "@/features/reports/useReportQuery"
import { useAllProductPackagings, useCreatePurchaseOrder, usePurchaseOrders } from "@/hooks/useErp"
import { cn } from "@/lib/utils"
import type { Supplier } from "@/services/erpApi"
import { listReportStockMovements } from "@/services/reportsApi"
import type { Product } from "@/types/domain"

import { formatBRL, formatQty, parseDecimal } from "../erp/helpers"
import { cellClass, DataTable, Field, FormError, MetricGrid, Notice, rowClass, SectionCard } from "../erp/ui"
import {
  buildReplenishment,
  groupBySupplier,
  lastPurchaseByProduct,
  onOrderByProduct,
  purchasePackByProduct,
  SAFETY_DAYS,
} from "./replenishment"
import { canBuyFrom } from "./supplierModel"

// Saídas que contam como venda/consumo: baixa automática da venda e saída manual (igual ao relatório de giro).
const OUTBOUND = new Set(["auto", "out"])

function daysAgoKey(days: number) {
  const date = new Date()
  date.setDate(date.getDate() - days)
  return localDateKey(date)
}

type Line = { productId: string; name: string; supplierId: string; quantity: number; unitCost: number }

export function ReplenishmentTab({
  products,
  suppliers,
  onCreated,
}: {
  products: Product[]
  suppliers: Supplier[]
  onCreated: () => void
}) {
  const [windowDays, setWindowDays] = useState("30")
  const [coverDays, setCoverDays] = useState("30")
  const [supplierFilter, setSupplierFilter] = useState("all")
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [qtyEdit, setQtyEdit] = useState<Record<string, string>>({})
  const [supplierEdit, setSupplierEdit] = useState<Record<string, string>>({})
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [expectedDate, setExpectedDate] = useState("")
  const [error, setError] = useState<string | null>(null)

  const period = useMemo(() => ({ from: daysAgoKey(Number(windowDays) - 1), to: localDateKey() }), [windowDays])
  const movements = useReportQuery("stock-movements", period, listReportStockMovements)
  const orders = usePurchaseOrders()
  const packagings = useAllProductPackagings()
  const createOrder = useCreatePurchaseOrder()

  const buyable = useMemo(() => suppliers.filter(canBuyFrom), [suppliers])
  const supplierName = useMemo(() => new Map(suppliers.map((s) => [s.id, s.name])), [suppliers])

  const rows = useMemo(() => {
    const out = new Map<string, number>()
    for (const move of movements.data ?? []) {
      if (OUTBOUND.has(move.kind)) out.set(move.product_id, (out.get(move.product_id) ?? 0) + Math.abs(Number(move.quantity)))
    }
    const list = orders.data ?? []
    return buildReplenishment({
      products,
      outByProduct: out,
      windowDays: Number(windowDays),
      coverDays: Number(coverDays),
      onOrder: onOrderByProduct(list),
      packs: purchasePackByProduct(packagings.data ?? []),
      lastPurchase: lastPurchaseByProduct(list),
    })
  }, [coverDays, movements.data, orders.data, packagings.data, products, windowDays])

  const supplierOf = (productId: string, fallback: string | undefined) => supplierEdit[productId] ?? fallback ?? ""
  const quantityOf = (productId: string, suggested: number) => {
    const text = qtyEdit[productId]
    return text == null ? suggested : parseDecimal(text)
  }

  const visible = rows.filter((row) => {
    if (supplierFilter === "all") return true
    const supplier = supplierOf(row.product.id, row.lastPurchase?.supplierId)
    return supplierFilter === "none" ? !supplier : supplier === supplierFilter
  })

  const chosen = rows.filter((row) => picked[row.product.id])
  const lines: Line[] = chosen.map((row) => ({
    productId: row.product.id,
    name: row.product.name,
    supplierId: supplierOf(row.product.id, row.lastPurchase?.supplierId),
    quantity: quantityOf(row.product.id, row.suggested),
    unitCost: row.unitCost ?? 0,
  }))
  const withoutSupplier = lines.filter((line) => !line.supplierId)
  const badQuantity = lines.filter((line) => !(line.quantity > 0))
  const withoutCost = chosen.filter((row) => row.unitCost == null)
  const groups = groupBySupplier(lines)
  const chosenTotal = lines.reduce((sum, line) => sum + (line.quantity > 0 ? line.quantity * line.unitCost : 0), 0)
  const allVisiblePicked = visible.length > 0 && visible.every((row) => picked[row.product.id])

  const zeroed = rows.filter((row) => row.stock <= 0).length
  const estimated = rows.reduce((sum, row) => sum + row.suggested * (row.unitCost ?? 0), 0)
  const onOrderCount = rows.filter((row) => row.onOrder > 0).length

  const filterSuppliers = Array.from(
    new Set(rows.map((row) => supplierOf(row.product.id, row.lastPurchase?.supplierId)).filter(Boolean))
  ).map((id) => ({ value: id, label: supplierName.get(id) ?? rows.find((r) => r.lastPurchase?.supplierId === id)?.lastPurchase?.supplierName ?? "Fornecedor" }))

  function togglePick(id: string, value: boolean) {
    setPicked((current) => ({ ...current, [id]: value }))
  }

  function openConfirm() {
    setError(null)
    setExpectedDate("")
    setConfirmOpen(true)
  }

  async function generate() {
    setError(null)
    if (!lines.length) return setError("Marque os produtos que quer pedir.")
    if (withoutSupplier.length) return setError("Escolha o fornecedor de todos os produtos marcados.")
    if (badQuantity.length) return setError(`Confira a quantidade de ${badQuantity[0].name}.`)
    try {
      for (const [supplierId, group] of groups) {
        await createOrder.mutateAsync({
          supplierId,
          expectedDate: expectedDate || null,
          notes: "Gerado pela sugestão de reposição.",
          items: group.map((line) => ({ product_id: line.productId, product_name: line.name, quantity: line.quantity, unit_cost: line.unitCost })),
        })
      }
      setConfirmOpen(false)
      setPicked({})
      setQtyEdit({})
      setSupplierEdit({})
      onCreated()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível criar os pedidos.")
    }
  }

  const loading = movements.isLoading || orders.isLoading || packagings.isLoading
  const failed = movements.error ?? orders.error ?? packagings.error

  return (
    <div className="space-y-6">
      <MetricGrid
        metrics={[
          { title: "Para repor", value: rows.length, detail: "Produtos no ponto de pedido ou abaixo dele", icon: <PackageSearch />, tone: rows.length ? "warning" : "" },
          { title: "Zerados", value: zeroed, detail: "Sem estoque agora", icon: <PackageX />, tone: zeroed ? "danger" : "" },
          { title: "Já pedidos em parte", value: onOrderCount, detail: "Têm pedido de compra em aberto, já descontado da sugestão", icon: <Truck /> },
          { title: "Valor estimado", value: formatBRL(estimated), detail: "Sugestão × último custo de compra (ou custo do cadastro)", icon: <ShoppingBag /> },
        ]}
      />

      <SectionCard
        title="Sugestão de reposição"
        footer={
          <>
            Entra na lista quando estoque + já pedido fica no mínimo do cadastro ou abaixo (sem mínimo: menos de {SAFETY_DAYS} dias de venda). Repõe até o
            máximo do cadastro (sem máximo: mais {coverDays} dias de venda) e arredonda para a maior embalagem do produto. Fornecedor e custo vêm do último pedido de compra.
          </>
        }
        actions={
          <>
            <Select
              aria-label="Venda considerada"
              className="w-44"
              value={windowDays}
              onValueChange={setWindowDays}
              options={[
                { value: "30", label: "Vendas de 30 dias" },
                { value: "60", label: "Vendas de 60 dias" },
                { value: "90", label: "Vendas de 90 dias" },
              ]}
            />
            <Select
              aria-label="Cobertura"
              className="w-40"
              value={coverDays}
              onValueChange={setCoverDays}
              options={[
                { value: "15", label: "Cobrir 15 dias" },
                { value: "30", label: "Cobrir 30 dias" },
                { value: "45", label: "Cobrir 45 dias" },
                { value: "60", label: "Cobrir 60 dias" },
              ]}
            />
            <Select
              aria-label="Fornecedor"
              className="w-48"
              value={supplierFilter}
              onValueChange={setSupplierFilter}
              options={[{ value: "all", label: "Todos os fornecedores" }, ...filterSuppliers, { value: "none", label: "Sem fornecedor" }]}
            />
          </>
        }
      >
        {loading ? (
          <StateBlock type="loading" title="Calculando a reposição" />
        ) : failed ? (
          <StateBlock type="error" title="Erro ao calcular" description={failed.message} />
        ) : rows.length === 0 ? (
          <StateBlock
            title="Nada para repor agora"
            description="Nenhum produto com controle de estoque está no mínimo ou perto de acabar. Defina o estoque mínimo e máximo no cadastro do produto para afinar a sugestão."
          />
        ) : (
          <DataTable
            head={[
              { label: "", className: "w-8" },
              "Produto",
              "Motivo",
              "Estoque",
              "Já pedido",
              "Venda/dia",
              "Pedir",
              "Fornecedor",
              "Custo",
            ]}
          >
            <tr className="border-b bg-muted/30">
              <td className={cellClass} colSpan={9}>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={allVisiblePicked}
                    onChange={(e) => setPicked((current) => ({ ...current, ...Object.fromEntries(visible.map((row) => [row.product.id, e.target.checked])) }))}
                  />
                  Marcar todos os {visible.length} da lista
                </label>
              </td>
            </tr>
            {visible.map((row) => {
              const id = row.product.id
              const quantity = quantityOf(id, row.suggested)
              const supplier = supplierOf(id, row.lastPurchase?.supplierId)
              const supplierOptions = [
                { value: "", label: "Escolher" },
                ...buyable.map((s) => ({ value: s.id, label: s.name })),
                ...(supplier && !buyable.some((s) => s.id === supplier)
                  ? [{ value: supplier, label: `${supplierName.get(supplier) ?? row.lastPurchase?.supplierName ?? "Fornecedor"} (indisponível)` }]
                  : []),
              ]
              const packs = row.packUnits && quantity > 0 ? quantity / row.packUnits : null
              return (
                <tr key={id} className={cn(rowClass, picked[id] ? "bg-primary/5" : "")}>
                  <td className={cellClass}>
                    <input type="checkbox" aria-label={`Pedir ${row.product.name}`} checked={Boolean(picked[id])} onChange={(e) => togglePick(id, e.target.checked)} />
                  </td>
                  <td className={cellClass}>
                    <div className="font-medium">{row.product.name}</div>
                    <div className="text-xs text-muted-foreground">{row.product.category || row.product.sku || ""}</div>
                  </td>
                  <td className={cellClass}>
                    <span className={cn("text-xs font-medium", row.stock <= 0 ? "text-red-600 dark:text-red-400" : "text-amber-700 dark:text-amber-400")}>
                      {row.reason}
                    </span>
                    {row.coverage != null && row.stock > 0 ? (
                      <div className="text-xs text-muted-foreground">Dura ~{Math.round(row.coverage)} dia(s)</div>
                    ) : null}
                  </td>
                  <td className={cellClass}>
                    {formatQty(row.stock)} {row.product.unit}
                  </td>
                  <td className={cellClass}>{row.onOrder > 0 ? `${formatQty(row.onOrder)} ${row.product.unit}` : "—"}</td>
                  <td className={cellClass}>{row.daily > 0 ? formatQty(Math.round(row.daily * 100) / 100) : "—"}</td>
                  <td className={cellClass}>
                    <Input
                      aria-label={`Quantidade de ${row.product.name}`}
                      className="w-24"
                      inputMode="decimal"
                      value={qtyEdit[id] ?? String(row.suggested).replace(".", ",")}
                      onChange={(e) => {
                        setQtyEdit((current) => ({ ...current, [id]: e.target.value }))
                        if (!picked[id]) togglePick(id, true)
                      }}
                    />
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {packs != null
                        ? Number.isInteger(packs)
                          ? `${formatQty(packs)} ${row.packName} de ${formatQty(row.packUnits ?? 1)}`
                          : `Não fecha ${row.packName} de ${formatQty(row.packUnits ?? 1)}`
                        : row.product.unit}
                    </div>
                  </td>
                  <td className={cellClass}>
                    <Select
                      aria-label={`Fornecedor de ${row.product.name}`}
                      className="w-44"
                      value={supplier}
                      onValueChange={(value) => setSupplierEdit((current) => ({ ...current, [id]: value }))}
                      options={supplierOptions}
                    />
                  </td>
                  <td className={cellClass}>
                    {row.unitCost == null ? (
                      <span className="text-xs text-muted-foreground">Sem custo</span>
                    ) : (
                      <>
                        <div>{formatBRL(row.unitCost)}</div>
                        <div className="text-xs text-muted-foreground">{row.lastPurchase ? "última compra" : "do cadastro"}</div>
                      </>
                    )}
                  </td>
                </tr>
              )
            })}
          </DataTable>
        )}

        {rows.length ? (
          <div className="flex flex-wrap items-center justify-end gap-3 border-t px-4 py-3">
            {lines.length === 0 ? (
              <span className="text-sm text-muted-foreground">Marque os produtos que quer pedir.</span>
            ) : withoutSupplier.length ? (
              <span className="text-sm text-amber-700 dark:text-amber-400">
                Escolha o fornecedor de {withoutSupplier.length} produto(s) marcado(s).
              </span>
            ) : (
              <span className="text-sm text-muted-foreground">
                {lines.length} produto(s), {groups.size} fornecedor(es) · <strong>{formatBRL(chosenTotal)}</strong>
              </span>
            )}
            <Button type="button" disabled={!lines.length || withoutSupplier.length > 0} onClick={openConfirm}>
              <ShoppingBag className="size-4" />
              Gerar pedido(s) de compra
            </Button>
          </div>
        ) : null}
      </SectionCard>

      {buyable.length === 0 && rows.length ? (
        <Notice>
          Nenhum fornecedor liberado para compras. Cadastre em{" "}
          <Link to="/app/suppliers" className="font-semibold underline underline-offset-2">
            Fornecedores
          </Link>
          .
        </Notice>
      ) : null}

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Gerar pedidos de compra</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Um pedido em <strong>rascunho</strong> para cada fornecedor. Confira e marque como enviado na aba Pedidos.
            </p>
            <ul className="divide-y rounded-lg border text-sm">
              {Array.from(groups).map(([supplierId, group]) => (
                <li key={supplierId} className="flex items-center justify-between gap-2 px-3 py-2">
                  <span className="font-medium">{supplierName.get(supplierId) ?? "Fornecedor"}</span>
                  <span className="text-muted-foreground">
                    {group.length} item(ns) · {formatBRL(group.reduce((sum, line) => sum + line.quantity * line.unitCost, 0))}
                  </span>
                </li>
              ))}
            </ul>
            {withoutCost.length ? (
              <Notice>
                <AlertTriangle className="mr-1 inline size-4" />
                {withoutCost.length} produto(s) sem custo vão com custo zero. Ajuste o valor ao receber o pedido.
              </Notice>
            ) : null}
            <Field label="Previsão de entrega">
              <Input type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
            </Field>
            <FormError message={error} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" disabled={createOrder.isPending} onClick={() => void generate()}>
              {createOrder.isPending ? "Gerando..." : `Gerar ${groups.size} pedido(s)`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
