import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { useAuth } from "@/app/providers/auth-context"
import { useBranches } from "@/hooks/useUnyxData"
import {
  acceptOnlineOrder,
  getOnlineOrdersMode,
  listOpenTableCalls,
  listPendingOnlineOrders,
  listTableQrTokens,
  rejectOnlineOrder,
  resetTableQr,
  resolveTableCall,
  saveOnlineOrdersMode,
  addTableOrderItems,
  archiveRestaurantTable,
  cancelTableItem,
  cancelTableOrder,
  closeTableOrder,
  listClosedTableOrders,
  listReservations,
  openDeliveryOrder,
  saveReservation,
  setDeliveryDispatched,
  setDeliveryPayment,
  setReservationStatus,
  listOpenTableOrders,
  listRestaurantTables,
  moveTableOrderItems,
  openTableOrder,
  saveRestaurantTable,
  setTableItemStatus,
  splitTableOrder,
  updateTableOrder,
} from "@/services/tablesApi"
import { useAppStore } from "@/store/useAppStore"

const ORDERS = "table-orders"
const TABLES = "restaurant-tables"
const RESERVATIONS = "restaurant-reservations"
const ONLINE = "restaurant-online"

/**
 * Filial em que o salão funciona: a escolhida no topo, a do usuário ou a única da empresa.
 * Sem uma filial definida não há como saber de qual salão são as mesas.
 */
export function useRestaurantBranch() {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const branches = useBranches()
  const list = branches.data ?? []
  const branchId =
    selectedBranchId ?? profile?.branch_id ?? (list.length === 1 ? list[0].id : null)
  return { branchId, loading: branches.isLoading && !selectedBranchId && !profile?.branch_id }
}

export function useRestaurantTables(branchId: string | null) {
  return useQuery({
    queryKey: [TABLES, branchId],
    queryFn: () => listRestaurantTables(branchId as string),
    enabled: Boolean(branchId),
  })
}

/** Atualiza sozinho (tempo real + conferência a cada 15 s, caso a conexão caia). */
export function useOpenTableOrders(branchId: string | null) {
  return useQuery({
    queryKey: [ORDERS, "open", branchId],
    queryFn: () => listOpenTableOrders(branchId as string),
    enabled: Boolean(branchId),
    refetchInterval: 15_000,
  })
}

export function useClosedTableOrders(branchId: string | null, sinceIso: string) {
  return useQuery({
    queryKey: [ORDERS, "closed", branchId, sinceIso],
    queryFn: () => listClosedTableOrders(branchId as string, sinceIso),
    enabled: Boolean(branchId),
  })
}

/** Telas que mostram o erro no próprio formulário passam toastErrors = false. */
function useOrdersMutation<T, R = unknown>(
  fn: (input: T) => Promise<R>,
  success?: string,
  extraKeys: string[] = [],
  toastErrors = true
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await Promise.all(
        [ORDERS, ...extraKeys].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))
      )
      if (success) toast.success(success)
    },
    onError: (error: Error) => {
      if (toastErrors) toast.error(error.message)
    },
  })
}

export const useSaveRestaurantTable = () =>
  useOrdersMutation(saveRestaurantTable, undefined, [TABLES], false)
export const useArchiveRestaurantTable = () =>
  useOrdersMutation(archiveRestaurantTable, "Mesa removida.", [TABLES])
export const useOpenTableOrder = () => useOrdersMutation(openTableOrder, undefined, [], false)
export const useAddTableOrderItems = () =>
  useOrdersMutation(
    (input: { orderId: string; items: Parameters<typeof addTableOrderItems>[1] }) =>
      addTableOrderItems(input.orderId, input.items),
    "Pedido lançado.",
    [],
    false
  )
export const useSetTableItemStatus = () =>
  useOrdersMutation((input: { itemId: string; status: Parameters<typeof setTableItemStatus>[1] }) =>
    setTableItemStatus(input.itemId, input.status)
  )
export const useCancelTableItem = () =>
  useOrdersMutation(
    (input: { itemId: string; reason: string }) => cancelTableItem(input.itemId, input.reason),
    "Item cancelado.",
    [],
    false
  )
export const useUpdateTableOrder = () => useOrdersMutation(updateTableOrder)
export const useCancelTableOrder = () =>
  useOrdersMutation(
    (input: { orderId: string; reason: string }) => cancelTableOrder(input.orderId, input.reason),
    "Comanda cancelada.",
    [],
    false
  )
export const useCloseTableOrder = () =>
  useOrdersMutation(
    closeTableOrder,
    "Conta fechada.",
    ["pos-sales", "pos-sessions", "pos-current-session", "pos-products"],
    false
  )
export const useMoveTableOrderItems = () => useOrdersMutation(moveTableOrderItems, "Itens transferidos.", [], false)
export const useSplitTableOrder = () => useOrdersMutation(splitTableOrder, "Conta dividida.", [], false)
export const useOpenDeliveryOrder = () => useOrdersMutation(openDeliveryOrder, undefined, [], false)
export const useSetDeliveryDispatched = () => useOrdersMutation(setDeliveryDispatched)
export const useSetDeliveryPayment = () => useOrdersMutation(setDeliveryPayment, "Forma de pagamento atualizada.")

/** Reservas do dia (fromIso até toIso) da filial. */
export function useReservations(branchId: string | null, fromIso: string, toIso: string) {
  return useQuery({
    queryKey: [RESERVATIONS, branchId, fromIso, toIso],
    queryFn: () => listReservations(branchId as string, fromIso, toIso),
    enabled: Boolean(branchId),
    refetchInterval: 60_000,
    retry: false,
  })
}
export const useSaveReservation = () => useOrdersMutation(saveReservation, "Reserva salva.", [RESERVATIONS], false)
export const useSetReservationStatus = () => useOrdersMutation(setReservationStatus, undefined, [RESERVATIONS])

// ---------------------------------------------------------------- pedidos pelo celular

/** Modo da filial: off / approve / auto. null = script do banco ainda não rodou. */
export function useOnlineOrdersMode(branchId: string | null) {
  return useQuery({
    queryKey: [ONLINE, "mode", branchId],
    queryFn: () => getOnlineOrdersMode(branchId as string),
    enabled: Boolean(branchId),
    staleTime: 60_000,
  })
}

export function useSaveOnlineOrdersMode() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: saveOnlineOrdersMode,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [ONLINE] }),
    onError: (error: Error) => toast.error(error.message),
  })
}

export function useTableQrTokens(branchId: string | null, enabled = true) {
  return useQuery({
    queryKey: [ONLINE, "qr", branchId],
    queryFn: () => listTableQrTokens(branchId as string),
    enabled: Boolean(branchId) && enabled,
    retry: false,
  })
}

export function useResetTableQr() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: resetTableQr,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [ONLINE, "qr"] })
      toast.success("QR Code trocado. Imprima o novo para esta mesa.")
    },
    onError: (error: Error) => toast.error(error.message),
  })
}

/** Pedidos do celular aguardando o garçom e chamadas das mesas (confere a cada 10 s). */
export function usePendingOnlineOrders(branchId: string | null, enabled = true) {
  return useQuery({
    queryKey: [ONLINE, "pending", branchId],
    queryFn: () => listPendingOnlineOrders(branchId as string),
    enabled: Boolean(branchId) && enabled,
    refetchInterval: 10_000,
  })
}

export function useOpenTableCalls(branchId: string | null, enabled = true) {
  return useQuery({
    queryKey: [ONLINE, "calls", branchId],
    queryFn: () => listOpenTableCalls(branchId as string),
    enabled: Boolean(branchId) && enabled,
    refetchInterval: 10_000,
  })
}

export const useAcceptOnlineOrder = () => useOrdersMutation(acceptOnlineOrder, undefined, [ONLINE], false)
export const useRejectOnlineOrder = () => useOrdersMutation(rejectOnlineOrder, "Pedido recusado.", [ONLINE])
export const useResolveTableCall = () => useOrdersMutation(resolveTableCall, undefined, [ONLINE])
