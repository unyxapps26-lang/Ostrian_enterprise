import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import {
  acceptHomeOrder,
  getHomeSettings,
  listPendingHomeOrders,
  saveHomeSettings,
  setHomeOrdersPaused,
} from "@/services/homeOrdersApi"
import { rejectOnlineOrder } from "@/services/tablesApi"

const HOME = "restaurant-home"

/** Configuração do pedido de casa da filial. null = script do banco ainda não rodou. */
export function useHomeSettings(branchId: string | null) {
  return useQuery({
    queryKey: [HOME, "settings", branchId],
    queryFn: () => getHomeSettings(branchId as string),
    enabled: Boolean(branchId),
    staleTime: 30_000,
  })
}

export function useSaveHomeSettings() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: saveHomeSettings,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [HOME] }),
  })
}

export function useSetHomePaused() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: setHomeOrdersPaused,
    onSuccess: async (_data, input) => {
      await queryClient.invalidateQueries({ queryKey: [HOME] })
      toast.success(input.paused ? "Pedidos online pausados. O cardápio avisa o cliente." : "Pedidos online liberados de novo.")
    },
    onError: (error: Error) => toast.error(error.message),
  })
}

/** Pedidos de casa aguardando alguém aceitar (confere a cada 10 s). */
export function usePendingHomeOrders(branchId: string | null, enabled = true) {
  return useQuery({
    queryKey: [HOME, "pending", branchId],
    queryFn: () => listPendingHomeOrders(branchId as string),
    enabled: Boolean(branchId) && enabled,
    refetchInterval: 10_000,
  })
}

function useHomeMutation<T, R>(fn: (input: T) => Promise<R>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: [HOME] }), queryClient.invalidateQueries({ queryKey: ["table-orders"] })])
    },
  })
}

export const useAcceptHomeOrder = () => useHomeMutation(acceptHomeOrder)
export const useRejectHomeOrder = () => useHomeMutation(rejectOnlineOrder)
