import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"

import { useAuth } from "@/app/providers/auth-context"
import {
  useClosedTableOrders,
  useOpenTableCalls,
  useOpenTableOrders,
  usePendingOnlineOrders,
  useReservations,
  useRestaurantBranch,
  useRestaurantTables,
} from "@/hooks/useTables"
import { useCurrentCashSession } from "@/hooks/useUnyxData"
import { listSaleTotalsBetween } from "@/services/unyxApi"

import { dayRange, localDateInput } from "./reservations"
import { buildRestaurantDay } from "./restaurantDay"
import { useNow } from "./useNow"

/** Tudo o que o resumo do dia precisa, da filial do salão (a do topo, a do usuário ou a única). */
export function useRestaurantDay() {
  const { profile } = useAuth()
  const { branchId, loading: branchLoading } = useRestaurantBranch()
  const now = useNow()
  const today = dayRange(localDateInput(new Date(now)))

  const tables = useRestaurantTables(branchId)
  const openOrders = useOpenTableOrders(branchId)
  const closedOrders = useClosedTableOrders(branchId, today.from)
  const reservations = useReservations(branchId, today.from, today.to)
  const onlineOrders = usePendingOnlineOrders(branchId)
  const calls = useOpenTableCalls(branchId)
  const cash = useCurrentCashSession(branchId)
  const sales = useQuery({
    queryKey: ["pos-sales", "day-totals", profile?.organization_id, branchId, today.from],
    queryFn: () => listSaleTotalsBetween(branchId, today.from, today.to, profile!.organization_id),
    enabled: Boolean(profile) && Boolean(branchId),
    refetchInterval: 60_000,
  })

  const day = useMemo(
    () =>
      buildRestaurantDay({
        tables: tables.data ?? [],
        openOrders: openOrders.data ?? [],
        closedOrders: closedOrders.data ?? [],
        sales: sales.data ?? [],
        reservations: reservations.data ?? [],
        onlineOrders: onlineOrders.data ?? [],
        calls: calls.data ?? [],
        cashOpen: cash.isSuccess ? Boolean(cash.data) : null,
        now,
      }),
    [tables.data, openOrders.data, closedOrders.data, sales.data, reservations.data, onlineOrders.data, calls.data, cash.isSuccess, cash.data, now]
  )

  return {
    branchId,
    day,
    now,
    tables: tables.data ?? [],
    openOrders: openOrders.data ?? [],
    reservations: reservations.data ?? [],
    loading: branchLoading || tables.isLoading || openOrders.isLoading,
    error: (openOrders.error ?? tables.error) as Error | null,
    refetch: () => {
      void tables.refetch()
      void openOrders.refetch()
      void closedOrders.refetch()
      void sales.refetch()
      void reservations.refetch()
      void onlineOrders.refetch()
      void calls.refetch()
    },
  }
}
