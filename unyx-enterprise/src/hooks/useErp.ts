import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { useAuth } from "@/app/providers/auth-context"
import * as api from "@/services/erpApi"

/** Mutação padrão: invalida as listas afetadas e mostra o aviso. */
function useErpMutation<TInput, TResult = unknown>(
  fn: (input: TInput) => Promise<TResult>,
  invalidate: string[],
  success?: string | ((result: TResult, input: TInput) => string)
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async (result, input) => {
      await Promise.all(invalidate.map((key) => queryClient.invalidateQueries({ queryKey: [key] })))
      if (success) toast.success(typeof success === "function" ? success(result, input) : success)
    },
    onError: (error) => toast.error(error.message),
  })
}

function useOrgQuery<T>(key: unknown[], fn: () => Promise<T>, enabled = true) {
  const { profile } = useAuth()
  return useQuery({
    queryKey: [...key, profile?.organization_id],
    queryFn: fn,
    enabled: Boolean(profile) && enabled,
  })
}

// ================================================================ financeiro

export const useReceivables = () => useOrgQuery(["receivables"], api.listReceivables)
export const usePayables = () => useOrgQuery(["payables"], api.listPayables)
export const useFinanceEntries = () => useOrgQuery(["finance-entries"], api.listFinanceEntries)
export const useBankAccounts = () => useOrgQuery(["bank-accounts"], api.listBankAccounts)
export const useStatementLines = (accountId: string | null) =>
  useOrgQuery(["statement-lines", accountId], () => api.listStatementLines(accountId!), Boolean(accountId))
export const useCustomerCredit = (customerId: string | null) =>
  useOrgQuery(["customer-credit", customerId], () => api.getCustomerCredit(customerId!), Boolean(customerId))

export const useCreateReceivables = () =>
  useErpMutation(api.createReceivables, ["receivables", "customer-credit"], (n) => `${n} parcela(s) lançada(s).`)
export const useReceivePayment = () =>
  useErpMutation(api.receivePayment, ["receivables", "customer-credit"], "Recebimento registrado.")
export const useCancelReceivable = () =>
  useErpMutation(api.cancelReceivable, ["receivables", "customer-credit"], "Conta cancelada.")
export const useCreatePayables = () => useErpMutation(api.createPayables, ["payables"], "Conta a pagar lançada.")
export const usePayPayable = () => useErpMutation(api.payPayable, ["payables"], "Pagamento registrado.")
export const useCancelPayable = () => useErpMutation(api.cancelPayable, ["payables"], "Conta cancelada.")
export const useCreateFinanceEntry = () =>
  useErpMutation(api.createFinanceEntry, ["finance-entries"], "Lançamento salvo.")
export const useDeleteFinanceEntry = () =>
  useErpMutation(api.deleteFinanceEntry, ["finance-entries"], "Lançamento excluído.")
export const useCreateBankAccount = () =>
  useErpMutation(api.createBankAccount, ["bank-accounts"], "Conta bancária criada.")
export const useCreateStatementLines = () =>
  useErpMutation(api.createStatementLines, ["statement-lines"], (_, rows) => `${rows.length} linha(s) adicionada(s).`)
export const useDeleteStatementLine = () =>
  useErpMutation(api.deleteStatementLine, ["statement-lines"], "Linha excluída.")
export const useReconcileLine = () =>
  useErpMutation(api.reconcileStatementLine, ["statement-lines"], "Linha conciliada.")
export const useUnreconcileLine = () =>
  useErpMutation(api.unreconcileStatementLine, ["statement-lines"], "Conciliação desfeita.")

// ================================================================ estoque

const STOCK_KEYS = ["stock-balances", "stock-movements", "stock-lots", "pos-products"]

export const useWarehouses = () => useOrgQuery(["warehouses"], api.listWarehouses)
export const useStockBalances = (warehouseId?: string | null) =>
  useOrgQuery(["stock-balances", warehouseId ?? "all"], () => api.listStockBalances(warehouseId))
export const useStockMovements = () => useOrgQuery(["stock-movements"], () => api.listStockMovements())
export const useStockLots = () => useOrgQuery(["stock-lots"], api.listStockLots)

export const useSaveWarehouse = () => useErpMutation(api.saveWarehouse, ["warehouses"], "Depósito salvo.")
export const useRegisterStockMovement = () =>
  useErpMutation(api.registerStockMovement, STOCK_KEYS, "Movimentação registrada.")
export const useTransferStock = () => useErpMutation(api.transferStock, STOCK_KEYS, "Transferência registrada.")
export const useApplyInventory = () =>
  useErpMutation(api.applyInventory, STOCK_KEYS, (n) => (n > 0 ? `Inventário aplicado: ${n} produto(s) ajustado(s).` : "Inventário conferido, sem diferenças."))

// ================================================================ compras

export const useSuppliers = () => useOrgQuery(["suppliers"], api.listSuppliers)
export const usePurchaseOrders = () => useOrgQuery(["purchase-orders"], api.listPurchaseOrders)
export const usePurchaseRequests = () => useOrgQuery(["purchase-requests"], api.listPurchaseRequests)
export const useSupplierQuotes = () => useOrgQuery(["supplier-quotes"], api.listSupplierQuotes)

export const useSaveSupplier = () => useErpMutation(api.saveSupplier, ["suppliers"], "Fornecedor salvo.")
export const useDeleteSupplier = () => useErpMutation(api.deleteSupplier, ["suppliers"], "Fornecedor excluído.")
export const useCreatePurchaseOrder = () =>
  useErpMutation(api.createPurchaseOrder, ["purchase-orders", "purchase-requests"], "Pedido de compra criado.")
export const useSetPurchaseOrderStatus = () =>
  useErpMutation(
    (input: { id: string; status: api.PurchaseOrderStatus }) => api.setPurchaseOrderStatus(input.id, input.status),
    ["purchase-orders"],
    "Pedido atualizado."
  )
export const useReceivePurchaseOrder = () =>
  useErpMutation(api.receivePurchaseOrder, ["purchase-orders", "payables", ...STOCK_KEYS], "Recebimento registrado no estoque e no contas a pagar.")
export const useCreatePurchaseRequest = () =>
  useErpMutation(api.createPurchaseRequest, ["purchase-requests"], "Solicitação registrada.")
export const useSetPurchaseRequestStatus = () =>
  useErpMutation(
    (input: { id: string; status: api.PurchaseRequest["status"] }) => api.setPurchaseRequestStatus(input.id, input.status),
    ["purchase-requests"],
    "Solicitação atualizada."
  )
export const useCreateSupplierQuote = () =>
  useErpMutation(api.createSupplierQuote, ["supplier-quotes"], "Cotação registrada.")
export const useDeleteSupplierQuote = () =>
  useErpMutation(api.deleteSupplierQuote, ["supplier-quotes"], "Cotação excluída.")

// ================================================================ comercial

export const usePriceTables = () => useOrgQuery(["price-tables"], api.listPriceTables)
export const useProductPrices = (priceTableId?: string | null) =>
  useOrgQuery(["product-prices", priceTableId ?? "all"], () => api.listProductPrices(priceTableId))
export const useQuotes = () => useOrgQuery(["quotes"], api.listQuotes)
export const useSaleReturns = () => useOrgQuery(["sale-returns"], api.listSaleReturns)
export const useSellerGoals = (month: string) => useOrgQuery(["seller-goals", month], () => api.listSellerGoals(month))
export const useCommissionRules = () => useOrgQuery(["commission-rules"], api.listCommissionRules)
export const useMonthSales = (month: string) => useOrgQuery(["month-sales", month], () => api.listMonthSales(month))

export const useSavePriceTable = () => useErpMutation(api.savePriceTable, ["price-tables"], "Tabela salva.")
export const useUpsertProductPrice = () =>
  useErpMutation(api.upsertProductPrice, ["product-prices"], "Preço salvo.")
export const useDeleteProductPrice = () =>
  useErpMutation(api.deleteProductPrice, ["product-prices"], "Preço removido.")
export const useSaveQuote = () => useErpMutation(api.saveQuote, ["quotes"], "Orçamento salvo.")
export const useSetQuoteStatus = () =>
  useErpMutation(
    (input: { id: string; status: api.QuoteStatus }) => api.setQuoteStatus(input.id, input.status),
    ["quotes"],
    "Orçamento atualizado."
  )
export const useDeleteQuote = () => useErpMutation(api.deleteQuote, ["quotes"], "Orçamento excluído.")
export const useRegisterSaleReturn = () =>
  useErpMutation(api.registerSaleReturn, ["sale-returns", "pos-sales", ...STOCK_KEYS], "Devolução registrada.")
export const useUpsertSellerGoal = () => useErpMutation(api.upsertSellerGoal, ["seller-goals"], "Meta salva.")
export const useDeleteSellerGoal = () => useErpMutation(api.deleteSellerGoal, ["seller-goals"], "Meta removida.")
export const useSaveCommissionRule = () =>
  useErpMutation(api.saveCommissionRule, ["commission-rules"], "Comissão salva.")
export const useDeleteCommissionRule = () =>
  useErpMutation(api.deleteCommissionRule, ["commission-rules"], "Comissão removida.")

// ================================================================ produto: embalagens e custo

export const useProductPackagings = (productId: string | null) =>
  useOrgQuery(["product-packagings", productId], () => api.listProductPackagings(productId!), Boolean(productId))
export const useProductCostHistory = (productId: string | null) =>
  useOrgQuery(["product-cost-history", productId], () => api.listProductCostHistory(productId!), Boolean(productId))
export const useSaveProductWholesaleRules = () =>
  useErpMutation(api.saveProductWholesaleRules, ["pos-products"], "Regras de atacado salvas.")
export const useSaveProductGrid = () =>
  useErpMutation(api.saveProductGrid, ["pos-products", "pos-product-variants"], (result) =>
    result.created ? `Grade salva: ${result.created} combinação(ões) nova(s).` : "Grade salva."
  )
export const useGridStockEntry = () =>
  useErpMutation(api.gridStockEntry, ["pos-products", "pos-product-variants", "stock-movements"], (count) =>
    count ? `Estoque da grade atualizado (${count} combinação(ões)).` : "Nada mudou no estoque da grade."
  )
export const useConvertQuoteToOrder = () =>
  useErpMutation(api.convertQuoteToOrder, ["quotes"], (status) =>
    status === "awaiting_credit" ? "Pedido criado: aguardando liberação de crédito." : "Pedido criado e liberado para separar."
  )
export const useSetSalesOrderStatus = () => useErpMutation(api.setSalesOrderStatus, ["quotes"], "Pedido atualizado.")
export const useQuote = (id: string | null) => useOrgQuery(["quotes", "one", id], () => api.getQuote(id!), Boolean(id))
export const useAllProductPackagings = () => useOrgQuery(["product-packagings", "all"], api.listAllProductPackagings)
export const useCreateProductPackaging = () =>
  useErpMutation(api.createProductPackaging, ["product-packagings"], "Embalagem adicionada.")
export const useDeleteProductPackaging = () =>
  useErpMutation(api.deleteProductPackaging, ["product-packagings"], "Embalagem removida.")
